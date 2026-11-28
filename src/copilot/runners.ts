/**
 * The work behind the copilot drawer: asking a phase agent, and planning and
 * running the DMAIC Lead. These hooks live in the drawer shell, which stays
 * mounted while the drawer is closed, so:
 * - closing the drawer (or pressing Escape) never cancels a request,
 * - every result is written to the project it was asked from, even if the
 *   user switched project tabs meanwhile,
 * - a toast says when an answer arrives while the drawer is closed.
 */
import { Dispatch, MutableRefObject, useEffect, useRef, useState } from "react";
import type { Action } from "../project/reducer";
import { newId } from "../project/reducer";
import type { CopilotTurn, LeadRun, LeadStepResult, Project } from "../project/types";
import type { PhaseKey } from "../tools/types";
import { AGENTS } from "./agents";
import { combineFallback, handoffNotes, newRun, offlineReport, rulePlan, stepMessage } from "./orchestrator";
import type { AgentReply } from "./schema";
import { notReadyReason, providerLabel, type AiSettings } from "./settings";

type Notify = (text: string, tone?: "info" | "error") => void;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The conversation so far, as the model sees it. */
export function toHistory(turns: CopilotTurn[]): { role: "user" | "assistant"; text: string }[] {
  return turns.map((t) => ({ role: t.role, text: t.role === "assistant" ? t.reply?.summary ?? t.text : t.text }));
}

export interface ChatRunner {
  busy: { phase: PhaseKey; projectId: string; startedAt: number } | null;
  error: { phase: PhaseKey; projectId: string; text: string } | null;
  /** Resolves true when the agent answered. */
  ask: (settings: AiSettings, project: Project, phase: PhaseKey, prompt: string) => Promise<boolean>;
  stop: () => void;
  clearError: () => void;
}

export function useAgentChat(dispatch: Dispatch<Action>, notify: Notify, openRef: MutableRefObject<boolean>): ChatRunner {
  const [busy, setBusy] = useState<ChatRunner["busy"]>(null);
  const [error, setError] = useState<ChatRunner["error"]>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const ask: ChatRunner["ask"] = async (settings, project, phase, prompt) => {
    const text = prompt.trim();
    if (!text || abort.current) return false;
    const projectId = project.id;
    const before = project.copilot[phase] ?? [];
    const userTurn: CopilotTurn = { id: newId(), role: "user", text, at: new Date().toISOString() };
    dispatch({ type: "addCopilotTurn", projectId, phase, turn: userTurn });
    setError(null);
    setBusy({ phase, projectId, startedAt: Date.now() });
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      // The model code (with zod and the SDK) loads on first use, keeping the app quick to open.
      const { askAgent } = await import("./ai");
      const reply = await askAgent({ settings, project, phase, history: toHistory(before), message: text, signal: ctrl.signal });
      dispatch({ type: "addCopilotTurn", projectId, phase, turn: { id: newId(), role: "assistant", text: reply.summary, at: new Date().toISOString(), reply } });
      if (!openRef.current) notify(`The ${AGENTS[phase].name} has answered. Open AI agents to read it.`);
      return true;
    } catch (e) {
      // Take the question back out, so the conversation never shows a question without an answer.
      dispatch({ type: "removeCopilotTurn", projectId, phase, turnId: userTurn.id });
      if (!ctrl.signal.aborted) {
        setError({ phase, projectId, text: message(e) });
        if (!openRef.current) notify(`The ${AGENTS[phase].name} could not answer: ${message(e)}`, "error");
      }
      return false;
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  return { busy, error, ask, stop: () => abort.current?.abort(), clearError: () => setError(null) };
}

export interface LeadBusy {
  kind: "planning" | "running";
  projectId: string;
  runId?: string;
  /** Index of the agent that is working, during a run. */
  step?: number;
  startedAt: number;
  stepStartedAt?: number;
}

export interface LeadRunner {
  busy: LeadBusy | null;
  error: string;
  makePlan: (settings: AiSettings, project: Project, goal: string) => Promise<void>;
  runPlan: (settings: AiSettings, project: Project, planned: LeadRun) => Promise<void>;
  stop: () => void;
}

export function useLeadRunner(dispatch: Dispatch<Action>, notify: Notify, openRef: MutableRefObject<boolean>): LeadRunner {
  const [busy, setBusy] = useState<LeadBusy | null>(null);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const makePlan: LeadRunner["makePlan"] = async (settings, project, text) => {
    const goal = text.trim();
    if (!goal || abort.current) return;
    const projectId = project.id;
    setError("");
    const mode: LeadRun["mode"] = notReadyReason(settings, "agent") === null ? "model" : "offline";
    const save = (run: LeadRun) => dispatch({ type: "setLeadRun", projectId, run });
    if (notReadyReason(settings, "lead") !== null) {
      save({ ...newRun(newId(), goal, rulePlan(project, goal), "rules", mode), note: "Planned by the app's own rules, because no model is set up for the DMAIC Lead." });
      return;
    }
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ kind: "planning", projectId, startedAt: Date.now() });
    try {
      const { planWithModel } = await import("./ai");
      const plan = await planWithModel(settings, project, goal, ctrl.signal);
      save({ ...newRun(newId(), goal, plan.steps, "model", mode), note: plan.reasoning });
    } catch (e) {
      // A failed plan is not a dead end: the rules plan instead, and the note says why.
      if (!ctrl.signal.aborted) save({ ...newRun(newId(), goal, rulePlan(project, goal), "rules", mode), note: `Planned by the app's own rules, because the model could not plan: ${message(e)}` });
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  const runPlan: LeadRunner["runPlan"] = async (settings, project, planned) => {
    if (abort.current) return;
    setError("");
    const projectId = project.id;
    const id = planned.id;
    const agentsReady = notReadyReason(settings, "agent") === null;
    const leadReady = notReadyReason(settings, "lead") === null;
    const save = (run: LeadRun) => dispatch({ type: "setLeadRun", projectId, run });
    const patch = (p: Partial<LeadRun>) => dispatch({ type: "patchLeadRun", projectId, id, patch: p });
    // Results are set one at a time, so an Apply click during the run is never overwritten.
    const statuses: LeadStepResult["status"][] = planned.steps.map(() => "waiting");
    const setResult = (i: number, r: LeadStepResult) => {
      statuses[i] = r.status;
      dispatch({ type: "setLeadResult", projectId, id, index: i, result: r });
    };

    if (!agentsReady) {
      save({ ...planned, mode: "offline", status: "done", results: planned.steps.map(() => ({ status: "done" })), report: { ...offlineReport(project, planned.steps), by: "the app's own checks" } });
      return;
    }

    save({ ...planned, mode: "model", status: "running", results: planned.steps.map(() => ({ status: "waiting" })) });
    const ctrl = new AbortController();
    abort.current = ctrl;
    const startedAt = Date.now();
    const replies: (AgentReply | undefined)[] = [];
    const stop = () => {
      statuses.forEach((st, i) => (st === "running" || st === "waiting") && setResult(i, { status: "skipped" }));
      patch({ status: "stopped" });
    };
    try {
      const ai = await import("./ai");
      for (let i = 0; i < planned.steps.length; i++) {
        if (ctrl.signal.aborted) break;
        const step = planned.steps[i];
        setBusy({ kind: "running", projectId, runId: id, step: i, startedAt, stepStartedAt: Date.now() });
        setResult(i, { status: "running" });
        try {
          const reply = await ai.askAgent({
            settings,
            project,
            phase: step.agent,
            history: [],
            message: stepMessage(planned.goal, step, handoffNotes(planned.steps.slice(0, i), replies)),
            scope: "phase",
            signal: ctrl.signal,
          });
          replies[i] = reply;
          setResult(i, { status: "done", reply });
        } catch (e) {
          if (ctrl.signal.aborted) break;
          // One agent failing does not stop the others.
          setResult(i, { status: "failed", error: message(e) });
        }
      }
      if (ctrl.signal.aborted) return stop();
      setBusy({ kind: "running", projectId, runId: id, startedAt, stepStartedAt: Date.now() });
      let report: LeadRun["report"];
      if (replies.some(Boolean) && leadReady) {
        try {
          report = { ...(await ai.combineWithModel(settings, planned.goal, planned.steps, replies, ctrl.signal)), by: providerLabel(settings, "lead") };
        } catch (e) {
          if (ctrl.signal.aborted) return stop();
          report = { ...combineFallback(planned.steps, replies), by: `the agents' own words (the Lead's summary failed: ${message(e)})` };
        }
      } else {
        report = { ...combineFallback(planned.steps, replies), by: replies.some(Boolean) ? "the agents' own words" : "nobody: every agent failed" };
      }
      patch({ status: "done", report });
      const answered = replies.filter(Boolean).length;
      if (!openRef.current) notify(`The DMAIC Lead finished: ${answered} of ${planned.steps.length} agents answered. Open AI agents to see the summary.`, answered ? "info" : "error");
    } catch (e) {
      setError(message(e));
      stop();
    } finally {
      abort.current = null;
      setBusy(null);
    }
  };

  return { busy, error, makePlan, runPlan, stop: () => abort.current?.abort() };
}

/** Seconds since a moment, refreshed every second while `since` is set. */
export function useElapsed(since: number | undefined): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  return since ? Math.max(0, Math.round((now - since) / 1000)) : 0;
}

export function formatElapsed(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

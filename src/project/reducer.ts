/**
 * Every change to the workspace goes through this reducer, so the rules for
 * what marks a project "unsaved" live in one place.
 */
import type { Dataset } from "../data/dataset";
import { PHASES } from "../tools/catalog";
import { DEFAULT_RULES } from "../stats/spc";
import type { PhaseKey, RawValues } from "../tools/types";
import type { VisualState } from "../visual/types";
import type { CopilotTurn, Evidence, KaizenLoop, LeadRun, LeadStepResult, Project, RunResult, View, Workspace } from "./types";

export type Action =
  | { type: "selectProject"; id: string }
  | { type: "newProject" }
  | { type: "addProject"; project: Project }
  | { type: "renameProject"; name: string }
  | { type: "deleteProject"; id: string }
  | { type: "setPhase"; phase: PhaseKey }
  | { type: "selectTool"; phase: PhaseKey; name: string }
  | { type: "setInputs"; toolId: string; values: RawValues }
  | { type: "setResult"; toolId: string; result: RunResult | null }
  | { type: "setForm"; formId: string; value: unknown }
  | { type: "setDataset"; dataset: Dataset | null }
  | { type: "saveEvidence"; evidence: Evidence }
  | { type: "removeEvidence"; id: string }
  | { type: "toggleGate"; phase: PhaseKey; index: number }
  | { type: "setRules"; rules: boolean[] }
  | { type: "markSaved"; id: string; at: string }
  | { type: "setView"; view: View }
  | { type: "setVisualFilter"; filter: PhaseKey | "all" }
  | { type: "openVisual"; id: string | null; phase?: PhaseKey }
  | { type: "setVisualState"; id: string; state: VisualState }
  | { type: "addKaizen"; loop: KaizenLoop }
  | { type: "setKaizenStatus"; id: string; status: KaizenLoop["status"] }
  // Copilot actions name their project, so a reply that arrives after the user
  // switched project tabs still lands in the project it was asked from.
  | { type: "setCopilot"; phase: PhaseKey; turns: CopilotTurn[]; projectId?: string }
  | { type: "addCopilotTurn"; phase: PhaseKey; turn: CopilotTurn; projectId: string }
  | { type: "removeCopilotTurn"; phase: PhaseKey; turnId: string; projectId: string }
  | { type: "setLeadRun"; run: LeadRun; projectId?: string }
  | { type: "removeLeadRun"; id: string }
  | { type: "patchLeadRun"; id: string; patch: Partial<LeadRun>; projectId?: string }
  | { type: "setLeadResult"; id: string; index: number; result: LeadStepResult; projectId?: string }
  | { type: "clearLead" }
  | { type: "setWatchdogAuto"; on: boolean }
  | { type: "notice"; text: string; tone: "info" | "error" }
  | { type: "clearNotice" };

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function blankProject(name = "Untitled project"): Project {
  return {
    id: newId(),
    name,
    dataset: null,
    phase: "D",
    selected: { D: PHASES.D.defaultTool, M: PHASES.M.defaultTool, A: PHASES.A.defaultTool, I: PHASES.I.defaultTool, C: PHASES.C.defaultTool },
    inputs: {},
    forms: {},
    evidence: [],
    gates: {},
    rules: [...DEFAULT_RULES],
    view: "workbench",
    visualFilter: "all",
    visualTool: null,
    visuals: {},
    kaizen: [],
    copilot: {},
    lead: [],
    watchdogAuto: true,
    savedAt: null,
    dirty: true,
    results: {},
  };
}

/** Applies a change to the active project. `dirty` says whether it counts as unsaved work. */
function updateActive(ws: Workspace, change: (p: Project) => Partial<Project>, dirty: boolean): Workspace {
  return updateProject(ws, ws.activeId, change, dirty);
}

/** Applies a change to one project, active or not. */
function updateProject(ws: Workspace, id: string | undefined, change: (p: Project) => Partial<Project>, dirty: boolean): Workspace {
  const target = id ?? ws.activeId;
  return {
    ...ws,
    projects: ws.projects.map((p) => (p.id === target ? { ...p, ...change(p), dirty: p.dirty || dirty } : p)),
  };
}

export function reducer(ws: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "selectProject":
      return ws.projects.some((p) => p.id === action.id) ? { ...ws, activeId: action.id } : ws;
    case "newProject": {
      const p = blankProject();
      return { ...ws, projects: [...ws.projects, p], activeId: p.id };
    }
    case "addProject":
      return { ...ws, projects: [...ws.projects, action.project], activeId: action.project.id };
    case "renameProject":
      return updateActive(ws, () => ({ name: action.name }), true);
    case "deleteProject": {
      const projects = ws.projects.filter((p) => p.id !== action.id);
      if (projects.length === 0) {
        const p = blankProject();
        return { ...ws, projects: [p], activeId: p.id };
      }
      const activeId = ws.activeId === action.id ? projects[Math.max(0, ws.projects.findIndex((p) => p.id === action.id) - 1)].id : ws.activeId;
      return { ...ws, projects, activeId };
    }
    case "setPhase":
      return updateActive(ws, () => ({ phase: action.phase }), false);
    case "selectTool":
      return updateActive(ws, (p) => ({ phase: action.phase, selected: { ...p.selected, [action.phase]: action.name } }), false);
    case "setInputs":
      return updateActive(ws, (p) => ({ inputs: { ...p.inputs, [action.toolId]: action.values } }), false);
    case "setResult":
      return updateActive(ws, (p) => {
        const results = { ...p.results };
        if (action.result) results[action.toolId] = action.result;
        else delete results[action.toolId];
        return { results };
      }, false);
    case "setForm":
      return updateActive(ws, (p) => ({ forms: { ...p.forms, [action.formId]: action.value } }), true);
    case "setDataset":
      return updateActive(ws, () => ({ dataset: action.dataset }), true);
    case "saveEvidence":
      // Saving the same tool to the same phase again replaces the earlier result.
      return updateActive(ws, (p) => ({
        evidence: [...p.evidence.filter((ev) => !(ev.phase === action.evidence.phase && ev.tool === action.evidence.tool)), action.evidence],
      }), true);
    case "removeEvidence":
      return updateActive(ws, (p) => ({ evidence: p.evidence.filter((ev) => ev.id !== action.id) }), true);
    case "toggleGate":
      return updateActive(ws, (p) => {
        const key = `${action.phase}:${action.index}`;
        return { gates: { ...p.gates, [key]: !p.gates[key] } };
      }, true);
    case "setRules":
      return updateActive(ws, () => ({ rules: action.rules }), true);
    case "setView":
      return updateActive(ws, () => ({ view: action.view }), false);
    case "setVisualFilter":
      return updateActive(ws, (p) => ({ visualFilter: action.filter, visualTool: null, phase: action.filter === "all" ? p.phase : action.filter }), false);
    case "openVisual":
      return updateActive(ws, (p) => ({ view: "visual", visualTool: action.id, phase: action.phase ?? p.phase }), false);
    case "setVisualState":
      return updateActive(ws, (p) => ({ visuals: { ...p.visuals, [action.id]: action.state } }), true);
    case "addKaizen":
      return updateActive(ws, (p) => (p.kaizen.some((k) => k.key === action.loop.key) ? {} : { kaizen: [...p.kaizen, action.loop] }), true);
    case "setKaizenStatus":
      return updateActive(ws, (p) => ({ kaizen: p.kaizen.map((k) => (k.id === action.id ? { ...k, status: action.status } : k)) }), true);
    case "setCopilot":
      return updateProject(ws, action.projectId, (p) => ({ copilot: { ...p.copilot, [action.phase]: action.turns } }), true);
    case "addCopilotTurn":
      return updateProject(ws, action.projectId, (p) => ({ copilot: { ...p.copilot, [action.phase]: [...(p.copilot[action.phase] ?? []), action.turn] } }), true);
    case "removeCopilotTurn":
      return updateProject(ws, action.projectId, (p) => ({ copilot: { ...p.copilot, [action.phase]: (p.copilot[action.phase] ?? []).filter((t) => t.id !== action.turnId) } }), true);
    case "removeLeadRun":
      return updateActive(ws, (p) => ({ lead: p.lead.filter((r) => r.id !== action.id) }), true);
    case "setLeadRun":
      // Replace the run with the same id, or add it; keep the five most recent.
      return updateProject(ws, action.projectId, (p) => {
        const others = p.lead.filter((r) => r.id !== action.run.id);
        const index = p.lead.findIndex((r) => r.id === action.run.id);
        const runs = index >= 0 ? p.lead.map((r) => (r.id === action.run.id ? action.run : r)) : [...others, action.run];
        return { lead: runs.slice(-5) };
      }, true);
    case "patchLeadRun":
      return updateProject(ws, action.projectId, (p) => ({ lead: p.lead.map((r) => (r.id === action.id ? { ...r, ...action.patch } : r)) }), true);
    case "setLeadResult":
      return updateProject(ws, action.projectId, (p) => ({
        lead: p.lead.map((r) => (r.id === action.id ? { ...r, results: r.results.map((x, i) => (i === action.index ? action.result : x)) } : r)),
      }), true);
    case "clearLead":
      return updateActive(ws, () => ({ lead: [] }), true);
    case "setWatchdogAuto":
      return updateActive(ws, () => ({ watchdogAuto: action.on }), true);
    case "markSaved":
      return { ...ws, projects: ws.projects.map((p) => (p.id === action.id ? { ...p, dirty: false, savedAt: action.at } : p)) };
    case "notice":
      return { ...ws, notice: { text: action.text, tone: action.tone } };
    case "clearNotice":
      return { ...ws, notice: null };
  }
}

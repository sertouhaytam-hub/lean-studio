import type { Dataset } from "../data/dataset";
import type { PhaseKey, RawValues, Report } from "../tools/types";
import type { VisualState } from "../visual/types";
import type { AgentReply } from "../copilot/schema";

/** A result saved to a phase. `versions` records the column versions it was computed from. */
export interface Evidence {
  id: string;
  phase: PhaseKey;
  /** Catalog entry name, e.g. "P chart", or the visual's name. */
  tool: string;
  /** Tool id; visuals are stored as "visual:<id>". */
  toolId: string;
  note: string;
  savedAt: string;
  report: Report;
  versions: Record<string, number>;
}

/** The latest run of a tool. Kept in memory only; it is not saved with the project. */
export interface RunResult {
  report?: Report;
  error?: string;
  at: string;
  versions: Record<string, number>;
  /** The inputs the result was computed from, to notice when they change. */
  inputsKey?: string;
}

/** A loop back to Analyze or Define, opened when the watchdog sees a control chart signal. */
export interface KaizenLoop {
  id: string;
  /** Identifies the signal so the same one never opens two loops. */
  key: string;
  createdAt: string;
  source: string;
  detail: string;
  target: "A" | "D";
  status: "open" | "closed";
  /** The chart and flagged points this loop covers, so new points elsewhere open a new loop. */
  chart?: string;
  points?: number[];
}

export interface CopilotTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  reply?: AgentReply;
  /** Proposal groups the user has applied, so the buttons show it. */
  applied?: string[];
}

/** One step of a DMAIC Lead plan: which phase agent to ask, and what. */
export interface LeadStep {
  agent: PhaseKey;
  task: string;
  why: string;
}

export interface LeadStepResult {
  status: "waiting" | "running" | "done" | "failed" | "skipped";
  reply?: AgentReply;
  error?: string;
  /** Proposal groups the user has applied from this reply. */
  applied?: string[];
}

export interface LeadPriority {
  action: string;
  agent: PhaseKey;
  why: string;
}

/** A DMAIC Lead run: the goal, the plan, each agent's answer and the combined report. */
export interface LeadRun {
  id: string;
  at: string;
  goal: string;
  /** "rules" when the app planned it, "model" when a model did. */
  plannedBy: "rules" | "model";
  /** "offline" runs use the app's own checks instead of a model. */
  mode: "model" | "offline";
  status: "planned" | "running" | "done" | "stopped";
  steps: LeadStep[];
  results: LeadStepResult[];
  /** Why the plan looks the way it does, or why the rules stepped in. */
  note?: string;
  report?: { summary: string; priorities: LeadPriority[]; by: string };
}

export type View = "workbench" | "visual";

export interface Project {
  id: string;
  name: string;
  dataset: Dataset | null;
  phase: PhaseKey;
  /** Selected catalog entry for each phase. */
  selected: Record<PhaseKey, string>;
  /** Form values for each analysis tool, by tool id. */
  inputs: Record<string, RawValues>;
  /** Data for each interactive form, by form id. */
  forms: Record<string, unknown>;
  evidence: Evidence[];
  /** Tollgate checkboxes, keyed "D:0", "M:2" … */
  gates: Record<string, boolean>;
  /** Run rules applied to every control chart in the project. */
  rules: boolean[];
  view: View;
  /** Phase filter in the visual tool picker; "all" shows every tool. */
  visualFilter: PhaseKey | "all";
  /** Open visual tool, or null for the picker. */
  visualTool: string | null;
  /** Data for each visual tool, by visual id. */
  visuals: Record<string, VisualState>;
  kaizen: KaizenLoop[];
  copilot: Partial<Record<PhaseKey, CopilotTurn[]>>;
  /** DMAIC Lead runs, newest last (the last few are kept). */
  lead: LeadRun[];
  /** Open a Kaizen loop automatically when the watchdog finds a new signal. */
  watchdogAuto: boolean;
  savedAt: string | null;
  dirty: boolean;
  results: Record<string, RunResult>;
}

export interface Workspace {
  projects: Project[];
  activeId: string;
  /** A message for the save area, e.g. a storage error. */
  notice: { text: string; tone: "info" | "error" } | null;
}

/**
 * Saves projects in the browser's local storage, one key per project plus an
 * index of open tabs. Every access is wrapped: storage can be full, disabled
 * (private windows) or hold data from an older version.
 */
import { DEFAULT_RULES } from "../stats/spc";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER } from "../tools/types";
import type { Project } from "./types";

const PREFIX = "leanstats.v1";
const INDEX_KEY = `${PREFIX}.index`;
const projectKey = (id: string) => `${PREFIX}.project.${id}`;

interface Index {
  order: string[];
  activeId: string;
}

export type SaveOutcome = { ok: true; at: string } | { ok: false; message: string };

function readIndex(): Index | null {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Index;
    return Array.isArray(parsed.order) ? parsed : null;
  } catch {
    return null;
  }
}

function writeIndex(index: Index): void {
  localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

/** Fills fields added in later versions so older saved projects still open. */
function normalize(p: Partial<Project> & { id: string; name: string }): Project {
  const selected = { ...Object.fromEntries(PHASE_ORDER.map((k) => [k, PHASES[k].defaultTool])), ...(p.selected ?? {}) } as Project["selected"];
  return {
    id: p.id,
    name: p.name,
    dataset: p.dataset ?? null,
    phase: p.phase && PHASE_ORDER.includes(p.phase) ? p.phase : "D",
    selected,
    inputs: p.inputs ?? {},
    forms: p.forms ?? {},
    evidence: Array.isArray(p.evidence) ? p.evidence : [],
    gates: p.gates ?? {},
    rules: Array.isArray(p.rules) && p.rules.length === DEFAULT_RULES.length ? p.rules : [...DEFAULT_RULES],
    view: p.view === "visual" ? "visual" : "workbench",
    visualFilter: p.visualFilter && (p.visualFilter === "all" || PHASE_ORDER.includes(p.visualFilter)) ? p.visualFilter : "all",
    visualTool: typeof p.visualTool === "string" ? p.visualTool : null,
    visuals: p.visuals && typeof p.visuals === "object" ? p.visuals : {},
    kaizen: Array.isArray(p.kaizen) ? p.kaizen : [],
    copilot: p.copilot && typeof p.copilot === "object" ? p.copilot : {},
    // A run interrupted by closing the app is shown as stopped.
    lead: Array.isArray(p.lead) ? p.lead.map((r) => (r.status === "running" ? { ...r, status: "stopped" as const, results: r.results.map((x) => (x.status === "running" || x.status === "waiting" ? { ...x, status: "skipped" as const } : x)) } : r)) : [],
    watchdogAuto: p.watchdogAuto !== false,
    savedAt: p.savedAt ?? null,
    dirty: false,
    results: {},
  };
}

export function loadWorkspace(): { projects: Project[]; activeId: string; skipped: number } | null {
  const index = readIndex();
  if (!index || index.order.length === 0) return null;
  const projects: Project[] = [];
  let skipped = 0;
  for (const id of index.order) {
    try {
      const raw = localStorage.getItem(projectKey(id));
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.id !== "string" || typeof parsed.name !== "string") throw new Error("bad shape");
      projects.push(normalize(parsed));
    } catch {
      skipped++;
    }
  }
  if (projects.length === 0) return null;
  const activeId = projects.some((p) => p.id === index.activeId) ? index.activeId : projects[0].id;
  return { projects, activeId, skipped };
}

/** The saved form of a project: in-memory run results and the dirty flag are left out. */
export function serializeProject(p: Project, savedAt: string): string {
  const { results: _results, dirty: _dirty, ...rest } = p;
  return JSON.stringify({ ...rest, savedAt });
}

export function saveProject(p: Project, openIds: string[], activeId: string): SaveOutcome {
  const at = new Date().toISOString();
  try {
    localStorage.setItem(projectKey(p.id), serializeProject(p, at));
    const index = readIndex();
    const order = openIds.filter((id) => id === p.id || index?.order.includes(id));
    writeIndex({ order, activeId });
    return { ok: true, at };
  } catch (e) {
    const full = e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);
    return {
      ok: false,
      message: full
        ? "Browser storage is full, so the project was not saved. Use File › Export project file to keep a copy."
        : "This browser is blocking storage (a private window or strict privacy settings), so the project was not saved. Use File › Export project file to keep a copy.",
    };
  }
}

export function forgetProject(id: string, openIds: string[], activeId: string): void {
  try {
    localStorage.removeItem(projectKey(id));
    const index = readIndex();
    if (index) writeIndex({ order: index.order.filter((x) => x !== id && openIds.includes(x)), activeId });
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}

export function rememberActive(activeId: string): void {
  try {
    const index = readIndex();
    if (index && index.activeId !== activeId) writeIndex({ ...index, activeId });
  } catch {
    // Non-essential.
  }
}

/** Reads a project exported with File › Export project file. */
export function parseProjectFile(text: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file is not a Lean Studio project file (it is not valid JSON).");
  }
  const p = parsed as Partial<Project>;
  if (!p || typeof p !== "object" || typeof p.name !== "string") {
    throw new Error("That file is not a Lean Studio project file (it has no project name).");
  }
  return { ...normalize({ ...p, id: Math.random().toString(36).slice(2, 12), name: p.name }), dirty: true, savedAt: null };
}

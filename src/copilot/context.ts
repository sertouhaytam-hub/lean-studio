/**
 * The project snapshot sent to the model with each request: compact, factual
 * and limited to what the agent needs. Raw rows are included only when the
 * user allows it in the model settings.
 *
 * "phase" scope keeps only the agent's own phase (plus the charter, the
 * worksheet summary and open Kaizen loops). The DMAIC Lead's runs and local
 * models use it: smaller prompts fit small context windows and keep each
 * agent on its own job.
 */
import type { Project } from "../project/types";
import { columnKind, numbers, rowCount, textCells } from "../data/dataset";
import { describe } from "../stats/descriptive";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER, type PhaseKey } from "../tools/types";
import { getVisual } from "../visual/registry";
import { rowsOf } from "../visual/kit";
import type { Finding } from "./findings";

const round = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(5)) : null);

function worksheetSummary(project: Project, shareRows: boolean) {
  const ds = project.dataset;
  if (!ds) return null;
  const columns = ds.columns.map((c) => {
    const kind = columnKind(c);
    if (kind === "numeric") {
      try {
        const d = describe(numbers(ds, c.name));
        return { name: c.name, kind, n: d.n, mean: round(d.mean), sd: round(d.sd), min: round(d.min), max: round(d.max) };
      } catch {
        return { name: c.name, kind };
      }
    }
    const counts = new Map<string, number>();
    textCells(ds, c.name).forEach((v) => v !== null && counts.set(v, (counts.get(v) ?? 0) + 1));
    return { name: c.name, kind, levels: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([level, count]) => ({ level, count })) };
  });
  const out: Record<string, unknown> = { name: ds.name, rows: rowCount(ds), columns };
  if (shareRows) {
    out.firstRows = Array.from({ length: Math.min(10, rowCount(ds)) }, (_, i) => Object.fromEntries(ds.columns.map((c) => [c.name, c.values[i] ?? null])));
  }
  return out;
}

/** The team's own visual data, summarised table by table (sample data is left out). */
function visualsSummary(project: Project, only?: PhaseKey) {
  const out: Record<string, unknown> = {};
  for (const [id, st] of Object.entries(project.visuals)) {
    const def = getVisual(id);
    if (!def || (only && def.phase !== only)) continue;
    let metrics: { label: string; value: string }[] = [];
    try {
      metrics = (def.metrics?.(st, { rules: project.rules }) ?? []).map((m) => ({ label: m.label, value: m.value }));
    } catch {
      metrics = [];
    }
    const tables = Object.fromEntries(def.tables.filter((t) => !t.hidden).map((t) => [t.label, rowsOf(st, t.key).slice(0, 40).map((r) => Object.fromEntries(t.fields.map((f) => [f.label, r[f.key] ?? null])))]));
    out[def.name] = { phase: PHASES[def.phase].name, metrics, settings: st.params, tables };
  }
  return out;
}

export type ContextScope = "all" | "phase";

/** Forms each phase agent sees in "phase" scope, besides the charter. */
const PHASE_FORMS: Record<PhaseKey, string[]> = {
  D: ["sipoc"],
  M: [],
  A: ["fishbone"],
  I: ["fishbone", "controlplan"],
  C: ["controlplan"],
};

export function buildContext(project: Project, phase: PhaseKey, findings: Finding[], shareRows: boolean, scope: ContextScope = "all"): string {
  const narrow = scope === "phase";
  const form = (id: string) => (!narrow || PHASE_FORMS[phase].includes(id) ? project.forms[id] ?? null : undefined);
  const snapshot = {
    project: project.name,
    currentPhase: PHASES[phase].name,
    today: new Date().toISOString().slice(0, 10),
    charter: project.forms.charter ?? null,
    sipoc: form("sipoc"),
    fishbone: form("fishbone"),
    controlPlan: form("controlplan"),
    worksheet: worksheetSummary(project, shareRows),
    savedResults: PHASE_ORDER.filter((k) => !narrow || k === phase).map((k) => ({
      phase: PHASES[k].name,
      tollgate: PHASES[k].gates.map((g, i) => ({ item: g, done: !!project.gates[`${k}:${i}`] })),
      results: project.evidence.filter((e) => e.phase === k).map((e) => ({ tool: e.tool, result: e.note })),
    })),
    visualTools: visualsSummary(project, narrow ? phase : undefined),
    openKaizenLoops: project.kaizen.filter((k) => k.status === "open").map((k) => ({ source: k.source, detail: k.detail })),
    appFindingsForThisPhase: findings.map((f) => ({ title: f.title, detail: f.detail })),
  };
  // JSON.stringify drops the forms left out (undefined) in phase scope.
  return `<project_snapshot>\n${JSON.stringify(snapshot)}\n</project_snapshot>`;
}

export function snapshotSize(text: string): string {
  const kb = new Blob([text]).size / 1024;
  return kb < 1 ? "under 1 KB" : `${Math.round(kb)} KB`;
}


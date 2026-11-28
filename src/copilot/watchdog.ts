/**
 * The Control copilot's watchdog: finds run-rule violations on the project's
 * control charts and opens Kaizen loops back to Analyze.
 */
import type { Dispatch } from "react";
import type { Action } from "../project/reducer";
import { newId } from "../project/reducer";
import type { KaizenLoop, Project } from "../project/types";
import { RULE_TEXT } from "../stats/spc";
import { getVisual } from "../visual/registry";
import { rid, rowsOf, setRows } from "../visual/kit";
import { spcOutcome, spcSignals } from "../visual/tools/control";

export interface WatchSignal {
  key: string;
  /** Which chart: the SPC visual's chart type, or a saved chart. Independent of titles you can edit. */
  chart: string;
  points: number[];
  source: string;
  detail: string;
  /** Where the signal lives, so the copilot can open it. */
  where: { kind: "visual"; id: string } | { kind: "evidence"; phase: string; tool: string };
}

function describe(points: number[], rules: number[]): string {
  const pts = points.length > 6 ? `${points.slice(0, 6).join(", ")} and ${points.length - 6} more` : points.join(", ");
  return `Point${points.length === 1 ? "" : "s"} ${pts} break${points.length === 1 ? "s" : ""} ${rules.map((r) => `rule ${r} (${RULE_TEXT[r - 1].toLowerCase()})`).join(" and ")}.`;
}

/**
 * Signals on control charts the team is actually watching: the SPC visual once
 * it holds the team's own data, and control charts saved as evidence.
 */
export function watchSignals(project: Project): WatchSignal[] {
  const out: WatchSignal[] = [];
  const spcState = project.visuals.spc;
  if (spcState) {
    const o = spcOutcome(spcState, project.rules);
    const sig = spcSignals(o);
    if (sig.length) {
      const points = [...new Set(sig.map((x) => x.index + 1))].sort((a, b) => a - b);
      const rules = [...new Set(sig.flatMap((x) => x.rules))].sort((a, b) => a - b);
      const chart = `spc|${String(spcState.params.chart ?? "I-MR")}`;
      out.push({ key: `${chart}|${points.join(",")}`, chart, points, source: o.title, detail: describe(points, rules), where: { kind: "visual", id: "spc" } });
    }
  }
  for (const ev of project.evidence) {
    for (const chart of ev.report.charts ?? []) {
      if (chart.kind !== "control" || chart.series.flags.length === 0) continue;
      const points = chart.series.flags.map((f) => f.index + 1);
      const rules = [...new Set(chart.series.flags.flatMap((f) => f.rules))].sort((a, b) => a - b);
      const id = `ev|${ev.id}|${chart.series.label}`;
      out.push({ key: `${id}|${points.join(",")}`, chart: id, points, source: `${chart.title} (saved in ${ev.tool})`, detail: describe(points, rules), where: { kind: "evidence", phase: ev.phase, tool: ev.tool } });
    }
  }
  return out;
}

/** The loop that already covers every flagged point of this signal, if any. */
export function coveringLoop(project: Project, signal: WatchSignal): KaizenLoop | undefined {
  return project.kaizen.find((k) => k.key === signal.key || (k.chart === signal.chart && signal.points.every((p) => k.points?.includes(p))));
}

/** Opens a Kaizen loop back to Analyze and puts an investigation card on the Kanban board. */
export function openKaizenLoop(project: Project, dispatch: Dispatch<Action>, signal: WatchSignal): KaizenLoop | null {
  if (coveringLoop(project, signal)) return null;
  const loop: KaizenLoop = { id: newId(), key: signal.key, chart: signal.chart, points: signal.points, createdAt: new Date().toISOString(), source: signal.source, detail: signal.detail, target: "A", status: "open" };
  dispatch({ type: "addKaizen", loop });
  const kanban = getVisual("kanban");
  if (kanban) {
    const st = project.visuals.kanban ?? kanban.sample();
    dispatch({ type: "setVisualState", id: "kanban", state: setRows(st, "cards", [...rowsOf(st, "cards"), { id: rid(), card: `Kaizen loop: investigate ${signal.source}`, column: "To do", owner: "", priority: "High" }]) });
  }
  return loop;
}

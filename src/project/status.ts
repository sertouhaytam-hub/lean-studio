import { PHASES } from "../tools/catalog";
import type { PhaseKey } from "../tools/types";
import { changedColumns } from "./staleness";
import type { Project } from "./types";

export interface PhaseStatus {
  label: string;
  started: boolean;
  passed: boolean;
  needsRerun: number;
}

/** What the DMAIC bar shows under each phase name. */
export function phaseStatus(project: Project, phase: PhaseKey): PhaseStatus {
  const total = PHASES[phase].gates.length;
  const done = PHASES[phase].gates.filter((_, i) => project.gates[`${phase}:${i}`]).length;
  const items = project.evidence.filter((e) => e.phase === phase);
  const needsRerun = items.filter((e) => changedColumns(project.dataset, e.versions).length > 0).length;
  const passed = done === total;
  const loops = project.kaizen.filter((k) => k.status === "open" && k.target === phase).length;
  let label: string;
  if (loops) label = `${loops} Kaizen loop${loops === 1 ? "" : "s"} open`;
  else if (needsRerun) label = `${needsRerun} need${needsRerun === 1 ? "s" : ""} rerun`;
  else if (passed) label = "Tollgate passed";
  else if (done > 0) label = `${done} of ${total} done`;
  else if (items.length > 0) label = `${items.length} saved`;
  else label = "Not started";
  return { label, started: done > 0 || items.length > 0 || loops > 0, passed, needsRerun: needsRerun + loops };
}

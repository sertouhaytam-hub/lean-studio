import type { Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import type { PhaseKey } from "../tools/types";
import { DEFINE_VISUALS } from "./tools/define";
import { MEASURE_VISUALS } from "./tools/measure";
import { ANALYZE_VISUALS } from "./tools/analyze";
import { IMPROVE_VISUALS } from "./tools/improve";
import { CONTROL_VISUALS } from "./tools/control";
import type { VisualDef, VisualState } from "./types";

export const VISUALS: VisualDef[] = [...DEFINE_VISUALS, ...MEASURE_VISUALS, ...ANALYZE_VISUALS, ...IMPROVE_VISUALS, ...CONTROL_VISUALS];

const BY_ID = new Map(VISUALS.map((v) => [v.id, v]));

export function getVisual(id: string | null | undefined): VisualDef | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export function visualsFor(phase: PhaseKey | "all"): VisualDef[] {
  return phase === "all" ? VISUALS : VISUALS.filter((v) => v.phase === phase);
}

export function searchVisuals(query: string, phase: PhaseKey | "all"): VisualDef[] {
  const q = query.trim().toLowerCase();
  const list = q ? VISUALS : visualsFor(phase);
  return q ? list.filter((v) => `${v.name} ${v.short}`.toLowerCase().includes(q)) : list;
}

/**
 * The data a visual shows. Linked visuals (SIPOC, fishbone) read the workbench
 * form, but keep their own row layout while it still produces the same form,
 * so rows don't jump around while you edit.
 */
export function visualState(def: VisualDef, project: Project): VisualState {
  const own = project.visuals[def.id];
  if (!def.link) return own ?? def.sample();
  const form = project.forms[def.link.formId];
  if (form === undefined) return own ?? def.sample();
  if (own && JSON.stringify(def.link.toForm(own)) === JSON.stringify(form)) return own;
  return def.link.fromForm(form);
}

export function writeVisual(def: VisualDef, next: VisualState, dispatch: Dispatch<Action>): void {
  dispatch({ type: "setVisualState", id: def.id, state: next });
  if (def.link) dispatch({ type: "setForm", formId: def.link.formId, value: def.link.toForm(next) });
}

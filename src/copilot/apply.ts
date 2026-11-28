/**
 * Applies a copilot suggestion to the project. Every function returns a short
 * message saying what changed; nothing is applied without the user's click.
 */
import type { Dispatch } from "react";
import type { Charter } from "../forms/DefineForms";
import type { Cause, Fishbone } from "../forms/AnalyzeForms";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { getVisual } from "../visual/registry";
import { rid, rowsOf, s, setRows, state } from "../visual/kit";
import { addKanbanCards } from "./findings";
import type { AgentReply } from "./schema";

const BLANK_CHARTER: Charter = { ctq: "", problem: "", businessCase: "", goal: "", inScope: "", outOfScope: "", sponsor: "", lead: "" };

export function applyCharter(project: Project, dispatch: Dispatch<Action>, c: NonNullable<AgentReply["charter"]>): string {
  const current = (project.forms.charter as Charter | undefined) ?? BLANK_CHARTER;
  dispatch({ type: "setForm", formId: "charter", value: { ...current, ...c } });
  return "Updated the charter (sponsor and project lead were left as they were).";
}

export function applySipoc(dispatch: Dispatch<Action>, sp: NonNullable<AgentReply["sipoc"]>): string {
  const join = (l: string[]) => l.map((x) => x.trim()).filter(Boolean).join("\n");
  dispatch({ type: "setForm", formId: "sipoc", value: { suppliers: join(sp.suppliers), inputs: join(sp.inputs), process: join(sp.process), outputs: join(sp.outputs), customers: join(sp.customers) } });
  return `Replaced the SIPOC with a ${sp.process.length}-step version.`;
}

export function applyCtq(dispatch: Dispatch<Action>, rows: AgentReply["ctqTree"]): string {
  dispatch({ type: "setVisualState", id: "ctq", state: state({ rows: rows.map((r) => ({ need: r.need, driver: r.driver, ctq: r.ctq, spec: r.spec })) }) });
  return `Replaced the CTQ tree with ${rows.length} requirements.`;
}

const SIX_M_TO_FORM: Record<string, keyof Fishbone> = {
  "Man (people)": "People", Machine: "Machine", Material: "Material", Method: "Method", Measurement: "Measurement", "Mother Nature (environment)": "Environment",
};

export function applyFishbone(project: Project, dispatch: Dispatch<Action>, causes: AgentReply["fishboneCauses"]): string {
  const fb = { ...((project.forms.fishbone as Fishbone | undefined) ?? (Object.fromEntries(Object.values(SIX_M_TO_FORM).map((c) => [c, []])) as unknown as Fishbone)) } as Record<string, unknown>;
  let added = 0;
  for (const c of causes) {
    const cat = SIX_M_TO_FORM[c.category] ?? "Method";
    const list = [...((fb[cat] as Cause[] | undefined) ?? [])];
    if (list.some((x) => x.text.toLowerCase() === c.cause.toLowerCase())) continue;
    list.push({ id: rid(), text: c.cause, evidence: "Suggested by the copilot; not tested yet", status: "open", subs: c.subCauses.join(", ") });
    fb[cat] = list;
    added++;
  }
  dispatch({ type: "setForm", formId: "fishbone", value: fb });
  return added ? `Added ${added} suspected cause${added === 1 ? "" : "s"} to the fishbone, marked as not tested yet.` : "Those causes are already on the fishbone.";
}

export function applyCountermeasures(project: Project, dispatch: Dispatch<Action>, list: AgentReply["countermeasures"]): string {
  const def = getVisual("pugh");
  let added = 0;
  if (def) {
    const st = project.visuals.pugh ?? def.sample();
    const names = new Set(rowsOf(st, "alternatives").map((r) => s(r.name).toLowerCase()));
    const fresh = list.filter((c) => !names.has(c.title.toLowerCase()));
    added = fresh.length;
    dispatch({ type: "setVisualState", id: "pugh", state: setRows(st, "alternatives", [...rowsOf(st, "alternatives"), ...fresh.map((c) => ({ id: rid(), name: c.title }))]) });
  }
  addKanbanCards(project, dispatch, list.map((c) => ({ card: `Evaluate: ${c.title}`, priority: c.impact === "High" ? "High" : "Medium" })));
  return `Added ${added} option${added === 1 ? "" : "s"} to the Pugh matrix to score, and evaluation cards to the Kanban board.`;
}

export function applyKanban(project: Project, dispatch: Dispatch<Action>, cards: AgentReply["kanbanCards"]): string {
  return addKanbanCards(project, dispatch, cards.map((c) => ({ card: c.card, priority: c.priority, owner: c.owner })));
}

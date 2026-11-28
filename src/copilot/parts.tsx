/** Pieces shared by the phase agents and the DMAIC Lead: finding cards, agent replies, phase badges. */
import { useState, type Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { PHASE_THEME } from "../theme/phases";
import type { PhaseKey } from "../tools/types";
import { Button } from "../components/ui";
import { applyCharter, applyCountermeasures, applyCtq, applyFishbone, applyKanban, applySipoc } from "./apply";
import type { Finding } from "./findings";
import type { AgentReply } from "./schema";

export type Notify = (text: string, tone?: "info" | "error") => void;

export function PhaseBadge({ phase }: { phase: PhaseKey }) {
  return <span className="phase-badge" style={{ background: PHASE_THEME[phase].ink }} aria-hidden="true">{phase}</span>;
}

/** Read before each finding by screen readers; sighted users see a coloured dot. */
const TONE_LABEL: Record<Finding["tone"], string> = { good: "Good: ", warn: "Warning: ", bad: "Problem: ", info: "Note: " };

export function FindingCard({ f, project, dispatch, notify }: { f: Finding; project: Project; dispatch: Dispatch<Action>; notify: Notify }) {
  return (
    <li className={`finding finding--${f.tone}`}>
      <span className="finding__title"><span className="sr-only">{TONE_LABEL[f.tone]}</span>{f.title}</span>
      <span className="finding__detail">{f.detail}</span>
      {f.actions && f.actions.length > 0 && (
        <div className="finding__actions">
          {f.actions.map((a) => (
            <Button key={a.label} small onClick={() => {
              const msg = a.run(project, dispatch);
              if (msg) notify(msg);
            }}>{a.label}</Button>
          ))}
        </div>
      )}
    </li>
  );
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const SECTIONS: { key: keyof AgentReply; label: (r: AgentReply) => string | null }[] = [
  { key: "charter", label: (r) => (r.charter ? "Apply to the charter" : null) },
  { key: "sipoc", label: (r) => (r.sipoc ? "Replace the SIPOC" : null) },
  { key: "ctqTree", label: (r) => (r.ctqTree.length ? `Replace the CTQ tree (${r.ctqTree.length})` : null) },
  { key: "fishboneCauses", label: (r) => (r.fishboneCauses.length ? `Add ${count(r.fishboneCauses.length, "cause")} to the fishbone` : null) },
  { key: "countermeasures", label: (r) => (r.countermeasures.length ? `Add ${count(r.countermeasures.length, "option")} to the Pugh matrix` : null) },
  { key: "kanbanCards", label: (r) => (r.kanbanCards.length ? `Add ${count(r.kanbanCards.length, "card")} to the Kanban board` : null) },
];

const filled = (v: unknown) => !!v && typeof v === "object" && Object.values(v as Record<string, unknown>).some((x) => (typeof x === "string" ? x.trim() !== "" : !!x));

/** What a suggestion would overwrite, or null when it only adds. */
export function overwrites(project: Project, key: keyof AgentReply): string | null {
  if (key === "charter" && filled(project.forms.charter)) return "This changes the problem, CTQ, business case, goal and scope in your charter (sponsor and lead stay).";
  if (key === "sipoc" && filled(project.forms.sipoc)) return "This replaces the SIPOC you already have.";
  if (key === "ctqTree" && project.visuals.ctq) return "This replaces the CTQ tree you already have.";
  return null;
}

/** One agent reply, with an Apply button for each kind of suggestion. Nothing changes until it is clicked. */
export function ReplyView({ reply: r, applied, project, dispatch, notify, onApplied }: { reply: AgentReply; applied?: string[]; project: Project; dispatch: Dispatch<Action>; notify: Notify; onApplied: (key: string) => void }) {
  const [confirming, setConfirming] = useState<keyof AgentReply | null>(null);
  const apply = (key: keyof AgentReply) => {
    let msg = "";
    if (key === "charter" && r.charter) msg = applyCharter(project, dispatch, r.charter);
    if (key === "sipoc" && r.sipoc) msg = applySipoc(dispatch, r.sipoc);
    if (key === "ctqTree") msg = applyCtq(dispatch, r.ctqTree);
    if (key === "fishboneCauses") msg = applyFishbone(project, dispatch, r.fishboneCauses);
    if (key === "countermeasures") msg = applyCountermeasures(project, dispatch, r.countermeasures);
    if (key === "kanbanCards") msg = applyKanban(project, dispatch, r.kanbanCards);
    if (msg) notify(msg);
    setConfirming(null);
    onApplied(String(key));
  };
  // Suggestions that would overwrite the team's work ask first.
  const onPress = (key: keyof AgentReply) => (overwrites(project, key) ? setConfirming(key) : apply(key));
  const buttons = SECTIONS.map(({ key, label }) => ({ key, text: label(r), done: !!applied?.includes(String(key)) })).filter((b) => b.text);
  const pending = buttons.some((b) => !b.done);
  return (
    <div className="reply">
      <p>{r.summary}</p>
      {r.findings.length > 0 && <ul className="reply__list">{r.findings.map((f, i) => <li key={i}><b>{f.title}.</b> {f.detail}</li>)}</ul>}
      {r.charter && (
        <dl className="reply__charter">
          {([["Problem", r.charter.problem], ["CTQ", r.charter.ctq], ["Business case", r.charter.businessCase], ["Goal", r.charter.goal], ["In scope", r.charter.inScope], ["Out of scope", r.charter.outOfScope]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      {r.sipoc && <p className="small"><b>SIPOC process:</b> {r.sipoc.process.join(" → ")}</p>}
      {r.ctqTree.length > 0 && <ul className="reply__list">{r.ctqTree.map((c, i) => <li key={i}><b>{c.ctq}</b> ({c.spec}): {c.need}</li>)}</ul>}
      {r.fishboneCauses.length > 0 && <ul className="reply__list">{r.fishboneCauses.map((c, i) => <li key={i}><b>{c.category}:</b> {c.cause}{c.subCauses.length ? ` (${c.subCauses.join(", ")})` : ""}</li>)}</ul>}
      {r.countermeasures.length > 0 && <ul className="reply__list">{r.countermeasures.map((c, i) => <li key={i}><b>{c.title}</b>: {c.addresses}. Impact {c.impact.toLowerCase()}, effort {c.effort.toLowerCase()}.</li>)}</ul>}
      {r.kanbanCards.length > 0 && <ul className="reply__list">{r.kanbanCards.map((c, i) => <li key={i}>{c.card}{c.owner ? ` (${c.owner})` : ""}</li>)}</ul>}
      {r.nextSteps.length > 0 && <><p className="small"><b>Next steps</b></p><ol className="reply__list">{r.nextSteps.map((st, i) => <li key={i}>{st}</li>)}</ol></>}
      {pending && <p className="reply__hint">These suggestions are not in your project yet. Press a button to add them.</p>}
      {confirming && (
        <div className="reply__confirm" role="alertdialog" aria-label="Confirm the change">
          <span>{overwrites(project, confirming)}</span>
          <div className="row-actions">
            <Button small variant="primary" onClick={() => apply(confirming)}>Yes, replace it</Button>
            <Button small variant="ghost" onClick={() => setConfirming(null)}>Keep mine</Button>
          </div>
        </div>
      )}
      {buttons.length > 0 && (
        <div className="row-actions">
          {buttons.map(({ key, text, done }) => (
            <Button key={String(key)} small variant={done ? "ghost" : "secondary"} disabled={done || confirming !== null} onClick={() => onPress(key)}>
              {done ? `Applied: ${text!.replace(/^(Apply to|Replace|Add)\s*/i, "")}` : text}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

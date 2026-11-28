/** Fishbone diagram and 5 Whys. */
import { useState } from "react";
import { Button, RemoveButton, TextArea, TextField } from "../components/ui";
import { StatsError } from "../stats/errors";
import { newId } from "../project/reducer";
import type { FormDef } from "./types";

export type CauseStatus = "open" | "ruled-out" | "confirmed";

export interface Cause {
  id: string;
  text: string;
  /** The test run and its result, e.g. "2 proportions: p = 0.359". */
  evidence: string;
  status: CauseStatus;
  /** Sub-causes, separated by commas. */
  subs?: string;
}

export const FISHBONE_CATEGORIES = ["Method", "Measurement", "Environment", "Material", "People", "Machine"] as const;
export type FishboneCategory = (typeof FISHBONE_CATEGORIES)[number];
/** Causes by category, plus the problem (the fish's head) shown on the visual. */
export type Fishbone = Record<FishboneCategory, Cause[]> & { problem?: string };

const STATUS_LABEL: Record<CauseStatus, string> = { open: "Not tested yet", "ruled-out": "Ruled out", confirmed: "Confirmed cause" };

function CategoryCard({ name, causes, onChange }: { name: string; causes: Cause[]; onChange: (c: Cause[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    if (!draft.trim()) return;
    onChange([...causes, { id: newId(), text: draft.trim(), evidence: "", status: "open" }]);
    setDraft("");
  };
  const update = (id: string, patch: Partial<Cause>) => onChange(causes.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <section className="cause-card" aria-label={`${name} causes`}>
      <h3 className="cause-card__title">{name}</h3>
      {causes.map((c) => (
        <div key={c.id} className={`cause cause--${c.status}`}>
          <div className="cause__row">
            <input className="input input--bare" aria-label={`${name} cause`} value={c.text} onChange={(e) => update(c.id, { text: e.target.value })} />
            <RemoveButton label={`Remove "${c.text}"`} onClick={() => onChange(causes.filter((x) => x.id !== c.id))} />
          </div>
          <input className="input input--small" aria-label="Sub-causes" placeholder="Sub-causes, separated by commas" value={c.subs ?? ""} onChange={(e) => update(c.id, { subs: e.target.value })} />
          <input className="input input--small" aria-label="Test and result" placeholder="Test and result, e.g. 2 proportions: p = 0.359" value={c.evidence} onChange={(e) => update(c.id, { evidence: e.target.value })} />
          <select className="input input--small" aria-label="Status" value={c.status} onChange={(e) => update(c.id, { status: e.target.value as CauseStatus })}>
            {(Object.keys(STATUS_LABEL) as CauseStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      ))}
      <div className="cause-card__add">
        <input className="input input--small" aria-label={`New ${name.toLowerCase()} cause`} placeholder="Add a cause" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Button small onClick={add} disabled={!draft.trim()}>Add</Button>
      </div>
    </section>
  );
}

export const fishboneForm: FormDef<Fishbone> = {
  id: "fishbone",
  initial: () => Object.fromEntries(FISHBONE_CATEGORIES.map((c) => [c, []])) as unknown as Fishbone,
  Component: ({ value, onChange }) => (
    <div className="form-stack">
      <TextField label="Problem (the head of the fish)" placeholder="e.g. 6.4% of units fail final inspection" value={value.problem ?? ""} onChange={(e) => onChange({ ...value, problem: e.target.value })} />
      <div className="cause-grid">
        {FISHBONE_CATEGORIES.map((cat) => (
          <CategoryCard key={cat} name={cat} causes={value[cat] ?? []} onChange={(causes) => onChange({ ...value, [cat]: causes })} />
        ))}
      </div>
      <p className="muted small">Visual tools › Fishbone diagram draws these causes as a fishbone.</p>
    </div>
  ),
  summarize: (v) => {
    const all = FISHBONE_CATEGORIES.flatMap((cat) => (v[cat] ?? []).map((c) => ({ cat, ...c })));
    if (all.length === 0) throw new StatsError("Add at least one suspected cause before saving.");
    const confirmed = all.filter((c) => c.status === "confirmed");
    const open = all.filter((c) => c.status === "open");
    return {
      headline: `${all.length} causes: ${confirmed.length} confirmed, ${all.filter((c) => c.status === "ruled-out").length} ruled out, ${open.length} untested`,
      tables: [{ columns: ["Category", "Suspected cause", "Sub-causes", "Test and result", "Status"], rows: all.map((c) => [c.cat, c.text, c.subs || "—", c.evidence || "—", STATUS_LABEL[c.status]]) }],
      reading: confirmed.length ? `Confirmed: ${confirmed.map((c) => c.text).join("; ")}.` : open.length ? `Next: test ${open[0].text.toLowerCase()}.` : "Every listed cause has been ruled out. Look for causes not yet on the diagram.",
      columnsUsed: [],
    };
  },
};

export interface FiveWhys {
  symptom: string;
  whys: string[];
  rootCause: string;
}

export const fiveWhysForm: FormDef<FiveWhys> = {
  id: "fivewhys",
  initial: () => ({ symptom: "", whys: ["", "", "", "", ""], rootCause: "" }),
  Component: ({ value, onChange }) => (
    <div className="form-stack">
      <TextField label="Symptom" placeholder="What happened, where and when" value={value.symptom} onChange={(e) => onChange({ ...value, symptom: e.target.value })} />
      <ol className="whys">
        {value.whys.map((w, i) => (
          <li key={i}>
            <TextField label={`Why ${i + 1}`} placeholder={i === 0 ? "Why did the symptom happen?" : `Why did answer ${i} happen?`} value={w}
              onChange={(e) => onChange({ ...value, whys: value.whys.map((x, j) => (j === i ? e.target.value : x)) })} />
          </li>
        ))}
      </ol>
      <TextArea label="Root cause" rows={2} placeholder="The cause that, if removed, stops the symptom coming back" value={value.rootCause} onChange={(e) => onChange({ ...value, rootCause: e.target.value })} />
    </div>
  ),
  summarize: (v) => {
    if (!v.symptom.trim()) throw new StatsError("Describe the symptom before saving.");
    const answered = v.whys.filter((w) => w.trim());
    return {
      headline: v.rootCause.trim() ? `Root cause: ${v.rootCause.trim()}` : `${answered.length} whys answered, root cause not yet named`,
      tables: [{ columns: ["Step", "Answer"], rows: [["Symptom", v.symptom], ...v.whys.map((w, i) => [`Why ${i + 1}`, w || "—"]), ["Root cause", v.rootCause || "—"]] }],
      columnsUsed: [],
    };
  },
};

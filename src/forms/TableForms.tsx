/** FMEA, solution matrix and control plan: editable tables. */
import { Button, RemoveButton } from "../components/ui";
import { StatsError } from "../stats/errors";
import { newId } from "../project/reducer";
import { num } from "../lib/format";
import type { FormDef } from "./types";

// ---------- FMEA ----------

export interface FmeaRow {
  id: string;
  mode: string;
  s: number | null;
  o: number | null;
  d: number | null;
  action: string;
}

const rpn = (r: FmeaRow) => (r.s && r.o && r.d ? r.s * r.o * r.d : null);

function Score({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <select className="input input--small" aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">–</option>
      {Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
    </select>
  );
}

export const fmeaForm: FormDef<FmeaRow[]> = {
  id: "fmea",
  initial: () => [{ id: newId(), mode: "", s: null, o: null, d: null, action: "" }],
  Component: ({ value, onChange }) => {
    const update = (id: string, patch: Partial<FmeaRow>) => onChange(value.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const top = Math.max(0, ...value.map((r) => rpn(r) ?? 0));
    return (
      <>
        <div className="table-wrap">
          <table className="table table--form">
            <thead><tr><th scope="col">Failure mode</th><th scope="col">Severity</th><th scope="col">Occurrence</th><th scope="col">Detection</th><th scope="col">RPN</th><th scope="col">Action</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {value.map((r) => {
                const score = rpn(r);
                return (
                  <tr key={r.id} className={score !== null && score === top && top > 0 ? "is-top" : undefined}>
                    <td><input className="input input--small" aria-label="Failure mode" placeholder="What could go wrong" value={r.mode} onChange={(e) => update(r.id, { mode: e.target.value })} /></td>
                    <td><Score label="Severity" value={r.s} onChange={(s) => update(r.id, { s })} /></td>
                    <td><Score label="Occurrence" value={r.o} onChange={(o) => update(r.id, { o })} /></td>
                    <td><Score label="Detection" value={r.d} onChange={(d) => update(r.id, { d })} /></td>
                    <td className="num strong">{score ?? "—"}</td>
                    <td><input className="input input--small" aria-label="Recommended action" placeholder="Recommended action" value={r.action} onChange={(e) => update(r.id, { action: e.target.value })} /></td>
                    <td><RemoveButton label={`Remove ${r.mode || "row"}`} onClick={() => onChange(value.filter((x) => x.id !== r.id))} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row-actions">
          <Button variant="dashed" onClick={() => onChange([...value, { id: newId(), mode: "", s: null, o: null, d: null, action: "" }])}>Add a failure mode</Button>
          <Button variant="ghost" onClick={() => onChange([...value].sort((a, b) => (rpn(b) ?? -1) - (rpn(a) ?? -1)))}>Sort by RPN</Button>
        </div>
        <p className="muted small">Rate each 1 to 10. RPN = Severity × Occurrence × Detection; work on the highest first.</p>
      </>
    );
  },
  summarize: (rows) => {
    const rated = rows.filter((r) => r.mode.trim() && rpn(r) !== null).sort((a, b) => rpn(b)! - rpn(a)!);
    if (rated.length === 0) throw new StatsError("Rate at least one failure mode on all three scales before saving.");
    return {
      headline: `Top risk: ${rated[0].mode} (RPN ${rpn(rated[0])})`,
      tables: [{ columns: ["Failure mode", "S", "O", "D", "RPN", "Action"], rows: rated.map((r) => [r.mode, String(r.s), String(r.o), String(r.d), String(rpn(r)), r.action || "—"]) }],
      notes: rows.length > rated.length ? [`${rows.length - rated.length} failure mode${rows.length - rated.length === 1 ? " is" : "s are"} not fully rated and left out.`] : undefined,
      columnsUsed: [],
    };
  },
};

// ---------- Solution matrix ----------

export interface SolutionMatrix {
  criteria: { id: string; name: string; weight: number }[];
  options: { id: string; name: string; scores: Record<string, number | null> }[];
}

const weighted = (m: SolutionMatrix, o: SolutionMatrix["options"][number]) =>
  m.criteria.reduce((s, c) => s + c.weight * (o.scores[c.id] ?? 0), 0);

export const solutionForm: FormDef<SolutionMatrix> = {
  id: "solution",
  initial: () => {
    const c = [{ id: newId(), name: "Impact on CTQ", weight: 5 }, { id: newId(), name: "Cost", weight: 3 }, { id: newId(), name: "Time to implement", weight: 2 }];
    return { criteria: c, options: [{ id: newId(), name: "", scores: {} }, { id: newId(), name: "", scores: {} }] };
  },
  Component: ({ value, onChange }) => {
    const best = Math.max(0, ...value.options.map((o) => weighted(value, o)));
    return (
      <>
        <div className="table-wrap">
          <table className="table table--form">
            <thead>
              <tr>
                <th scope="col">Option</th>
                {value.criteria.map((c) => (
                  <th scope="col" key={c.id}>
                    <input className="input input--small" aria-label="Criterion name" value={c.name} onChange={(e) => onChange({ ...value, criteria: value.criteria.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)) })} />
                    <label className="weight">Weight
                      <input className="input input--small input--num" type="number" min={1} max={10} value={c.weight} onChange={(e) => onChange({ ...value, criteria: value.criteria.map((x) => (x.id === c.id ? { ...x, weight: Math.max(0, Number(e.target.value) || 0) } : x)) })} />
                    </label>
                  </th>
                ))}
                <th scope="col">Weighted total</th>
                <th scope="col"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {value.options.map((o) => {
                const total = weighted(value, o);
                return (
                  <tr key={o.id} className={total === best && best > 0 ? "is-top" : undefined}>
                    <td><input className="input input--small" aria-label="Option name" placeholder="Candidate solution" value={o.name} onChange={(e) => onChange({ ...value, options: value.options.map((x) => (x.id === o.id ? { ...x, name: e.target.value } : x)) })} /></td>
                    {value.criteria.map((c) => (
                      <td key={c.id}>
                        <select className="input input--small" aria-label={`${c.name} score`} value={o.scores[c.id] ?? ""} onChange={(e) => onChange({ ...value, options: value.options.map((x) => (x.id === o.id ? { ...x, scores: { ...x.scores, [c.id]: e.target.value ? Number(e.target.value) : null } } : x)) })}>
                          <option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </td>
                    ))}
                    <td className="num strong">{num(total)}</td>
                    <td><RemoveButton label={`Remove ${o.name || "option"}`} onClick={() => onChange({ ...value, options: value.options.filter((x) => x.id !== o.id) })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="row-actions">
          <Button variant="dashed" onClick={() => onChange({ ...value, options: [...value.options, { id: newId(), name: "", scores: {} }] })}>Add an option</Button>
          <Button variant="dashed" onClick={() => onChange({ ...value, criteria: [...value.criteria, { id: newId(), name: "New criterion", weight: 1 }] })}>Add a criterion</Button>
        </div>
        <p className="muted small">Score each option 1 (poor) to 5 (strong). For cost and time, a high score means cheap or fast.</p>
      </>
    );
  },
  summarize: (m) => {
    const named = m.options.filter((o) => o.name.trim());
    if (named.length < 2) throw new StatsError("Name at least two options before saving.");
    const ranked = [...named].sort((a, b) => weighted(m, b) - weighted(m, a));
    return {
      headline: `Highest score: ${ranked[0].name} (${num(weighted(m, ranked[0]))})`,
      tables: [{ columns: ["Option", ...m.criteria.map((c) => `${c.name} (×${c.weight})`), "Total"], rows: ranked.map((o) => [o.name, ...m.criteria.map((c) => String(o.scores[c.id] ?? "—")), num(weighted(m, o))]) }],
      columnsUsed: [],
    };
  },
};

// ---------- Control plan ----------

export interface ControlPlanRow {
  id: string;
  what: string;
  how: string;
  frequency: string;
  chart: string;
  owner: string;
  reaction: string;
}

const PLAN_COLUMNS: { key: Exclude<keyof ControlPlanRow, "id">; label: string; placeholder: string }[] = [
  { key: "what", label: "What is checked", placeholder: "[INPUT TO CONTROL]" },
  { key: "how", label: "How it is measured", placeholder: "[METHOD]" },
  { key: "frequency", label: "How often", placeholder: "[FREQUENCY]" },
  { key: "chart", label: "Chart", placeholder: "[CHART]" },
  { key: "owner", label: "Owner", placeholder: "[NAME]" },
  { key: "reaction", label: "On a signal", placeholder: "[WHAT TO DO]" },
];

const blankPlanRow = (): ControlPlanRow => ({ id: newId(), what: "", how: "", frequency: "", chart: "", owner: "", reaction: "" });

export const controlPlanForm: FormDef<ControlPlanRow[]> = {
  id: "controlplan",
  initial: () => [blankPlanRow()],
  Component: ({ value, onChange }) => (
    <>
      <div className="table-wrap">
        <table className="table table--form">
          <thead><tr>{PLAN_COLUMNS.map((c) => <th scope="col" key={c.key}>{c.label}</th>)}<th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>
            {value.map((r) => (
              <tr key={r.id}>
                {PLAN_COLUMNS.map((c) => (
                  <td key={c.key}><input className="input input--small" aria-label={c.label} placeholder={c.placeholder} value={r[c.key]} onChange={(e) => onChange(value.map((x) => (x.id === r.id ? { ...x, [c.key]: e.target.value } : x)))} /></td>
                ))}
                <td><RemoveButton label="Remove row" onClick={() => onChange(value.filter((x) => x.id !== r.id))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-actions"><Button variant="dashed" onClick={() => onChange([...value, blankPlanRow()])}>Add a row</Button></div>
    </>
  ),
  summarize: (rows) => {
    const filled = rows.filter((r) => r.what.trim());
    if (filled.length === 0) throw new StatsError("Fill in at least one row before saving the control plan.");
    const noOwner = filled.filter((r) => !r.owner.trim()).length;
    return {
      headline: noOwner ? `${filled.length} controls, ${noOwner} without an owner` : `${filled.length} controls, each with an owner`,
      tables: [{ columns: PLAN_COLUMNS.map((c) => c.label), rows: filled.map((r) => PLAN_COLUMNS.map((c) => r[c.key] || "—")) }],
      columnsUsed: [],
    };
  },
};

/** Full factorial design, control chart rules, split at change date and the final report. */
import { useMemo } from "react";
import { Button, Callout, RemoveButton, SelectField, TextField } from "../components/ui";
import { ReportView } from "../components/ReportView";
import { analyzeFactorial, DesignRun, fullFactorial } from "../stats/doe";
import { StatsError } from "../stats/errors";
import { DEFAULT_RULES, RULE_TEXT } from "../stats/spc";
import { columnKind, numericCells, putColumn } from "../data/dataset";
import { fixed, num, pValue } from "../lib/format";
import { buildReportHtml, downloadFile, safeFileName } from "../lib/exportReport";
import { changedColumns } from "../project/staleness";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER, type Report } from "../tools/types";
import type { FormDef } from "./types";

// ---------- Full factorial ----------

export interface DoeState {
  factors: { name: string; low: string; high: string }[];
  replicates: number;
  randomize: boolean;
  seed: number;
  runs: DesignRun[] | null;
  responses: string[];
}

const LETTERS = "ABCDEF";

function analyzeDoe(v: DoeState): Report {
  if (!v.runs) throw new StatsError("Create the run sheet first.");
  if (v.runs[0].coded.length !== v.factors.length) throw new StatsError("The factors changed after the run sheet was made. Create the run sheet again.");
  const responses = v.responses.map((r) => (r.trim() === "" ? NaN : Number(r)));
  const missing = responses.filter((r) => !Number.isFinite(r)).length;
  if (missing) throw new StatsError(`${missing} run${missing === 1 ? " has" : "s have"} no response yet. Enter every response, then analyze.`);
  const letters = v.factors.map((_, i) => LETTERS[i]);
  const a = analyzeFactorial(v.runs, responses, letters);
  const label = (term: string) => (term.length === 1 ? `${term}: ${v.factors[LETTERS.indexOf(term)].name}` : term.split("").join(" × "));
  const significant = a.effects.filter((e) => (e.p ?? 1) < 0.05);
  return {
    subtitle: `2^${v.factors.length} full factorial, ${v.replicates} replicate${v.replicates === 1 ? "" : "s"}, ${v.runs.length} runs`,
    headline: significant.length ? `Significant: ${significant.map((e) => label(e.term)).join(", ")}` : `Largest effect: ${label(a.effects[0].term)} (${num(a.effects[0].effect, 3)})`,
    charts: [{ kind: "bars", title: "Effects, largest first", bars: a.effects.map((e) => ({ label: label(e.term), value: e.effect, highlight: (e.p ?? 1) < 0.05 })) }],
    reading: significant.length
      ? `${significant.map((e) => `${label(e.term)} (${e.effect > 0 ? "raises" : "lowers"} the response by ${num(Math.abs(e.effect), 3)} going from low to high)`).join("; ")}.`
      : "No effect is significant at 0.05. Add replicates to sharpen the estimates.",
    tables: [{ caption: "Effects and coefficients", columns: ["Term", "Effect", "Coefficient", "p-value"], rows: a.effects.map((e) => [label(e.term), num(e.effect, 4), num(e.coefficient, 4), e.p === undefined ? "—" : pValue(e.p)]) }],
    notes: [a.method === "lenth"
      ? "One replicate leaves no error term, so p-values use Lenth's pseudo standard error. Treat them as a screening guide."
      : `p-values from the full model with all interactions (R² ${fixed((a.rSquared ?? 0) * 100, 1)}%).`],
    columnsUsed: [],
  };
}

export const doeForm: FormDef<DoeState> = {
  id: "doe",
  initial: () => ({
    factors: [{ name: "Factor A", low: "Low", high: "High" }, { name: "Factor B", low: "Low", high: "High" }],
    replicates: 1, randomize: true, seed: 1, runs: null, responses: [],
  }),
  Component: ({ value: v, onChange }) => {
    const stale = v.runs !== null && v.runs[0].coded.length !== v.factors.length;
    const ordered = v.runs ? v.runs.map((r, i) => ({ r, i })).sort((a, b) => a.r.runOrder - b.r.runOrder) : [];
    const result = useMemo(() => {
      if (!v.runs || stale || v.responses.some((r) => r.trim() === "") || v.responses.length !== v.runs.length) return null;
      try {
        return analyzeDoe(v);
      } catch (e) {
        return e instanceof StatsError ? e.message : "The analysis could not run.";
      }
    }, [v, stale]);
    const create = () => {
      try {
        const runs = fullFactorial(v.factors.length, v.replicates, v.randomize, v.seed);
        onChange({ ...v, runs, responses: runs.map(() => "") });
      } catch (e) {
        alert(e instanceof Error ? e.message : String(e));
      }
    };
    return (
      <div className="form-stack">
        <div className="table-wrap">
          <table className="table table--form">
            <thead><tr><th scope="col">Factor</th><th scope="col">Name</th><th scope="col">Low level</th><th scope="col">High level</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {v.factors.map((f, i) => (
                <tr key={i}>
                  <th scope="row">{LETTERS[i]}</th>
                  {(["name", "low", "high"] as const).map((k) => (
                    <td key={k}><input className="input input--small" aria-label={`Factor ${LETTERS[i]} ${k}`} value={f[k]} onChange={(e) => onChange({ ...v, factors: v.factors.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} /></td>
                  ))}
                  <td>{v.factors.length > 2 && <RemoveButton label={`Remove factor ${LETTERS[i]}`} onClick={() => onChange({ ...v, factors: v.factors.filter((_, j) => j !== i) })} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row-actions">
          <Button variant="dashed" disabled={v.factors.length >= 6} onClick={() => onChange({ ...v, factors: [...v.factors, { name: `Factor ${LETTERS[v.factors.length]}`, low: "Low", high: "High" }] })}>Add a factor</Button>
        </div>
        <div className="form-grid form-grid--3">
          <SelectField label="Replicates" value={v.replicates} onChange={(e) => onChange({ ...v, replicates: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </SelectField>
          <label className="check check--field"><input type="checkbox" checked={v.randomize} onChange={(e) => onChange({ ...v, randomize: e.target.checked })} /><span>Randomize run order</span></label>
          <div className="field field--end"><Button variant="primary" onClick={create}>{v.runs ? "Create the run sheet again" : "Create run sheet"}</Button></div>
        </div>
        {stale && <Callout tone="warn">The factors changed after the run sheet was made. Create the run sheet again before entering results.</Callout>}
        {v.runs && !stale && (
          <>
            <p className="muted small">{v.runs.length} runs. Run them in the order shown and type each result into the last column.</p>
            <div className="table-wrap table-wrap--tall">
              <table className="table table--form">
                <thead><tr><th scope="col">Run order</th><th scope="col">Std order</th>{v.factors.map((f, i) => <th scope="col" key={i}>{LETTERS[i]}: {f.name}</th>)}<th scope="col">Response</th></tr></thead>
                <tbody>
                  {ordered.map(({ r, i }) => (
                    <tr key={i}>
                      <td>{r.runOrder}</td><td>{r.stdOrder}</td>
                      {r.coded.map((c, j) => <td key={j}>{c > 0 ? v.factors[j].high : v.factors[j].low}</td>)}
                      <td><input className="input input--small input--num" inputMode="decimal" aria-label={`Response for run ${r.runOrder}`} placeholder="enter after run" value={v.responses[i] ?? ""} onChange={(e) => onChange({ ...v, responses: v.responses.map((x, k) => (k === i ? e.target.value : x)) })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result === null && <p className="muted small">Effects appear here once every run has a response.</p>}
            {typeof result === "string" && <Callout tone="error">{result}</Callout>}
            {result && typeof result === "object" && <ReportView report={result} />}
          </>
        )}
      </div>
    );
  },
  summarize: (v) => analyzeDoe(v),
};

// ---------- Control chart rules ----------

export const rulesForm: FormDef<null> = {
  id: "rules",
  savable: false,
  initial: () => null,
  Component: ({ project, dispatch }) => (
    <div className="form-stack">
      <div className="rules">
        {RULE_TEXT.map((text, i) => (
          <label key={i} className="check">
            <input type="checkbox" checked={project.rules[i]} onChange={() => dispatch({ type: "setRules", rules: project.rules.map((r, j) => (j === i ? !r : r)) })} />
            <span><b>{i + 1}.</b> {text}</span>
          </label>
        ))}
      </div>
      <p className="muted small">Applies to every control chart in this project. Rules 1 to 4 and shift detection are on by default.</p>
      <div><Button variant="ghost" onClick={() => dispatch({ type: "setRules", rules: [...DEFAULT_RULES] })}>Restore the defaults</Button></div>
    </div>
  ),
  summarize: () => ({ headline: "", columnsUsed: [] }),
};

// ---------- Split at change date ----------

export interface SplitState {
  column: string;
  firstAfter: string;
  stageName: string;
}

export const splitForm: FormDef<SplitState> = {
  id: "split",
  savable: false,
  initial: (p) => ({ column: p.dataset?.columns.find((c) => /month|date|time|period|week|day/i.test(c.name))?.name ?? "", firstAfter: "", stageName: "Stage" }),
  Component: ({ value: v, onChange, project, dispatch }) => {
    const ds = project.dataset;
    if (!ds) return <Callout tone="warn">This tool needs worksheet data. Open a CSV file or load the sample data first.</Callout>;
    const numericCols = ds.columns.filter((c) => columnKind(c) === "numeric");
    const cut = Number(v.firstAfter);
    const ready = v.column !== "" && v.firstAfter.trim() !== "" && Number.isFinite(cut);
    const cells = ready && numericCols.some((c) => c.name === v.column) ? numericCells(ds, v.column) : [];
    const before = cells.filter((x) => x !== null && x < cut).length;
    const after = cells.filter((x) => x !== null && x >= cut).length;
    const name = v.stageName.trim() || "Stage";
    const exists = ds.columns.some((c) => c.name === name);
    const apply = () => {
      const values = cells.map((x) => (x === null ? null : x < cut ? "Before" : "After"));
      dispatch({ type: "setDataset", dataset: putColumn(ds, name, values, true) });
    };
    return (
      <div className="form-stack">
        <div className="form-grid form-grid--3">
          <SelectField label="Column that orders the data" value={v.column} onChange={(e) => onChange({ ...v, column: e.target.value })}>
            <option value="">Choose a column</option>
            {numericCols.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </SelectField>
          <TextField label="First value after the change" inputMode="decimal" value={v.firstAfter} placeholder="e.g. 37" onChange={(e) => onChange({ ...v, firstAfter: e.target.value })} />
          <TextField label="New column name" value={v.stageName} onChange={(e) => onChange({ ...v, stageName: e.target.value })} />
        </div>
        {ready && (
          <div className="split-preview">
            <div className="split-card"><b>Before</b><span>{v.column} below {num(cut)}</span><span>{before} rows</span></div>
            <div className={`split-card${after === 0 ? " split-card--empty" : ""}`}>
              <b>After</b><span>{v.column} {num(cut)} or above</span>
              <span>{after === 0 ? "No rows yet. Add the pilot data to the worksheet, then split again." : `${after} rows`}</span>
            </div>
          </div>
        )}
        <div className="row-actions">
          <Button variant="primary" disabled={!ready} onClick={apply}>{exists ? `Update the ${name} column` : `Add the ${name} column`}</Button>
        </div>
        <p className="muted small">Use the new column as the Stage in control charts, or as the group column in the before/after tests.</p>
      </div>
    );
  },
  summarize: () => ({ headline: "", columnsUsed: [] }),
};

// ---------- Final project report ----------

export const reportForm: FormDef<null> = {
  id: "report",
  savable: false,
  initial: () => null,
  Component: ({ project }) => {
    const rows = PHASE_ORDER.map((k) => {
      const items = project.evidence.filter((e) => e.phase === k);
      const done = PHASES[k].gates.filter((_, i) => project.gates[`${k}:${i}`]).length;
      const stale = items.filter((e) => changedColumns(project.dataset, e.versions).length > 0).length;
      return { k, items, done, total: PHASES[k].gates.length, stale };
    });
    const totalItems = rows.reduce((s, r) => s + r.items.length, 0);
    return (
      <div className="form-stack">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th scope="col">Phase</th><th scope="col">Saved results</th><th scope="col">Tollgate</th><th scope="col">Needs rerun</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k}>
                  <th scope="row">{PHASES[r.k].name}</th>
                  <td>{r.items.length ? r.items.map((e) => e.tool).join(", ") : "—"}</td>
                  <td>{r.done} of {r.total}</td>
                  <td className={r.stale ? "warn-text" : undefined}>{r.stale || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalItems === 0 && <Callout tone="warn">Nothing has been saved yet. Run tools in each phase and choose Save to add them to the report.</Callout>}
        <div className="row-actions">
          <Button variant="primary" onClick={() => downloadFile(`${safeFileName(project.name)}-report.html`, buildReportHtml(project, PHASE_ORDER), "text/html")}>Download project report</Button>
        </div>
        <p className="muted small">The report is a single HTML file with every chart included. Open it in a browser to read or print it to PDF.</p>
      </div>
    );
  },
  summarize: () => ({ headline: "", columnsUsed: [] }),
};

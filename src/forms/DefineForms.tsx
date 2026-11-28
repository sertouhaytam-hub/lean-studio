/** Project charter and SIPOC. */
import { TextArea, TextField } from "../components/ui";
import { StatsError } from "../stats/errors";
import type { FormDef } from "./types";

export interface Charter {
  ctq: string;
  problem: string;
  businessCase: string;
  goal: string;
  inScope: string;
  outOfScope: string;
  sponsor: string;
  lead: string;
}

const CHARTER_FIELDS: { key: keyof Charter; label: string; placeholder: string; long?: boolean }[] = [
  { key: "ctq", label: "CTQ metric", placeholder: "e.g. Proportion defective = Defects ÷ Sample_Size" },
  { key: "problem", label: "Problem statement", placeholder: "What is wrong, where, since when, and how big is it?", long: true },
  { key: "businessCase", label: "Business case", placeholder: "[COST PER DEFECT] × defects per year" },
  { key: "goal", label: "Goal", placeholder: "[YOUR TARGET] by [DATE]" },
  { key: "inScope", label: "In scope", placeholder: "Lines, products, regions included" },
  { key: "outOfScope", label: "Out of scope", placeholder: "[OUT OF SCOPE]" },
  { key: "sponsor", label: "Sponsor", placeholder: "[NAME]" },
  { key: "lead", label: "Project lead", placeholder: "[NAME]" },
];

export const charterForm: FormDef<Charter> = {
  id: "charter",
  initial: () => ({ ctq: "", problem: "", businessCase: "", goal: "", inScope: "", outOfScope: "", sponsor: "", lead: "" }),
  Component: ({ value, onChange, project, dispatch }) => (
    <div className="form-grid">
      <TextField label="Project name" value={project.name} onChange={(e) => dispatch({ type: "renameProject", name: e.target.value })} />
      {CHARTER_FIELDS.map((f) =>
        f.long ? (
          <TextArea key={f.key} wide label={f.label} placeholder={f.placeholder} rows={2} value={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} />
        ) : (
          <TextField key={f.key} label={f.label} placeholder={f.placeholder} value={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} />
        ),
      )}
    </div>
  ),
  summarize: (v, project) => {
    const filled = CHARTER_FIELDS.filter((f) => v[f.key].trim());
    if (!v.problem.trim() || !v.ctq.trim()) throw new StatsError("Fill in at least the problem statement and the CTQ metric before saving the charter.");
    const missing = CHARTER_FIELDS.filter((f) => !v[f.key].trim()).map((f) => f.label);
    return {
      headline: missing.length ? `Problem and CTQ agreed; still open: ${missing.join(", ").toLowerCase()}` : "Problem, CTQ, goal, scope and team agreed",
      tables: [{ columns: ["Field", "Entry"], rows: [["Project name", project.name], ...filled.map((f) => [f.label, v[f.key]])] }],
      columnsUsed: [],
    };
  },
};

export interface Sipoc {
  suppliers: string;
  inputs: string;
  process: string;
  outputs: string;
  customers: string;
}

const SIPOC_COLUMNS: { key: keyof Sipoc; label: string; hint: string }[] = [
  { key: "suppliers", label: "Suppliers", hint: "Who provides the inputs" },
  { key: "inputs", label: "Inputs", hint: "Materials, information" },
  { key: "process", label: "Process", hint: "4 to 7 high-level steps" },
  { key: "outputs", label: "Outputs", hint: "What the process produces" },
  { key: "customers", label: "Customers", hint: "Who receives the outputs" },
];

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export const sipocForm: FormDef<Sipoc> = {
  id: "sipoc",
  initial: () => ({ suppliers: "", inputs: "", process: "", outputs: "", customers: "" }),
  Component: ({ value, onChange }) => (
    <div className="sipoc">
      <p className="muted">One item per line.</p>
      <div className="sipoc__grid">
        {SIPOC_COLUMNS.map((c) => (
          <div key={c.key} className={`sipoc__col${c.key === "process" ? " sipoc__col--process" : ""}`}>
            <TextArea label={c.label} hint={c.hint} rows={6} value={value[c.key]} onChange={(e) => onChange({ ...value, [c.key]: e.target.value })} />
          </div>
        ))}
      </div>
    </div>
  ),
  summarize: (v) => {
    const steps = lines(v.process);
    if (steps.length === 0) throw new StatsError("Add the process steps before saving the SIPOC.");
    const depth = Math.max(...SIPOC_COLUMNS.map((c) => lines(v[c.key]).length));
    return {
      headline: `${steps.length}-step process, ${lines(v.customers).length} customer group${lines(v.customers).length === 1 ? "" : "s"}`,
      tables: [{
        columns: SIPOC_COLUMNS.map((c) => c.label),
        rows: Array.from({ length: depth }, (_, i) => SIPOC_COLUMNS.map((c) => lines(v[c.key])[i] ?? "")),
      }],
      columnsUsed: [],
    };
  },
};

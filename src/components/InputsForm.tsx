/** Renders a tool's declared inputs as form controls. */
import { columnKind, Dataset } from "../data/dataset";
import type { ColumnAccepts, GroupsValue, InputSpec, RawValues } from "../tools/types";
import { Field } from "./ui";

interface Props {
  specs: InputSpec[];
  values: RawValues;
  dataset: Dataset | null;
  onChange: (values: RawValues) => void;
}

/** Column names suited to an input; text inputs list text columns first but allow coded numbers too. */
function columnOptions(ds: Dataset | null, accepts: ColumnAccepts): string[] {
  if (!ds) return [];
  const kinds = ds.columns.map((c) => ({ name: c.name, kind: columnKind(c) }));
  if (accepts === "numeric") return kinds.filter((k) => k.kind === "numeric").map((k) => k.name);
  if (accepts === "text") return [...kinds.filter((k) => k.kind === "text"), ...kinds.filter((k) => k.kind === "numeric")].map((k) => k.name);
  return kinds.filter((k) => k.kind !== "empty").map((k) => k.name);
}

function ColumnChecklist({ label, options, chosen, onChange, hint }: { label: string; options: string[]; chosen: string[]; onChange: (v: string[]) => void; hint?: string }) {
  return (
    <fieldset className="field field--wide checklist">
      <legend className="field__label">{label}</legend>
      {options.length === 0 ? (
        <span className="muted small">No suitable columns in the worksheet.</span>
      ) : (
        <div className="checklist__items">
          {options.map((o) => (
            <label key={o} className={`chip${chosen.includes(o) ? " chip--on" : ""}`}>
              <input type="checkbox" checked={chosen.includes(o)} onChange={(e) => onChange(e.target.checked ? [...chosen, o] : chosen.filter((c) => c !== o))} />
              {o}
            </label>
          ))}
        </div>
      )}
      {hint && <span className="field__hint">{hint}</span>}
    </fieldset>
  );
}

function ColumnSelect({ label, options, value, optional, onChange, hint }: { label: string; options: string[]; value: string; optional?: boolean; onChange: (v: string) => void; hint?: string }) {
  const missing = value !== "" && !options.includes(value);
  return (
    <Field label={label} hint={missing ? `"${value}" is not in the worksheet any more.` : hint}>
      {(id) => (
        <select id={id} className={`input${missing ? " input--error" : ""}`} value={missing ? "" : value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{optional ? "None" : "Choose a column"}</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
    </Field>
  );
}

function GroupsField({ spec, value, dataset, onChange }: { spec: Extract<InputSpec, { type: "groups" }>; value: GroupsValue | undefined; dataset: Dataset | null; onChange: (v: GroupsValue) => void }) {
  const layout = value?.layout ?? "columns";
  const numeric = columnOptions(dataset, "numeric");
  const groupCols = columnOptions(dataset, "text");
  const exact = spec.maxGroups === spec.minGroups ? spec.minGroups : undefined;
  return (
    <fieldset className="field field--wide groups">
      <legend className="field__label">{spec.label}</legend>
      <div className="segmented" role="radiogroup" aria-label="Data layout">
        <label className={`segmented__opt${layout === "columns" ? " is-on" : ""}`}>
          <input type="radio" name={`${spec.key}-layout`} checked={layout === "columns"} onChange={() => onChange({ layout: "columns", columns: [] })} />
          One column per group
        </label>
        <label className={`segmented__opt${layout === "stacked" ? " is-on" : ""}`}>
          <input type="radio" name={`${spec.key}-layout`} checked={layout === "stacked"} onChange={() => onChange({ layout: "stacked", response: "", group: "" })} />
          Data column plus group column
        </label>
      </div>
      {value?.layout === "stacked" ? (
        <div className="form-grid">
          <ColumnSelect label="Data" options={numeric} value={value.response} onChange={(response) => onChange({ ...value, response })} />
          <ColumnSelect label="Groups" options={groupCols} value={value.group} onChange={(group) => onChange({ ...value, group })} hint={exact ? `Must have exactly ${exact} groups.` : undefined} />
        </div>
      ) : (
        <ColumnChecklist
          label={exact ? `Choose ${exact} columns` : `Choose ${spec.minGroups} or more columns`}
          options={numeric}
          chosen={value?.layout === "columns" ? value.columns : []}
          onChange={(columns) => onChange({ layout: "columns", columns })}
        />
      )}
    </fieldset>
  );
}

export function InputsForm({ specs, values, dataset, onChange }: Props) {
  const set = (key: string, v: RawValues[string]) => onChange({ ...values, [key]: v });
  const visible = specs.filter((s) => !s.showWhen || s.showWhen.values.includes(String(values[s.showWhen.key] ?? "")));
  return (
    <div className="inputs-grid">
      {visible.map((s) => {
        const raw = values[s.key];
        switch (s.type) {
          case "column":
            return <ColumnSelect key={s.key} label={s.label} hint={s.help} optional={s.optional} options={columnOptions(dataset, s.accepts)} value={typeof raw === "string" ? raw : ""} onChange={(v) => set(s.key, v)} />;
          case "columns":
            return <ColumnChecklist key={s.key} label={s.label} hint={s.help} options={columnOptions(dataset, s.accepts)} chosen={Array.isArray(raw) ? raw : []} onChange={(v) => set(s.key, v)} />;
          case "groups":
            return <GroupsField key={s.key} spec={s} value={raw as GroupsValue | undefined} dataset={dataset} onChange={(v) => set(s.key, v)} />;
          case "number":
            return (
              <Field key={s.key} label={s.label} hint={s.help}>
                {(id) => (
                  <input id={id} className="input" inputMode="decimal" autoComplete="off" placeholder={s.placeholder ?? (s.default !== undefined ? String(s.default) : s.optional ? "Optional" : "")}
                    value={typeof raw === "string" ? raw : ""} onChange={(e) => set(s.key, e.target.value)} />
                )}
              </Field>
            );
          case "choice":
            return (
              <Field key={s.key} label={s.label} hint={s.help}>
                {(id) => (
                  <select id={id} className="input" value={typeof raw === "string" ? raw : s.default} onChange={(e) => set(s.key, e.target.value)}>
                    {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                )}
              </Field>
            );
          case "text":
            return (
              <Field key={s.key} label={s.label} hint={s.help}>
                {(id) => <input id={id} className="input" value={typeof raw === "string" ? raw : s.default ?? ""} onChange={(e) => set(s.key, e.target.value)} />}
              </Field>
            );
        }
      })}
    </div>
  );
}

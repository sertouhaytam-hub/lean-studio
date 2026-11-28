/** Editable tables and parameter fields for the visual tools, with CSV import and export. */
import { ChangeEvent, useRef, useState } from "react";
import { parseDelimited } from "../../data/csv";
import { downloadFile, safeFileName } from "../../lib/exportReport";
import { Button, Callout, RemoveButton } from "../../components/ui";
import { rid, rowsOf, setParam, setRows, updateRow } from "../kit";
import type { FieldDef, ParamDef, Row, TableDef, VCell, VisualState } from "../types";

function options(def: { options?: string[] | ((s: VisualState) => string[]) }, st: VisualState): string[] {
  return typeof def.options === "function" ? def.options(st) : def.options ?? [];
}

/** Numbers stay as text while half-typed ("-", "0.") so typing never fights the input. */
function readNumber(text: string): VCell {
  if (text.trim() === "") return null;
  const x = Number(text);
  return Number.isFinite(x) && /\d$/.test(text.trim()) ? x : text;
}

function show(v: VCell | undefined): string {
  return v === null || v === undefined || typeof v === "boolean" ? "" : String(v);
}

function Cell({ field, value, st, onChange, label }: { field: FieldDef; value: VCell | undefined; st: VisualState; onChange: (v: VCell) => void; label: string }) {
  switch (field.type) {
    case "number":
      return <input className="input input--small input--num" inputMode="decimal" aria-label={label} placeholder={field.placeholder} value={show(value)} onChange={(e) => onChange(readNumber(e.target.value))} />;
    case "select": {
      const list = options(field, st);
      const current = show(value);
      return (
        <select className="input input--small" aria-label={label} value={current} onChange={(e) => onChange(e.target.value)}>
          {!list.includes(current) && <option value={current}>{current || "Choose"}</option>}
          {list.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    case "date":
      return <input className="input input--small" type="date" aria-label={label} value={show(value)} onChange={(e) => onChange(e.target.value)} />;
    case "check":
      return <input type="checkbox" className="vcheck" aria-label={label} checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
    default:
      return <input className={`input input--small${field.wide ? " input--wide" : ""}`} aria-label={label} placeholder={field.placeholder} value={show(value)} onChange={(e) => onChange(e.target.value)} />;
  }
}

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]/g, "");

function csvValue(field: FieldDef, raw: string): VCell {
  const t = raw.trim();
  if (field.type === "number") return t === "" ? null : readNumber(t.replace(/,(?=\d{3}\b)/g, ""));
  if (field.type === "check") return /^(1|true|yes|y|x)$/i.test(t);
  return t;
}

function quote(v: VCell | undefined): string {
  const t = show(v === true ? "yes" : v === false ? "" : v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function TableEditor({ def, state, setState, toolName }: { def: TableDef; state: VisualState; setState: (s: VisualState) => void; toolName: string }) {
  const rows = rowsOf(state, def.key);
  const fields = def.fields.filter((f) => !f.showWhen || f.showWhen(state));
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  const add = () => setState(setRows(state, def.key, [...rows, { id: rid(), ...def.blank(state) } as Row]));

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      const text = (await file.text()).replace(/^﻿/, "");
      const first = text.split(/\r?\n/, 1)[0] ?? "";
      const delimiter = [",", ";", "\t"].reduce((best, d) => (first.split(d).length > first.split(best).length ? d : best), ",");
      const table = parseDelimited(text, delimiter);
      if (table.length < 2) throw new Error(`${file.name} has no data rows.`);
      const headers = table[0].map(norm);
      const map = def.fields.map((f) => headers.findIndex((h) => h === norm(f.key) || h === norm(f.label)));
      if (map.every((i) => i < 0)) {
        throw new Error(`None of the columns in ${file.name} match this table. Expected headers like: ${def.fields.map((f) => f.label).join(", ")}.`);
      }
      const imported: Row[] = table.slice(1).map((cells) => {
        const base = def.blank(state);
        def.fields.forEach((f, j) => {
          if (map[j] >= 0) base[f.key] = csvValue(f, cells[map[j]] ?? "");
        });
        return { id: rid(), ...base } as Row;
      });
      if (rows.length > 0 && !confirm(`Replace the ${rows.length} rows in ${def.label} with ${imported.length} rows from ${file.name}?`)) return;
      setState(setRows(state, def.key, imported));
    } catch (err) {
      setError(err instanceof Error ? err.message : `${file.name} could not be read.`);
    }
  };

  const exportCsv = () => {
    const lines = [def.fields.map((f) => quote(f.label)).join(","), ...rows.map((r) => def.fields.map((f) => quote(r[f.key])).join(","))];
    downloadFile(`${safeFileName(toolName)}-${safeFileName(def.label)}.csv`, lines.join("\r\n"), "text/csv");
  };

  return (
    <section className="vtable" aria-label={def.label}>
      <div className="vtable__head">
        <h3 className="vtable__title">{def.label}</h3>
        <span className="muted small">{rows.length} {rows.length === 1 ? "row" : "rows"}</span>
        <span className="spacer" />
        <button type="button" className="link-btn" onClick={() => fileInput.current?.click()}>Import CSV</button>
        <button type="button" className="link-btn" onClick={exportCsv} disabled={rows.length === 0}>Export CSV</button>
        <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={onFile} />
      </div>
      {def.help && <p className="muted small vtable__help">{def.help}</p>}
      {error && <Callout tone="error">{error}</Callout>}
      <div className="vtable__scroll">
        <table className="table table--form vtable__grid">
          <thead>
            <tr>
              {fields.map((f) => <th key={f.key} scope="col">{f.label}</th>)}
              <th scope="col"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                {fields.map((f) => (
                  <td key={f.key}>
                    <Cell field={f} value={r[f.key]} st={state} label={`${f.label}, row ${i + 1}`} onChange={(v) => setState(updateRow(state, def.key, r.id, { [f.key]: v }))} />
                  </td>
                ))}
                <td><RemoveButton label={`Remove row ${i + 1}`} onClick={() => setState(setRows(state, def.key, rows.filter((x) => x.id !== r.id)))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button variant="dashed" small onClick={add}>{def.addLabel}</Button>
    </section>
  );
}

export function ParamsEditor({ defs, state, setState }: { defs: ParamDef[]; state: VisualState; setState: (s: VisualState) => void }) {
  if (defs.length === 0) return null;
  return (
    <div className="vparams">
      {defs.map((p) => {
        const v = state.params[p.key];
        const id = `vp-${p.key}`;
        if (p.type === "check") {
          return (
            <label key={p.key} className="check vparams__check">
              <input type="checkbox" checked={v === true} onChange={(e) => setState(setParam(state, p.key, e.target.checked))} />
              <span>{p.label}</span>
            </label>
          );
        }
        return (
          // Free text (a problem statement, a line name) gets the full width; numbers and choices share a row.
          <div key={p.key} className={`field${p.type === "text" ? " field--wide" : ""}`}>
            <label className="field__label" htmlFor={id}>{p.label}</label>
            {p.type === "select" ? (
              <select id={id} className="input input--small" value={show(v)} onChange={(e) => setState(setParam(state, p.key, e.target.value))}>
                {options(p, state).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input
                id={id}
                className="input input--small"
                type={p.type === "date" ? "date" : "text"}
                inputMode={p.type === "number" ? "decimal" : undefined}
                placeholder={p.placeholder}
                value={show(v)}
                onChange={(e) => setState(setParam(state, p.key, p.type === "number" ? readNumber(e.target.value) : e.target.value))}
              />
            )}
            {p.help && <span className="field__hint">{p.help}</span>}
          </div>
        );
      })}
    </div>
  );
}

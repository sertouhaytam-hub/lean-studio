/** Controls shared by several visuals. */
import { useState } from "react";
import { columnKind, numericCells, textCells } from "../../data/dataset";
import { Button } from "../../components/ui";
import { rid, setRows } from "../kit";
import type { ExtraProps, Row } from "../types";

/**
 * Copies a worksheet column into a visual's table, so charts can use project
 * data. The copy is one-off: later worksheet edits do not change the visual.
 */
export function worksheetImport(opts: { table: string; valueField: string; labelField?: string; categoryField?: string; text?: boolean; prompt: string }) {
  return function WorksheetImport({ state, setState, project }: ExtraProps) {
    const ds = project.dataset;
    const cols = ds ? ds.columns.filter((c) => (opts.text ? columnKind(c) !== "empty" : columnKind(c) === "numeric")).map((c) => c.name) : [];
    const [col, setCol] = useState("");
    const [second, setSecond] = useState("");
    const numericCols = ds ? ds.columns.filter((c) => columnKind(c) === "numeric").map((c) => c.name) : [];
    if (!ds || cols.length === 0) return null;
    const chosen = cols.includes(col) ? col : cols[0];
    const apply = () => {
      if (!ds) return;
      let rows: Row[];
      if (opts.categoryField) {
        // Category column plus an optional count column: totals per category.
        const labels = textCells(ds, chosen);
        const counts = second ? numericCells(ds, second) : null;
        const totals = new Map<string, number>();
        labels.forEach((l, i) => {
          if (l === null) return;
          const c = counts ? counts[i] : 1;
          if (c === null || c === undefined) return;
          totals.set(l, (totals.get(l) ?? 0) + c);
        });
        rows = [...totals.entries()].map(([label, count]) => ({ id: rid(), [opts.categoryField!]: label, [opts.valueField]: count }));
      } else {
        rows = numericCells(ds, chosen)
          .map((v, i) => ({ v, i }))
          .filter((x) => x.v !== null)
          .map(({ v, i }) => ({ id: rid(), [opts.valueField]: v, ...(opts.labelField ? { [opts.labelField]: String(i + 1) } : {}) }));
      }
      setState(setRows(state, opts.table, rows));
    };
    return (
      <div className="vextra">
        <span className="vextra__label">{opts.prompt}</span>
        <div className="vextra__row">
          <select className="input input--small" aria-label="Worksheet column" value={chosen} onChange={(e) => setCol(e.target.value)}>
            {cols.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {opts.categoryField && (
            <select className="input input--small" aria-label="Count column (optional)" value={second} onChange={(e) => setSecond(e.target.value)}>
              <option value="">Count rows</option>
              {numericCols.map((c) => <option key={c} value={c}>Sum of {c}</option>)}
            </select>
          )}
          <Button small onClick={apply}>Copy into the table</Button>
        </div>
      </div>
    );
  };
}

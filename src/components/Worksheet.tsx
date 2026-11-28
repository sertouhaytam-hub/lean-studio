import { useState } from "react";
import { Cell, columnCode, columnKind, Dataset, parseCell, removeColumn, rowCount, setCell, uniqueName } from "../data/dataset";
import { IconTable } from "./icons";
import { RemoveButton } from "./ui";

const MAX_ROWS_SHOWN = 300;

interface Props {
  dataset: Dataset;
  onChange: (ds: Dataset) => void;
}

function show(v: Cell): string {
  if (v === null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(10)));
  return v;
}

/** Spreadsheet-style worksheet: click a cell to edit; Enter moves down, Tab moves right, Escape cancels. */
export function Worksheet({ dataset, onChange }: Props) {
  const [open, setOpen] = useState(true);
  const [editing, setEditing] = useState<{ row: number; col: number; text: string } | null>(null);
  const [renaming, setRenaming] = useState<{ col: number; text: string } | null>(null);
  const rows = rowCount(dataset);
  const shown = Math.min(rows, MAX_ROWS_SHOWN);

  const commit = (move?: "down" | "right") => {
    if (!editing) return;
    const next = setCell(dataset, editing.col, editing.row, parseCell(editing.text));
    if (next !== dataset) onChange(next);
    if (move === "down" && editing.row + 1 < shown) {
      setEditing({ row: editing.row + 1, col: editing.col, text: show(next.columns[editing.col].values[editing.row + 1] ?? null) });
    } else if (move === "right" && editing.col + 1 < dataset.columns.length) {
      setEditing({ row: editing.row, col: editing.col + 1, text: show(next.columns[editing.col + 1].values[editing.row] ?? null) });
    } else setEditing(null);
  };

  const commitRename = () => {
    if (!renaming) return;
    const old = dataset.columns[renaming.col].name;
    const wanted = renaming.text.trim();
    if (wanted && wanted !== old) {
      const name = uniqueName({ ...dataset, columns: dataset.columns.filter((_, i) => i !== renaming.col) }, wanted);
      onChange({ ...dataset, columns: dataset.columns.map((c, i) => (i === renaming.col ? { ...c, name, version: c.version + 1 } : c)) });
    }
    setRenaming(null);
  };

  return (
    <section aria-label="Worksheet" className="panel worksheet">
      <div className="worksheet__head">
        <IconTable />
        <span className="worksheet__title">Worksheet <span className="worksheet__name">{dataset.name}</span></span>
        <span className="spacer" />
        <span className="worksheet__meta">{rows.toLocaleString()} rows · {dataset.columns.length} columns</span>
        <button type="button" className="btn btn--secondary btn--small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Hide data" : "Show data"}</button>
      </div>
      {open && (
        <>
          <div className="worksheet__scroll">
            <table className="sheet">
              <thead>
                <tr>
                  <th scope="col" className="sheet__corner"><span className="sr-only">Row</span></th>
                  {dataset.columns.map((c, j) => (
                    <th scope="col" key={j} className={columnKind(c) === "numeric" ? "num" : undefined}>
                      {renaming?.col === j ? (
                        <span className="sheet__rename">
                          <input
                            className="input input--small"
                            aria-label={`Rename ${c.name}`}
                            autoFocus
                            value={renaming.text}
                            onChange={(e) => setRenaming({ col: j, text: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename();
                              if (e.key === "Escape") setRenaming(null);
                            }}
                            onBlur={commitRename}
                          />
                          <RemoveButton
                            label={`Delete column ${c.name}`}
                            onClick={() => {
                              if (confirm(`Delete the column "${c.name}"? Saved results that use it will be marked Needs rerun.`)) {
                                onChange(removeColumn(dataset, c.name));
                                setRenaming(null);
                              }
                            }}
                          />
                        </span>
                      ) : (
                        <button type="button" className="sheet__colname" title="Rename or delete this column" onClick={() => setRenaming({ col: j, text: c.name })}>
                          <span className="sheet__code">{columnCode(dataset, j)}</span> <b>{c.name}</b>
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: shown }, (_, i) => (
                  <tr key={i}>
                    <th scope="row" className="sheet__rownum">{i + 1}</th>
                    {dataset.columns.map((c, j) => {
                      const v = c.values[i] ?? null;
                      const isEditing = editing?.row === i && editing.col === j;
                      return (
                        <td key={j} className={typeof v === "number" ? "num" : undefined}>
                          {isEditing ? (
                            <input
                              className="sheet__input"
                              aria-label={`${c.name}, row ${i + 1}`}
                              autoFocus
                              value={editing.text}
                              onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commit("down");
                                else if (e.key === "Tab") {
                                  e.preventDefault();
                                  commit("right");
                                } else if (e.key === "Escape") setEditing(null);
                              }}
                              onBlur={() => commit()}
                            />
                          ) : (
                            <button type="button" className="sheet__cell" aria-label={`${c.name}, row ${i + 1}: ${show(v) || "empty"}`} onClick={() => setEditing({ row: i, col: j, text: show(v) })}>
                              {show(v)}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows > MAX_ROWS_SHOWN && <p className="muted small worksheet__foot">Showing the first {MAX_ROWS_SHOWN} of {rows.toLocaleString()} rows. Every analysis uses all rows.</p>}
        </>
      )}
    </section>
  );
}

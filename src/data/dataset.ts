/**
 * The worksheet model. Datasets are immutable: every edit returns a new
 * dataset and bumps the edited column's version, which is how saved results
 * know they need a rerun.
 */
import { StatsError } from "../stats/errors";

export type Cell = number | string | null;

export interface Column {
  name: string;
  values: Cell[];
  version: number;
}

export interface Dataset {
  name: string;
  columns: Column[];
}

export type ColumnKind = "numeric" | "text" | "empty";

export function columnKind(col: Column): ColumnKind {
  let sawValue = false;
  for (const v of col.values) {
    if (v === null) continue;
    sawValue = true;
    if (typeof v !== "number") return "text";
  }
  return sawValue ? "numeric" : "empty";
}

export function rowCount(ds: Dataset): number {
  return ds.columns.reduce((m, c) => Math.max(m, c.values.length), 0);
}

/** Minitab-style column label: C1, C2 … with -T for text columns. */
export function columnCode(ds: Dataset, index: number): string {
  return `C${index + 1}${columnKind(ds.columns[index]) === "text" ? "-T" : ""}`;
}

export function findColumn(ds: Dataset, name: string): Column | undefined {
  return ds.columns.find((c) => c.name === name);
}

export function getColumn(ds: Dataset, name: string): Column {
  const col = findColumn(ds, name);
  if (!col) throw new StatsError(`The column "${name}" is not in the worksheet any more. Choose another column.`);
  return col;
}

/** Numeric values with nulls kept in place, so rows stay aligned with other columns. */
export function numericCells(ds: Dataset, name: string): (number | null)[] {
  const col = getColumn(ds, name);
  const n = rowCount(ds);
  const out: (number | null)[] = [];
  for (let i = 0; i < n; i++) {
    const v = col.values[i] ?? null;
    if (v !== null && typeof v !== "number") {
      throw new StatsError(`"${name}" contains text ("${v}" in row ${i + 1}), so it cannot be used as a number column.`);
    }
    out.push(v);
  }
  return out;
}

export function textCells(ds: Dataset, name: string): (string | null)[] {
  const col = getColumn(ds, name);
  const n = rowCount(ds);
  return Array.from({ length: n }, (_, i) => {
    const v = col.values[i] ?? null;
    return v === null ? null : String(v);
  });
}

/** Non-missing numbers only (for single-column analyses). */
export function numbers(ds: Dataset, name: string): number[] {
  const vals = numericCells(ds, name).filter((v): v is number => v !== null);
  if (vals.length === 0) throw new StatsError(`"${name}" has no numbers in it.`);
  return vals;
}

/** Row indexes where every listed column has a value (listwise deletion). */
export function completeRows(ds: Dataset, names: string[]): number[] {
  const cols = names.map((n) => getColumn(ds, n));
  const rows: number[] = [];
  const n = rowCount(ds);
  for (let i = 0; i < n; i++) {
    if (cols.every((c) => (c.values[i] ?? null) !== null)) rows.push(i);
  }
  return rows;
}

const THOUSANDS = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Turns typed or imported text into a cell value: blank → empty, numbers → number, "6.4%" → 0.064. */
export function parseCell(raw: string): Cell {
  const s = raw.trim();
  if (s === "" || s === "*" || /^(na|n\/a|null|nan|-)$/i.test(s)) return null;
  let t = s;
  if (THOUSANDS.test(t)) t = t.replace(/,/g, "");
  if (/%$/.test(t)) {
    const num = Number(t.slice(0, -1));
    if (t.length > 1 && Number.isFinite(num)) return num / 100;
  }
  const num = Number(t);
  if (Number.isFinite(num) && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return num;
  return s;
}

export function setCell(ds: Dataset, columnIndex: number, row: number, value: Cell): Dataset {
  return {
    ...ds,
    columns: ds.columns.map((c, i) => {
      if (i !== columnIndex) return c;
      const values = [...c.values];
      while (values.length <= row) values.push(null);
      if (values[row] === value) return c;
      values[row] = value;
      return { ...c, values, version: c.version + 1 };
    }),
  };
}

export function uniqueName(ds: Dataset, wanted: string): string {
  const base = wanted.trim() || "Column";
  if (!findColumn(ds, base)) return base;
  let i = 2;
  while (findColumn(ds, `${base}_${i}`)) i++;
  return `${base}_${i}`;
}

/** Adds a column, or replaces the column of the same name when `replace` is true. */
export function putColumn(ds: Dataset, name: string, values: Cell[], replace = false): Dataset {
  const existing = findColumn(ds, name);
  if (existing && replace) {
    return { ...ds, columns: ds.columns.map((c) => (c.name === name ? { name, values, version: c.version + 1 } : c)) };
  }
  return { ...ds, columns: [...ds.columns, { name: uniqueName(ds, name), values, version: 1 }] };
}

export function removeColumn(ds: Dataset, name: string): Dataset {
  return { ...ds, columns: ds.columns.filter((c) => c.name !== name) };
}

export function datasetFromRows(name: string, headers: string[], rows: Cell[][]): Dataset {
  return {
    name,
    columns: headers.map((h, j) => ({ name: h, values: rows.map((r) => r[j] ?? null), version: 1 })),
  };
}

export type Operation = "+" | "-" | "*" | "/";

/** New column from two numeric columns, row by row. Division by zero gives an empty cell. */
export function combineColumns(ds: Dataset, a: string, op: Operation, b: string): (number | null)[] {
  const x = numericCells(ds, a);
  const y = numericCells(ds, b);
  return x.map((v, i) => {
    const w = y[i];
    if (v === null || w === null) return null;
    switch (op) {
      case "+": return v + w;
      case "-": return v - w;
      case "*": return v * w;
      case "/": return w === 0 ? null : v / w;
    }
  });
}

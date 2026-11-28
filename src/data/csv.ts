import { Cell, Dataset, datasetFromRows, parseCell } from "./dataset";

export interface CsvImport {
  dataset: Dataset;
  warnings: string[];
}

export class CsvError extends Error {}

const MAX_ROWS = 200_000;

/** Picks the delimiter that splits the header line into the most fields. */
function detectDelimiter(firstLine: string): string {
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = 0;
  for (const d of candidates) {
    const count = firstLine.split(d).length;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/** RFC 4180 parser: quoted fields, escaped quotes, CRLF or LF line endings. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === "") {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

export function importCsv(fileName: string, text: string): CsvImport {
  const warnings: string[] = [];
  const clean = text.replace(/^﻿/, "");
  if (clean.trim() === "") throw new CsvError(`${fileName} is empty.`);
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const rows = parseDelimited(clean, detectDelimiter(firstLine));
  if (rows.length < 2) throw new CsvError(`${fileName} has a header row but no data rows.`);

  const seen = new Map<string, number>();
  const headers = rows[0].map((h, j) => {
    let name = h.trim() || `Column ${j + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) {
      warnings.push(`Two columns were named "${name}"; the second is now "${name}_${count + 1}".`);
      name = `${name}_${count + 1}`;
    }
    return name;
  });

  let body = rows.slice(1);
  if (body.length > MAX_ROWS) {
    warnings.push(`Only the first ${MAX_ROWS.toLocaleString()} of ${body.length.toLocaleString()} rows were loaded.`);
    body = body.slice(0, MAX_ROWS);
  }
  let ragged = 0;
  const cells: Cell[][] = body.map((r) => {
    if (r.length !== headers.length) ragged++;
    return headers.map((_, j) => parseCell(r[j] ?? ""));
  });
  if (ragged > 0) {
    warnings.push(`${ragged} row${ragged === 1 ? " has" : "s have"} a different number of fields from the header. Missing fields were left empty and extra fields were dropped.`);
  }
  return { dataset: datasetFromRows(fileName.replace(/\.[^.]+$/, ""), headers, cells), warnings };
}

function quote(v: Cell): string {
  if (v === null) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(ds: Dataset): string {
  const n = ds.columns.reduce((m, c) => Math.max(m, c.values.length), 0);
  const lines = [ds.columns.map((c) => quote(c.name)).join(",")];
  for (let i = 0; i < n; i++) lines.push(ds.columns.map((c) => quote(c.values[i] ?? null)).join(","));
  return lines.join("\r\n");
}

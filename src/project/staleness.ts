import { Dataset, findColumn } from "../data/dataset";

/** Snapshot of the versions of the columns a result depends on. */
export function columnVersions(ds: Dataset | null, columns: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!ds) return out;
  for (const name of columns) {
    const col = findColumn(ds, name);
    if (col) out[name] = col.version;
  }
  return out;
}

/** Columns that changed or disappeared since a result was computed. Empty means it is current. */
export function changedColumns(ds: Dataset | null, versions: Record<string, number>): string[] {
  return Object.entries(versions)
    .filter(([name, v]) => {
      const col = ds ? findColumn(ds, name) : undefined;
      return !col || col.version !== v;
    })
    .map(([name]) => name);
}

export function describeChange(columns: string[]): string {
  if (columns.length === 1) return `The ${columns[0]} column changed after this ran.`;
  return `The ${columns.slice(0, -1).join(", ")} and ${columns.at(-1)} columns changed after this ran.`;
}

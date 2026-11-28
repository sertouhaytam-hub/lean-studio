/**
 * Reads raw form values into typed values for a tool's run function, with
 * messages that name the field that needs attention.
 */
import { columnKind, Dataset, findColumn, numbers, numericCells, rowCount, textCells } from "../data/dataset";
import { StatsError } from "../stats/errors";
import type { Group } from "../stats/tests";
import type { Alternative } from "../stats/distributions";
import type { GroupsValue, InputSpec, RawValues, RunContext } from "./types";

export class Inputs {
  constructor(
    private readonly specs: InputSpec[],
    private readonly raw: RawValues,
    private readonly ctx: RunContext,
  ) {}

  private spec(key: string): InputSpec {
    const s = this.specs.find((x) => x.key === key);
    if (!s) throw new Error(`Unknown input "${key}"`);
    return s;
  }

  get dataset(): Dataset {
    if (!this.ctx.dataset) throw new StatsError("This tool needs worksheet data. Open a CSV file or load the sample data first.");
    return this.ctx.dataset;
  }

  get rules(): boolean[] {
    return this.ctx.rules;
  }

  optColumn(key: string): string | undefined {
    const v = this.raw[key];
    if (typeof v !== "string" || v === "") return undefined;
    const ds = this.dataset;
    const col = findColumn(ds, v);
    if (!col) throw new StatsError(`The column "${v}" chosen for ${this.spec(key).label} is not in the worksheet any more.`);
    const spec = this.spec(key);
    if (spec.type === "column" && spec.accepts === "numeric" && columnKind(col) === "text") {
      throw new StatsError(`${spec.label} needs a number column, but "${v}" contains text.`);
    }
    return v;
  }

  column(key: string): string {
    const c = this.optColumn(key);
    if (!c) throw new StatsError(`Choose a column for ${this.spec(key).label}.`);
    return c;
  }

  columns(key: string): string[] {
    const spec = this.spec(key);
    const v = this.raw[key];
    const list = Array.isArray(v) ? v.filter((c) => c !== "") : [];
    const min = spec.type === "columns" ? spec.min : 1;
    const max = spec.type === "columns" ? spec.max : undefined;
    if (list.length < min) throw new StatsError(`Choose at least ${min} column${min === 1 ? "" : "s"} for ${spec.label}.`);
    if (max !== undefined && list.length > max) throw new StatsError(`Choose at most ${max} columns for ${spec.label}.`);
    const ds = this.dataset;
    list.forEach((c) => {
      if (!findColumn(ds, c)) throw new StatsError(`The column "${c}" is not in the worksheet any more.`);
    });
    return list;
  }

  optNum(key: string): number | undefined {
    const v = this.raw[key];
    const spec = this.spec(key);
    if (v === undefined || v === "") {
      if (spec.type === "number" && spec.default !== undefined) return spec.default;
      return undefined;
    }
    if (typeof v !== "string") throw new StatsError(`${spec.label} must be a number.`);
    const n = Number(v.replace(/,/g, "").trim());
    if (!Number.isFinite(n)) throw new StatsError(`${spec.label} must be a number; "${v}" is not.`);
    if (spec.type === "number") {
      if (spec.integer && !Number.isInteger(n)) throw new StatsError(`${spec.label} must be a whole number.`);
      if (spec.min !== undefined && n < spec.min) throw new StatsError(`${spec.label} must be at least ${spec.min}.`);
      if (spec.max !== undefined && n > spec.max) throw new StatsError(`${spec.label} must be at most ${spec.max}.`);
    }
    return n;
  }

  num(key: string): number {
    const n = this.optNum(key);
    if (n === undefined) throw new StatsError(`Enter a value for ${this.spec(key).label}.`);
    return n;
  }

  text(key: string): string {
    const v = this.raw[key];
    const spec = this.spec(key);
    if (typeof v === "string" && v.trim() !== "") return v.trim();
    return spec.type === "text" ? spec.default ?? "" : "";
  }

  choice(key: string): string {
    const v = this.raw[key];
    const spec = this.spec(key);
    if (spec.type !== "choice") throw new Error(`${key} is not a choice`);
    return typeof v === "string" && spec.options.some((o) => o.value === v) ? v : spec.default;
  }

  alternative(key = "alternative"): Alternative {
    return this.choice(key) as Alternative;
  }

  /** Confidence as a fraction, read from a percent field (95 → 0.95). */
  confidence(key = "confidence"): number {
    const c = this.num(key);
    if (!(c > 50 && c < 100)) throw new StatsError("Confidence level must be between 50 and 100, for example 95.");
    return c / 100;
  }

  /** Non-missing numbers of one column. */
  values(key: string): number[] {
    return numbers(this.dataset, this.column(key));
  }

  cells(key: string): (number | null)[] {
    return numericCells(this.dataset, this.column(key));
  }

  groups(key: string): { groups: Group[]; columnsUsed: string[]; label: string } {
    const spec = this.spec(key);
    if (spec.type !== "groups") throw new Error(`${key} is not a groups input`);
    const v = this.raw[key] as GroupsValue | undefined;
    const ds = this.dataset;
    let groups: Group[];
    let used: string[];
    let label: string;
    if (!v || (v.layout === "columns" && v.columns.filter(Boolean).length === 0) || (v.layout === "stacked" && (!v.response || !v.group))) {
      throw new StatsError(`Choose the data for ${spec.label}.`);
    }
    if (v.layout === "columns") {
      used = v.columns.filter(Boolean);
      groups = used.map((c) => ({ name: c, values: numbers(ds, c) }));
      label = used.join(", ");
    } else {
      const resp = numericCells(ds, v.response);
      const grp = textCells(ds, v.group);
      const map = new Map<string, number[]>();
      resp.forEach((y, i) => {
        const g = grp[i];
        if (y === null || g === null) return;
        if (!map.has(g)) map.set(g, []);
        map.get(g)!.push(y);
      });
      groups = [...map.entries()].map(([name, values]) => ({ name, values }));
      used = [v.response, v.group];
      label = `${v.response} by ${v.group}`;
    }
    if (groups.length < spec.minGroups) {
      throw new StatsError(`${spec.label} needs at least ${spec.minGroups} groups; the data has ${groups.length}.`);
    }
    if (spec.maxGroups !== undefined && groups.length > spec.maxGroups) {
      throw new StatsError(
        v.layout === "stacked"
          ? `${v.group} has ${groups.length} groups (${groups.map((g) => g.name).join(", ")}), but this test compares exactly ${spec.maxGroups}.`
          : `Choose exactly ${spec.maxGroups} columns.`,
      );
    }
    return { groups, columnsUsed: used, label };
  }
}

// ---------- Defaults ----------

function prefer(ds: Dataset | null, names: string[] | undefined, accepts: "numeric" | "text" | "any"): string | undefined {
  if (!ds || !names) return undefined;
  for (const n of names) {
    const col = findColumn(ds, n);
    if (!col) continue;
    const kind = columnKind(col);
    if (accepts === "any" || kind === accepts || (accepts === "text" && kind !== "empty")) return n;
  }
  return undefined;
}

/** Starting values for a tool: preferred columns that exist in the worksheet and default numbers. */
export function defaultValues(specs: InputSpec[], ds: Dataset | null): RawValues {
  const out: RawValues = {};
  for (const s of specs) {
    switch (s.type) {
      case "column": {
        const c = prefer(ds, s.prefer, s.accepts);
        if (c) out[s.key] = c;
        break;
      }
      case "columns": {
        const list = (s.prefer ?? []).filter((n) => prefer(ds, [n], s.accepts));
        if (list.length >= s.min) out[s.key] = list.slice(0, s.max ?? list.length);
        break;
      }
      case "groups": {
        if (!ds || !s.prefer) break;
        const p = s.prefer;
        const ok = p.layout === "columns" ? p.columns.every((c) => findColumn(ds, c)) : findColumn(ds, p.response) && findColumn(ds, p.group);
        if (ok) out[s.key] = p;
        break;
      }
      case "number": {
        const v = ds && s.defaultFrom ? s.defaultFrom(ds) : s.default;
        if (v !== undefined && Number.isFinite(v)) out[s.key] = String(v);
        break;
      }
      case "choice":
        out[s.key] = s.default;
        break;
      case "text":
        if (s.default) out[s.key] = s.default;
        break;
    }
  }
  return out;
}

/** True when every required input has a value, so a tool can run without the user touching it. */
export function inputsComplete(specs: InputSpec[], raw: RawValues): boolean {
  return specs.every((s) => {
    if (s.showWhen && !s.showWhen.values.includes(String(raw[s.showWhen.key] ?? ""))) return true;
    const v = raw[s.key];
    switch (s.type) {
      case "column": return s.optional || (typeof v === "string" && v !== "");
      case "columns": return Array.isArray(v) && v.length >= s.min;
      case "groups": return !!v && typeof v === "object" && !Array.isArray(v);
      case "number": return s.optional || s.default !== undefined || (typeof v === "string" && v !== "");
      default: return true;
    }
  });
}

/** Total of a numeric column, for prefilling counts like defects and units. */
export function columnTotal(ds: Dataset, ...names: string[]): number | undefined {
  for (const name of names) {
    const col = findColumn(ds, name);
    if (col && columnKind(col) === "numeric") {
      return numericCells(ds, name).reduce<number>((s, v) => s + (v ?? 0), 0);
    }
  }
  return undefined;
}

export { rowCount };

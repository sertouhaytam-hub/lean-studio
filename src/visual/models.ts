/** Calculations behind several visuals, kept free of React so they can be tested. */
import { mean, median } from "../stats/descriptive";

// ---------- Run chart rules (IHI) ----------

export interface RunSignals {
  median: number;
  runs: number;
  /** Indexes of points in a shift: 6 or more in a row on one side of the median. */
  shift: Set<number>;
  /** Indexes of points in a trend: 5 or more in a row all going up or all going down. */
  trend: Set<number>;
}

export function runSignals(values: number[]): RunSignals {
  const med = values.length ? median(values) : NaN;
  const shift = new Set<number>();
  const trend = new Set<number>();
  // Points on the median neither break nor extend a run.
  const sides = values.map((v) => (v > med ? 1 : v < med ? -1 : 0));
  let runs = 0;
  let last = 0;
  let start = -1;
  let count = 0;
  const closeRun = (end: number) => {
    if (count >= 6) for (let k = start; k <= end; k++) if (sides[k] !== 0) shift.add(k);
  };
  sides.forEach((sd, i) => {
    if (sd === 0) return;
    if (sd !== last) {
      if (last !== 0) closeRun(i - 1);
      runs++;
      last = sd;
      start = i;
      count = 1;
    } else count++;
  });
  if (last !== 0) closeRun(values.length - 1);
  let dir = 0;
  let from = 0;
  for (let i = 1; i <= values.length; i++) {
    const d = i < values.length ? Math.sign(values[i] - values[i - 1]) : 0;
    if (d !== 0 && d === dir) continue;
    if (dir !== 0 && i - from >= 5) for (let k = from; k < i; k++) trend.add(k);
    if (d === 0 && i < values.length) {
      // Equal neighbours end a trend; start a fresh count here.
      dir = 0;
      from = i;
    } else {
      dir = d;
      from = i - 1;
    }
  }
  return { median: med, runs, shift, trend };
}

// ---------- Fault tree ----------

export type Gate = "AND" | "OR" | "Basic";

export interface FaultNode {
  id: string;
  label: string;
  parent: string | null;
  gate: Gate;
  p: number;
  children: FaultNode[];
  depth: number;
}

export interface FaultTree {
  top: FaultNode | null;
  nodes: FaultNode[];
  problems: string[];
  importance: { id: string; label: string; value: number }[];
}

function evaluate(node: FaultNode, override: Map<string, number>): number {
  if (node.children.length === 0) return override.get(node.id) ?? node.p;
  const ps = node.children.map((c) => evaluate(c, override));
  return node.gate === "AND" ? ps.reduce((a, b) => a * b, 1) : 1 - ps.reduce((a, b) => a * (1 - b), 1);
}

/** Probabilities assume independent basic events: AND multiplies, OR is 1 − Π(1 − p). */
export function buildFaultTree(rows: { id: string; label: string; parent: string; gate: string; p: number }[]): FaultTree {
  const problems: string[] = [];
  const nodes: FaultNode[] = rows.map((r) => ({
    id: r.id, label: r.label || r.id, parent: r.parent || null,
    gate: r.gate === "AND" ? "AND" : r.gate === "OR" ? "OR" : "Basic", p: r.p, children: [], depth: 0,
  }));
  const byId = new Map(nodes.map((nd) => [nd.id, nd]));
  for (const nd of nodes) {
    if (!nd.parent) continue;
    const parent = byId.get(nd.parent);
    if (!parent) problems.push(`"${nd.label}" has parent "${nd.parent}", which does not exist.`);
    else parent.children.push(nd);
  }
  const tops = nodes.filter((nd) => !nd.parent || !byId.has(nd.parent));
  if (tops.length === 0 && nodes.length) problems.push("Every event has a parent, so there is no top event. Clear the parent of the top event.");
  if (tops.length > 1) problems.push(`There are ${tops.length} top events (${tops.map((t) => t.label).join(", ")}). Only the first is drawn.`);
  const top = tops[0] ?? null;
  const reached = new Set<string>();
  const walk = (nd: FaultNode, depth: number, path: Set<string>) => {
    if (path.has(nd.id)) {
      problems.push(`"${nd.label}" is its own ancestor. Break the loop in the parent column.`);
      nd.children = [];
      return;
    }
    nd.depth = depth;
    reached.add(nd.id);
    const next = new Set(path).add(nd.id);
    nd.children.forEach((c) => walk(c, depth + 1, next));
  };
  if (top) walk(top, 0, new Set());
  for (const nd of nodes) {
    if (!reached.has(nd.id)) continue;
    if (nd.children.length === 0 && !(nd.p >= 0 && nd.p <= 1)) problems.push(`Basic event "${nd.label}" needs a probability between 0 and 1.`);
    if (nd.children.length > 0 && nd.gate === "Basic") nd.gate = "OR";
  }
  const leaves = nodes.filter((nd) => reached.has(nd.id) && nd.children.length === 0);
  const importance = top
    ? leaves.map((l) => ({ id: l.id, label: l.label, value: evaluate(top, new Map([[l.id, 1]])) - evaluate(top, new Map([[l.id, 0]])) })).sort((a, b) => b.value - a.value)
    : [];
  return { top, nodes: nodes.filter((nd) => reached.has(nd.id)), problems, importance };
}

export function faultProbability(node: FaultNode): number {
  return evaluate(node, new Map());
}

// ---------- Interrelationship digraph ----------

export interface DigraphCounts {
  name: string;
  in: number;
  out: number;
}

export function digraphCounts(factors: string[], links: { from: string; to: string }[]): { counts: DigraphCounts[]; drivers: string[]; outcomes: string[] } {
  const counts = factors.map((name) => ({
    name,
    out: links.filter((l) => l.from === name && l.to !== name && factors.includes(l.to)).length,
    in: links.filter((l) => l.to === name && l.from !== name && factors.includes(l.from)).length,
  }));
  const maxOut = Math.max(0, ...counts.map((c) => c.out));
  const maxIn = Math.max(0, ...counts.map((c) => c.in));
  return {
    counts,
    drivers: maxOut > 0 ? counts.filter((c) => c.out === maxOut).map((c) => c.name) : [],
    outcomes: maxIn > 0 ? counts.filter((c) => c.in === maxIn).map((c) => c.name) : [],
  };
}

// ---------- Multi-vari ----------

export interface MultiVari {
  times: { name: string; mean: number; units: { name: string; mean: number; values: number[] }[] }[];
  grand: number;
  share: { within: number; between: number; time: number };
  largest: "within" | "between" | "time";
}

/** Splits the total sum of squares into within-unit, between-unit (within time) and over-time parts. */
export function multiVari(rows: { time: string; unit: string; value: number }[]): MultiVari | null {
  const data = rows.filter((r) => r.time && r.unit && Number.isFinite(r.value));
  if (data.length < 4) return null;
  const grand = mean(data.map((r) => r.value));
  const timeNames: string[] = [];
  data.forEach((r) => !timeNames.includes(r.time) && timeNames.push(r.time));
  let ssTime = 0;
  let ssUnit = 0;
  let ssWithin = 0;
  const times = timeNames.map((t) => {
    const inTime = data.filter((r) => r.time === t);
    const tMean = mean(inTime.map((r) => r.value));
    ssTime += inTime.length * (tMean - grand) ** 2;
    const unitNames: string[] = [];
    inTime.forEach((r) => !unitNames.includes(r.unit) && unitNames.push(r.unit));
    const units = unitNames.map((u) => {
      const values = inTime.filter((r) => r.unit === u).map((r) => r.value);
      const uMean = mean(values);
      ssUnit += values.length * (uMean - tMean) ** 2;
      values.forEach((v) => (ssWithin += (v - uMean) ** 2));
      return { name: u, mean: uMean, values };
    });
    return { name: t, mean: tMean, units };
  });
  const total = ssTime + ssUnit + ssWithin || 1;
  const share = { within: ssWithin / total, between: ssUnit / total, time: ssTime / total };
  const largest = (Object.entries(share) as [MultiVari["largest"], number][]).sort((a, b) => b[1] - a[1])[0][0];
  return { times, grand, share, largest };
}

// ---------- Pugh matrix ----------

export interface PughTotal {
  name: string;
  plus: number;
  minus: number;
  same: number;
  weighted: number;
  baseline: boolean;
}

export function pughTotals(criteria: { name: string; weight: number }[], alternatives: string[], score: (criterion: string, alt: string) => -1 | 0 | 1, baseline: string): PughTotal[] {
  return alternatives.map((alt) => {
    let plus = 0;
    let minus = 0;
    let same = 0;
    let weighted = 0;
    for (const c of criteria) {
      const sc = alt === baseline ? 0 : score(c.name, alt);
      if (sc > 0) plus++;
      else if (sc < 0) minus++;
      else same++;
      weighted += sc * (Number.isFinite(c.weight) ? c.weight : 1);
    }
    return { name: alt, plus, minus, same, weighted, baseline: alt === baseline };
  });
}

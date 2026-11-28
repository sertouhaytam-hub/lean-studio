/**
 * Statistical process control charts.
 *
 * Every chart returns one or more series with per-point centre line, limits and
 * sigma. Per-point values make varying limits (P and U charts) and staged charts
 * (limits recalculated after a process change) work the same way everywhere.
 */
import { lnGamma } from "./distributions";
import { mean, sd } from "./descriptive";
import { StatsError } from "./errors";

// ---------- Constants ----------

const D2 = [0, 0, 1.128, 1.693, 2.059, 2.326, 2.534, 2.704, 2.847, 2.97, 3.078, 3.173, 3.258, 3.336, 3.407, 3.472, 3.532, 3.588, 3.64, 3.689, 3.735, 3.778, 3.819, 3.858, 3.895, 3.931];
const D3 = [0, 0, 0.853, 0.888, 0.88, 0.864, 0.848, 0.833, 0.82, 0.808, 0.797, 0.787, 0.778, 0.77, 0.763, 0.756, 0.75, 0.744, 0.739, 0.733, 0.729, 0.724, 0.72, 0.716, 0.712, 0.708];

export function d2(n: number): number {
  if (n < 2 || n > 25) throw new StatsError(`Subgroups must have 2 to 25 values; one has ${n}.`);
  return D2[n];
}

export function d3(n: number): number {
  if (n < 2 || n > 25) throw new StatsError(`Subgroups must have 2 to 25 values; one has ${n}.`);
  return D3[n];
}

export function c4(n: number): number {
  return Math.sqrt(2 / (n - 1)) * Math.exp(lnGamma(n / 2) - lnGamma((n - 1) / 2));
}

// ---------- Run rules ----------

export const RULE_TEXT = [
  "1 point beyond 3 sigma",
  "2 of 3 points beyond 2 sigma, same side",
  "4 of 5 points beyond 1 sigma, same side",
  "8 points in a row on one side",
  "6 points in a row rising or falling",
  "14 points in a row alternating up and down",
  "15 points in a row within 1 sigma",
  "8 points in a row beyond 1 sigma, either side",
  "Shift detection: 10 of 11, 12 of 14, 14 of 17, 16 of 20 on one side",
];

export const DEFAULT_RULES: boolean[] = [true, true, true, true, false, false, false, false, true];

export interface PointFlag {
  index: number;
  rules: number[]; // 1-based rule numbers
}

/**
 * Applies the enabled run rules to standardized values z (distance from the
 * centre line in sigmas). `raw` is used for the trend rules. Returns flags
 * keyed by position in the given arrays.
 */
export function applyRules(z: number[], raw: number[], enabled: boolean[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const flag = (i: number, rule: number) => {
    const list = out.get(i) ?? [];
    if (!list.includes(rule)) list.push(rule);
    out.set(i, list);
  };
  const countSide = (from: number, to: number, pred: (v: number) => boolean) => {
    let c = 0;
    for (let k = Math.max(0, from); k <= to; k++) if (pred(z[k])) c++;
    return c;
  };
  for (let i = 0; i < z.length; i++) {
    const zi = z[i];
    if (enabled[0] && Math.abs(zi) > 3) flag(i, 1);
    if (enabled[1] && i >= 2) {
      if (zi > 2 && countSide(i - 2, i, (v) => v > 2) >= 2) flag(i, 2);
      if (zi < -2 && countSide(i - 2, i, (v) => v < -2) >= 2) flag(i, 2);
    }
    if (enabled[2] && i >= 4) {
      if (zi > 1 && countSide(i - 4, i, (v) => v > 1) >= 4) flag(i, 3);
      if (zi < -1 && countSide(i - 4, i, (v) => v < -1) >= 4) flag(i, 3);
    }
    if (enabled[3] && i >= 7) {
      if (countSide(i - 7, i, (v) => v > 0) === 8 || countSide(i - 7, i, (v) => v < 0) === 8) flag(i, 4);
    }
    if (enabled[4] && i >= 5) {
      let up = true;
      let down = true;
      for (let k = i - 4; k <= i; k++) {
        if (!(raw[k] > raw[k - 1])) up = false;
        if (!(raw[k] < raw[k - 1])) down = false;
      }
      if (up || down) flag(i, 5);
    }
    if (enabled[5] && i >= 13) {
      let alternating = true;
      for (let k = i - 11; k <= i; k++) {
        const prev = raw[k - 1] - raw[k - 2];
        const cur = raw[k] - raw[k - 1];
        if (!(prev * cur < 0)) alternating = false;
      }
      if (alternating) flag(i, 6);
    }
    if (enabled[6] && i >= 14 && countSide(i - 14, i, (v) => Math.abs(v) < 1) === 15) flag(i, 7);
    if (enabled[7] && i >= 7 && countSide(i - 7, i, (v) => Math.abs(v) > 1) === 8) flag(i, 8);
    if (enabled[8]) {
      for (const [k, need] of [[11, 10], [14, 12], [17, 14], [20, 16]] as const) {
        if (i >= k - 1) {
          if (zi > 0 && countSide(i - k + 1, i, (v) => v > 0) >= need) flag(i, 9);
          if (zi < 0 && countSide(i - k + 1, i, (v) => v < 0) >= need) flag(i, 9);
        }
      }
    }
  }
  return out;
}

// ---------- Chart structures ----------

export interface ControlSeries {
  label: string;
  values: (number | null)[];
  /** Optional second line on the same panel (used by CUSUM). */
  overlay?: (number | null)[];
  center: number[];
  ucl: number[];
  lcl: number[];
  sigma: number[];
  flags: PointFlag[];
  /** Zone rules apply and zones are drawn (false for dispersion, EWMA and CUSUM charts). */
  zones: boolean;
}

export interface Stage {
  name: string;
  start: number;
  end: number; // inclusive
  params: Record<string, number>;
}

export interface ControlChartResult {
  series: ControlSeries[];
  stages: Stage[];
}

interface Segment {
  name: string;
  start: number;
  end: number;
}

/** Splits the rows into contiguous stages. No stage column means one stage. */
function segments(n: number, stages?: (string | null)[]): Segment[] {
  if (!stages) return [{ name: "All", start: 0, end: n - 1 }];
  const out: Segment[] = [];
  let start = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || stages[i] !== stages[start]) {
      out.push({ name: String(stages[start] ?? "(blank)"), start, end: i - 1 });
      start = i;
    }
  }
  return out;
}

/** Fills rule flags (zone charts) or beyond-limit flags (other charts), stage by stage. */
function finishSeries(s: ControlSeries, segs: Segment[], rules: boolean[]): ControlSeries {
  const flags: PointFlag[] = [];
  for (const seg of segs) {
    const idx: number[] = [];
    for (let i = seg.start; i <= seg.end; i++) if (s.values[i] !== null) idx.push(i);
    if (s.zones) {
      const z = idx.map((i) => (s.sigma[i] > 0 ? ((s.values[i] as number) - s.center[i]) / s.sigma[i] : 0));
      const raw = idx.map((i) => s.values[i] as number);
      applyRules(z, raw, rules).forEach((r, k) => flags.push({ index: idx[k], rules: r.sort((a, b) => a - b) }));
    } else {
      for (const i of idx) {
        const v = s.values[i] as number;
        const o = s.overlay?.[i];
        if (v > s.ucl[i] + 1e-12 || v < s.lcl[i] - 1e-12 || (o != null && (o > s.ucl[i] + 1e-12 || o < s.lcl[i] - 1e-12))) {
          flags.push({ index: i, rules: [1] });
        }
      }
    }
  }
  return { ...s, flags: flags.sort((a, b) => a.index - b.index) };
}

function emptySeries(label: string, n: number, zones: boolean): ControlSeries {
  return { label, values: new Array(n).fill(null), center: new Array(n).fill(NaN), ucl: new Array(n).fill(NaN), lcl: new Array(n).fill(NaN), sigma: new Array(n).fill(NaN), flags: [], zones };
}

function requirePoints(values: (number | null)[], seg: Segment, min: number, what: string) {
  let count = 0;
  for (let i = seg.start; i <= seg.end; i++) if (values[i] !== null) count++;
  if (count < min) {
    const where = seg.name === "All" ? "" : ` in stage "${seg.name}"`;
    throw new StatsError(`${what} needs at least ${min} points${where}; found ${count}.`);
  }
}

function movingRanges(values: (number | null)[], seg: Segment): (number | null)[] {
  const out: (number | null)[] = [];
  let prev: number | null = null;
  for (let i = seg.start; i <= seg.end; i++) {
    const v = values[i];
    if (v === null) {
      out.push(null);
      continue;
    }
    out.push(prev === null ? null : Math.abs(v - prev));
    prev = v;
  }
  return out;
}

const nonNull = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);

// ---------- Variables charts ----------

export function individualsChart(values: (number | null)[], rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[]): ControlChartResult {
  const n = values.length;
  const segs = segments(n, stages);
  const iSeries = emptySeries("Individual value", n, true);
  const mrSeries = emptySeries("Moving range", n, false);
  const out: Stage[] = [];
  for (const seg of segs) {
    requirePoints(values, seg, 2, "An I-MR chart");
    const mr = movingRanges(values, seg);
    const mrs = nonNull(mr);
    const mrBar = mean(mrs);
    const sigma = mrBar / d2(2);
    if (!(sigma > 0)) throw new StatsError("Consecutive values never change, so the process spread cannot be estimated.");
    const center = mean(nonNull(values.slice(seg.start, seg.end + 1)));
    for (let i = seg.start; i <= seg.end; i++) {
      iSeries.values[i] = values[i];
      iSeries.center[i] = center;
      iSeries.sigma[i] = sigma;
      iSeries.ucl[i] = center + 3 * sigma;
      iSeries.lcl[i] = center - 3 * sigma;
      mrSeries.values[i] = mr[i - seg.start];
      mrSeries.center[i] = mrBar;
      mrSeries.sigma[i] = d3(2) * sigma;
      mrSeries.ucl[i] = mrBar + 3 * d3(2) * sigma;
      mrSeries.lcl[i] = 0;
    }
    out.push({ ...seg, params: { mean: center, sigma, mrBar, ucl: center + 3 * sigma, lcl: center - 3 * sigma } });
  }
  return { series: [finishSeries(iSeries, segs, rules), finishSeries(mrSeries, segs, rules)], stages: out };
}

/** X-bar with R (useS = false) or S (useS = true) chart. Each subgroup is one row of values. */
export function xbarChart(subgroups: number[][], useS: boolean, rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[]): ControlChartResult {
  const n = subgroups.length;
  const segs = segments(n, stages);
  const xs = emptySeries("Subgroup mean", n, true);
  const ds = emptySeries(useS ? "Subgroup standard deviation" : "Subgroup range", n, false);
  const out: Stage[] = [];
  for (const seg of segs) {
    const groups = subgroups.slice(seg.start, seg.end + 1);
    const usable = groups.filter((g) => g.length >= 2);
    if (usable.length < 2) throw new StatsError("An X-bar chart needs at least 2 subgroups with 2 or more values each.");
    const spread = usable.map((g) => (useS ? sd(g) / c4(g.length) : (Math.max(...g) - Math.min(...g)) / d2(g.length)));
    const sigma = mean(spread);
    if (!(sigma > 0)) throw new StatsError("No variation inside any subgroup, so the process spread cannot be estimated.");
    const grand = mean(usable.flat());
    groups.forEach((g, k) => {
      const i = seg.start + k;
      if (g.length < 2) return;
      const m = g.length;
      const se = sigma / Math.sqrt(m);
      xs.values[i] = mean(g);
      xs.center[i] = grand;
      xs.sigma[i] = se;
      xs.ucl[i] = grand + 3 * se;
      xs.lcl[i] = grand - 3 * se;
      if (useS) {
        const c = c4(m);
        const sS = sigma * Math.sqrt(1 - c * c);
        ds.values[i] = sd(g);
        ds.center[i] = c * sigma;
        ds.sigma[i] = sS;
        ds.ucl[i] = c * sigma + 3 * sS;
        ds.lcl[i] = Math.max(0, c * sigma - 3 * sS);
      } else {
        const sR = d3(m) * sigma;
        ds.values[i] = Math.max(...g) - Math.min(...g);
        ds.center[i] = d2(m) * sigma;
        ds.sigma[i] = sR;
        ds.ucl[i] = d2(m) * sigma + 3 * sR;
        ds.lcl[i] = Math.max(0, d2(m) * sigma - 3 * sR);
      }
    });
    out.push({ ...seg, params: { mean: grand, sigma } });
  }
  return { series: [finishSeries(xs, segs, rules), finishSeries(ds, segs, rules)], stages: out };
}

// ---------- Attributes charts ----------

function checkCounts(counts: (number | null)[], what: string) {
  counts.forEach((c, i) => {
    if (c !== null && (c < 0 || !Number.isInteger(c))) {
      throw new StatsError(`${what} must be whole numbers of zero or more. Row ${i + 1} has ${c}.`);
    }
  });
}

function checkSizes(sizes: (number | null)[], counts: (number | null)[], countWhat: string, allowFraction = false) {
  sizes.forEach((n, i) => {
    if (n === null || counts[i] === null) return;
    if (!(n > 0) || (!allowFraction && !Number.isInteger(n))) {
      throw new StatsError(`Sample sizes must be ${allowFraction ? "positive numbers" : "whole numbers above zero"}. Row ${i + 1} has ${n}.`);
    }
    if (!allowFraction && (counts[i] as number) > n) {
      throw new StatsError(`Row ${i + 1}: ${countWhat} (${counts[i]}) is more than the sample size (${n}).`);
    }
  });
}

type RateKind = "p" | "u";

/** Shared core for P, U and their Laney versions. */
function rateChart(kind: RateKind, counts: (number | null)[], sizes: (number | null)[], laney: boolean, rules: boolean[], stages?: (string | null)[]): ControlChartResult {
  if (counts.length !== sizes.length) throw new StatsError("Counts and sizes need the same number of rows.");
  checkCounts(counts, kind === "p" ? "Defectives" : "Defect counts");
  checkSizes(sizes, counts, "defectives", kind === "u");
  const n = counts.length;
  const segs = segments(n, stages);
  const label = kind === "p" ? "Proportion" : "Defects per unit";
  const s = emptySeries(label, n, true);
  const out: Stage[] = [];
  for (const seg of segs) {
    let totalC = 0;
    let totalN = 0;
    const rows: number[] = [];
    for (let i = seg.start; i <= seg.end; i++) {
      if (counts[i] === null || sizes[i] === null) continue;
      totalC += counts[i] as number;
      totalN += sizes[i] as number;
      rows.push(i);
    }
    if (rows.length < 2) throw new StatsError(`A ${kind.toUpperCase()} chart needs at least 2 complete rows${seg.name === "All" ? "" : ` in stage "${seg.name}"`}.`);
    const bar = totalC / totalN;
    if (kind === "p" && (bar === 0 || bar === 1)) {
      throw new StatsError(bar === 0 ? "There are no defectives at all, so there is nothing to chart." : "Every unit is defective, so the limits are undefined.");
    }
    if (kind === "u" && bar === 0) throw new StatsError("There are no defects at all, so there is nothing to chart.");
    const baseSigma = (size: number) => (kind === "p" ? Math.sqrt((bar * (1 - bar)) / size) : Math.sqrt(bar / size));
    let sigmaZ = 1;
    if (laney) {
      const z = rows.map((i) => ((counts[i] as number) / (sizes[i] as number) - bar) / baseSigma(sizes[i] as number));
      const mr = z.slice(1).map((v, k) => Math.abs(v - z[k]));
      sigmaZ = mean(mr) / d2(2);
    }
    for (const i of rows) {
      const sigma = baseSigma(sizes[i] as number) * sigmaZ;
      s.values[i] = (counts[i] as number) / (sizes[i] as number);
      s.center[i] = bar;
      s.sigma[i] = sigma;
      s.ucl[i] = kind === "p" ? Math.min(1, bar + 3 * sigma) : bar + 3 * sigma;
      s.lcl[i] = Math.max(0, bar - 3 * sigma);
    }
    out.push({ ...seg, params: { center: bar, totalCount: totalC, totalSize: totalN, sigmaZ } });
  }
  return { series: [finishSeries(s, segs, rules)], stages: out };
}

export function pChart(defectives: (number | null)[], sizes: (number | null)[], rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[], laney = false): ControlChartResult {
  return rateChart("p", defectives, sizes, laney, rules, stages);
}

export function uChart(defects: (number | null)[], units: (number | null)[], rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[], laney = false): ControlChartResult {
  return rateChart("u", defects, units, laney, rules, stages);
}

export function npChart(defectives: (number | null)[], sizes: (number | null)[], rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[]): ControlChartResult {
  checkCounts(defectives, "Defectives");
  checkSizes(sizes, defectives, "defectives");
  const used = nonNull(sizes);
  const lo = Math.min(...used);
  const hi = Math.max(...used);
  if (lo !== hi) {
    throw new StatsError(`An NP chart needs the same sample size in every row, but sizes range from ${lo} to ${hi}. Use a P chart, which handles varying sizes.`);
  }
  const p = pChart(defectives, sizes, rules, stages);
  const size = lo;
  const s = p.series[0];
  const scaled: ControlSeries = {
    ...s,
    label: "Number defective",
    values: s.values.map((v) => (v === null ? null : v * size)),
    center: s.center.map((v) => v * size),
    ucl: s.ucl.map((v) => v * size),
    lcl: s.lcl.map((v) => v * size),
    sigma: s.sigma.map((v) => v * size),
  };
  return { series: [scaled], stages: p.stages.map((st) => ({ ...st, params: { ...st.params, center: st.params.center * size, sampleSize: size } })) };
}

export function cChart(defects: (number | null)[], rules: boolean[] = DEFAULT_RULES, stages?: (string | null)[]): ControlChartResult {
  const ones = defects.map((d) => (d === null ? null : 1));
  const u = uChart(defects, ones, rules, stages);
  return { series: [{ ...u.series[0], label: "Defect count" }], stages: u.stages };
}

// ---------- Time-weighted charts ----------

export function ewmaChart(values: number[], lambda: number, width: number, target?: number, sigmaIn?: number): ControlChartResult {
  if (!(lambda > 0 && lambda <= 1)) throw new StatsError("Lambda (the weight) must be greater than 0 and at most 1. 0.2 is a common choice.");
  if (!(width > 0)) throw new StatsError("L (the limit width in sigmas) must be greater than zero. 3 is a common choice.");
  if (values.length < 3) throw new StatsError("An EWMA chart needs at least 3 values.");
  const mu = target ?? mean(values);
  const sigma = sigmaIn ?? mean(values.slice(1).map((v, i) => Math.abs(v - values[i]))) / d2(2);
  if (!(sigma > 0)) throw new StatsError("The process spread is zero, so EWMA limits cannot be set.");
  const s = emptySeries("EWMA", values.length, false);
  let z = mu;
  values.forEach((x, i) => {
    z = lambda * x + (1 - lambda) * z;
    const sz = sigma * Math.sqrt((lambda / (2 - lambda)) * (1 - (1 - lambda) ** (2 * (i + 1))));
    s.values[i] = z;
    s.center[i] = mu;
    s.sigma[i] = sz;
    s.ucl[i] = mu + width * sz;
    s.lcl[i] = mu - width * sz;
  });
  const segs = segments(values.length);
  return { series: [finishSeries(s, segs, [true])], stages: [{ ...segs[0], params: { target: mu, sigma } }] };
}

/** Tabular CUSUM. The upper sum is the main line and the lower sum (negated) is the overlay. */
export function cusumChart(values: number[], k: number, h: number, target?: number, sigmaIn?: number): ControlChartResult {
  if (!(k >= 0)) throw new StatsError("k must be zero or more. 0.5 is the usual choice.");
  if (!(h > 0)) throw new StatsError("h must be greater than zero. 4 or 5 is the usual choice.");
  if (values.length < 3) throw new StatsError("A CUSUM chart needs at least 3 values.");
  const mu = target ?? mean(values);
  const sigma = sigmaIn ?? mean(values.slice(1).map((v, i) => Math.abs(v - values[i]))) / d2(2);
  if (!(sigma > 0)) throw new StatsError("The process spread is zero, so CUSUM limits cannot be set.");
  const s = emptySeries("Cumulative sum", values.length, false);
  s.overlay = new Array(values.length).fill(null);
  let hi = 0;
  let lo = 0;
  values.forEach((x, i) => {
    hi = Math.max(0, x - (mu + k * sigma) + hi);
    lo = Math.max(0, mu - k * sigma - x + lo);
    s.values[i] = hi;
    s.overlay![i] = -lo;
    s.center[i] = 0;
    s.sigma[i] = sigma;
    s.ucl[i] = h * sigma;
    s.lcl[i] = -h * sigma;
  });
  const segs = segments(values.length);
  return { series: [finishSeries(s, segs, [true])], stages: [{ ...segs[0], params: { target: mu, sigma } }] };
}

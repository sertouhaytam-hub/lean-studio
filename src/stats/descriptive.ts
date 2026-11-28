import { requireCount, StatsError } from "./errors";
import { tInv } from "./distributions";

export function sum(xs: number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) throw new StatsError("Cannot take the mean of an empty column.");
  return sum(xs) / xs.length;
}

/** Sample variance (n − 1 denominator). */
export function variance(xs: number[]): number {
  requireCount(xs, 2, "A variance");
  const m = mean(xs);
  let ss = 0;
  for (const x of xs) ss += (x - m) ** 2;
  return ss / (xs.length - 1);
}

export function sd(xs: number[]): number {
  return Math.sqrt(variance(xs));
}

export function sorted(xs: number[]): number[] {
  return [...xs].sort((a, b) => a - b);
}

/**
 * Quantile using the (n + 1)p position rule, the convention Minitab uses for
 * quartiles. `ordered` must already be sorted ascending.
 */
export function quantileSorted(ordered: number[], p: number): number {
  const n = ordered.length;
  if (n === 0) throw new StatsError("Cannot take a quantile of an empty column.");
  const pos = p * (n + 1);
  if (pos <= 1) return ordered[0];
  if (pos >= n) return ordered[n - 1];
  const lo = Math.floor(pos);
  const frac = pos - lo;
  return ordered[lo - 1] + frac * (ordered[lo] - ordered[lo - 1]);
}

export function median(xs: number[]): number {
  const s = sorted(xs);
  const n = s.length;
  if (n === 0) throw new StatsError("Cannot take the median of an empty column.");
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** Average ranks (ties share the mean of their positions), 1-based. */
export function rank(xs: number[]): { ranks: number[]; tieGroups: number[] } {
  const idx = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const ranks = new Array<number>(xs.length);
  const tieGroups: number[] = [];
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1].x === idx[i].x) j++;
    const avg = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[idx[k].i] = avg;
    if (j > i) tieGroups.push(j - i + 1);
    i = j + 1;
  }
  return { ranks, tieGroups };
}

export interface Summary {
  n: number;
  mean: number;
  sd: number;
  variance: number;
  se: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  range: number;
  iqr: number;
  skewness: number;
  kurtosis: number;
  ciMean: [number, number];
  confidence: number;
}

export function describe(xs: number[], confidence = 0.95): Summary {
  requireCount(xs, 2, "Descriptive statistics");
  const n = xs.length;
  const m = mean(xs);
  const v = variance(xs);
  const s = Math.sqrt(v);
  const o = sorted(xs);
  const se = s / Math.sqrt(n);
  const tCrit = tInv(1 - (1 - confidence) / 2, n - 1);

  let m3 = 0;
  let m4 = 0;
  for (const x of xs) {
    const z = s > 0 ? (x - m) / s : 0;
    m3 += z ** 3;
    m4 += z ** 4;
  }
  // Adjusted Fisher-Pearson skewness and excess kurtosis (same as Minitab and Excel).
  const skewness = n > 2 && s > 0 ? (n / ((n - 1) * (n - 2))) * m3 : NaN;
  const kurtosis =
    n > 3 && s > 0
      ? ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * m4 - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3))
      : NaN;

  const q1 = quantileSorted(o, 0.25);
  const q3 = quantileSorted(o, 0.75);
  return {
    n,
    mean: m,
    sd: s,
    variance: v,
    se,
    min: o[0],
    q1,
    median: median(o),
    q3,
    max: o[n - 1],
    range: o[n - 1] - o[0],
    iqr: q3 - q1,
    skewness,
    kurtosis,
    ciMean: [m - tCrit * se, m + tCrit * se],
    confidence,
  };
}

export interface HistogramBin {
  x0: number;
  x1: number;
  count: number;
}

/** Equal-width bins; the bin count follows Sturges' rule unless given. */
export function histogramBins(xs: number[], binCount?: number): HistogramBin[] {
  if (xs.length === 0) return [];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const k = binCount ?? Math.max(5, Math.min(20, Math.ceil(Math.log2(xs.length) + 1)));
  if (lo === hi) return [{ x0: lo - 0.5, x1: hi + 0.5, count: xs.length }];
  const step = nearestNiceStep((hi - lo) / k);
  const start = Math.floor(lo / step) * step;
  const bins: HistogramBin[] = [];
  for (let x = start; x <= hi + step * 1e-9; x += step) {
    bins.push({ x0: x, x1: x + step, count: 0 });
  }
  for (const x of xs) {
    let i = Math.floor((x - start) / step);
    if (i >= bins.length) i = bins.length - 1;
    bins[Math.max(0, i)].count++;
  }
  return bins;
}

/** Closest of 1, 2, 2.5 or 5 times a power of ten, so bin counts stay near the target. */
function nearestNiceStep(raw: number): number {
  if (raw <= 0 || !Number.isFinite(raw)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const candidates = [1, 2, 2.5, 5, 10].map((f) => f * pow);
  return candidates.reduce((best, c) => (Math.abs(Math.log(c / raw)) < Math.abs(Math.log(best / raw)) ? c : best));
}

/** Rounds a raw step up to 1, 2, 2.5 or 5 times a power of ten so axis labels stay readable. */
export function niceStep(raw: number): number {
  if (raw <= 0 || !Number.isFinite(raw)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * pow;
}

export interface BoxStats {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  whiskerLow: number;
  whiskerHigh: number;
  outliers: number[];
  mean: number;
  n: number;
}

/** Tukey boxplot: whiskers reach the furthest point within 1.5 × IQR of the box. */
export function boxStats(xs: number[]): BoxStats {
  requireCount(xs, 1, "A boxplot");
  const o = sorted(xs);
  const q1 = quantileSorted(o, 0.25);
  const q3 = quantileSorted(o, 0.75);
  const iqr = q3 - q1;
  const loFence = q1 - 1.5 * iqr;
  const hiFence = q3 + 1.5 * iqr;
  const inside = o.filter((x) => x >= loFence && x <= hiFence);
  return {
    min: o[0],
    q1,
    median: median(o),
    q3,
    max: o[o.length - 1],
    whiskerLow: inside[0] ?? q1,
    whiskerHigh: inside[inside.length - 1] ?? q3,
    outliers: o.filter((x) => x < loFence || x > hiFence),
    mean: mean(o),
    n: o.length,
  };
}

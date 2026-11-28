/**
 * Hypothesis tests. Every function validates its inputs and throws a StatsError
 * with a plain-language message when the data cannot support the test.
 */
import { describe as summarize, mean, median, rank, sd, sorted, variance } from "./descriptive";
import {
  Alternative,
  chiSquareInv,
  chiSquareSf,
  fCdf,
  fInv,
  fSf,
  lnFactorial,
  normalCdf,
  normalInv,
  pFromT,
  pFromZ,
  tInv,
} from "./distributions";
import { requireCount, requireSpread, StatsError } from "./errors";

export type Interval = [number, number];

/** Confidence interval or one-sided bound matching the alternative hypothesis. */
function interval(estimate: number, se: number, confidence: number, alternative: Alternative, crit: (p: number) => number): Interval {
  if (alternative === "two-sided") {
    const c = crit(1 - (1 - confidence) / 2);
    return [estimate - c * se, estimate + c * se];
  }
  const c = crit(confidence);
  return alternative === "less" ? [-Infinity, estimate + c * se] : [estimate - c * se, Infinity];
}

// ---------- One sample ----------

export interface OneSampleTResult {
  n: number;
  mean: number;
  sd: number;
  se: number;
  t: number;
  df: number;
  p: number;
  ci: Interval;
}

export function oneSampleT(xs: number[], target: number, alternative: Alternative = "two-sided", confidence = 0.95): OneSampleTResult {
  requireCount(xs, 2, "A 1-sample t-test");
  requireSpread(xs, "the sample");
  const n = xs.length;
  const m = mean(xs);
  const s = sd(xs);
  const se = s / Math.sqrt(n);
  const df = n - 1;
  const t = (m - target) / se;
  return { n, mean: m, sd: s, se, t, df, p: pFromT(t, df, alternative), ci: interval(m, se, confidence, alternative, (p) => tInv(p, df)) };
}

export interface ZResult {
  z: number;
  p: number;
  ci: Interval;
}

export function oneSampleZ(xs: number[], target: number, sigma: number, alternative: Alternative = "two-sided", confidence = 0.95): ZResult & { n: number; mean: number; se: number } {
  requireCount(xs, 1, "A 1-sample z-test");
  if (!(sigma > 0)) throw new StatsError("Known sigma must be greater than zero.");
  const n = xs.length;
  const m = mean(xs);
  const se = sigma / Math.sqrt(n);
  const z = (m - target) / se;
  return { n, mean: m, se, z, p: pFromZ(z, alternative), ci: interval(m, se, confidence, alternative, normalInv) };
}

export interface OneProportionResult extends ZResult {
  pHat: number;
  lowCountWarning: boolean;
}

/** Normal-approximation test of a single proportion. */
export function oneProportion(events: number, trials: number, target: number, alternative: Alternative = "two-sided", confidence = 0.95): OneProportionResult {
  if (!Number.isInteger(events) || !Number.isInteger(trials) || events < 0 || trials <= 0) {
    throw new StatsError("Events and trials must be whole numbers, with at least one trial.");
  }
  if (events > trials) throw new StatsError(`Events (${events}) cannot be more than trials (${trials}).`);
  if (!(target > 0 && target < 1)) throw new StatsError("The target proportion must be between 0 and 1, for example 0.05 for 5%.");
  const pHat = events / trials;
  const z = (pHat - target) / Math.sqrt((target * (1 - target)) / trials);
  const se = Math.sqrt((pHat * (1 - pHat)) / trials);
  const [lo, hi] = interval(pHat, se, confidence, alternative, normalInv);
  return {
    pHat,
    z,
    p: pFromZ(z, alternative),
    ci: [Math.max(0, lo), Math.min(1, hi)],
    lowCountWarning: trials * target < 5 || trials * (1 - target) < 5,
  };
}

export interface OneVarianceResult {
  n: number;
  sd: number;
  variance: number;
  chiSquare: number;
  df: number;
  p: number;
  ciSd: Interval;
}

export function oneVariance(xs: number[], targetSd: number, alternative: Alternative = "two-sided", confidence = 0.95): OneVarianceResult {
  requireCount(xs, 2, "A 1-variance test");
  if (!(targetSd > 0)) throw new StatsError("The target standard deviation must be greater than zero.");
  const n = xs.length;
  const df = n - 1;
  const v = variance(xs);
  const chi = (df * v) / targetSd ** 2;
  const lower = chiSquareSf(chi, df);
  const upper = 1 - lower;
  const p = alternative === "greater" ? lower : alternative === "less" ? upper : Math.min(1, 2 * Math.min(lower, upper));
  const alpha = 1 - confidence;
  const ciVar: Interval =
    alternative === "two-sided"
      ? [(df * v) / chiSquareInv(1 - alpha / 2, df), (df * v) / chiSquareInv(alpha / 2, df)]
      : alternative === "less"
        ? [0, (df * v) / chiSquareInv(alpha, df)]
        : [(df * v) / chiSquareInv(1 - alpha, df), Infinity];
  return { n, sd: Math.sqrt(v), variance: v, chiSquare: chi, df, p, ciSd: [Math.sqrt(ciVar[0]), Math.sqrt(ciVar[1])] };
}

export interface WilcoxonResult {
  n: number;
  nUsed: number;
  median: number;
  w: number;
  z: number;
  p: number;
}

/** Wilcoxon signed-rank test of the median, normal approximation with tie and continuity corrections. */
export function wilcoxonSignedRank(xs: number[], targetMedian: number, alternative: Alternative = "two-sided"): WilcoxonResult {
  requireCount(xs, 1, "A Wilcoxon test");
  const diffs = xs.map((x) => x - targetMedian).filter((d) => d !== 0);
  if (diffs.length < 6) {
    throw new StatsError(`A Wilcoxon test needs at least 6 values that differ from the target; ${diffs.length} do.`);
  }
  const { ranks, tieGroups } = rank(diffs.map(Math.abs));
  let w = 0;
  diffs.forEach((d, i) => {
    if (d > 0) w += ranks[i];
  });
  const n = diffs.length;
  const mu = (n * (n + 1)) / 4;
  const tieAdj = tieGroups.reduce((s, t) => s + (t ** 3 - t), 0) / 48;
  const sigma = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24 - tieAdj);
  const cc = alternative === "greater" ? -0.5 : alternative === "less" ? 0.5 : w > mu ? -0.5 : 0.5;
  const z = (w - mu + cc) / sigma;
  return { n: xs.length, nUsed: n, median: median(xs), w, z, p: pFromZ(z, alternative) };
}

// ---------- Two samples ----------

export interface TwoSampleTResult {
  n1: number;
  n2: number;
  mean1: number;
  mean2: number;
  sd1: number;
  sd2: number;
  difference: number;
  t: number;
  df: number;
  p: number;
  ci: Interval;
  pooledSd?: number;
}

/** Two-sample t-test. With equalVariances false this is Welch's test. */
export function twoSampleT(a: number[], b: number[], equalVariances: boolean, alternative: Alternative = "two-sided", confidence = 0.95): TwoSampleTResult {
  requireCount(a, 2, "Sample 1");
  requireCount(b, 2, "Sample 2");
  const n1 = a.length;
  const n2 = b.length;
  const m1 = mean(a);
  const m2 = mean(b);
  const v1 = variance(a);
  const v2 = variance(b);
  if (v1 === 0 && v2 === 0) throw new StatsError("Both samples have no variation, so a t-test cannot run.");
  let se: number;
  let df: number;
  let pooledSd: number | undefined;
  if (equalVariances) {
    const sp2 = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2);
    pooledSd = Math.sqrt(sp2);
    se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
    df = n1 + n2 - 2;
  } else {
    const q1 = v1 / n1;
    const q2 = v2 / n2;
    se = Math.sqrt(q1 + q2);
    df = (q1 + q2) ** 2 / (q1 ** 2 / (n1 - 1) + q2 ** 2 / (n2 - 1));
  }
  const diff = m1 - m2;
  const t = diff / se;
  return {
    n1, n2, mean1: m1, mean2: m2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2),
    difference: diff, t, df, p: pFromT(t, df, alternative),
    ci: interval(diff, se, confidence, alternative, (p) => tInv(p, df)), pooledSd,
  };
}

export function pairedT(first: number[], second: number[], alternative: Alternative = "two-sided", confidence = 0.95): OneSampleTResult & { meanFirst: number; meanSecond: number } {
  if (first.length !== second.length) {
    throw new StatsError(`Paired data needs the same number of rows in both columns (${first.length} and ${second.length}).`);
  }
  const diffs = first.map((x, i) => x - second[i]);
  return { ...oneSampleT(diffs, 0, alternative, confidence), meanFirst: mean(first), meanSecond: mean(second) };
}

export function twoSampleZ(a: number[], b: number[], alternative: Alternative = "two-sided", confidence = 0.95): ZResult & { mean1: number; mean2: number; difference: number } {
  requireCount(a, 2, "Sample 1");
  requireCount(b, 2, "Sample 2");
  const se = Math.sqrt(variance(a) / a.length + variance(b) / b.length);
  if (se === 0) throw new StatsError("Both samples have no variation, so a z-test cannot run.");
  const diff = mean(a) - mean(b);
  const z = diff / se;
  return { mean1: mean(a), mean2: mean(b), difference: diff, z, p: pFromZ(z, alternative), ci: interval(diff, se, confidence, alternative, normalInv) };
}

export interface TwoProportionsResult extends ZResult {
  p1: number;
  p2: number;
  difference: number;
}

/** Two-proportion z-test: pooled proportion for the test, separate estimates for the interval. */
export function twoProportions(x1: number, n1: number, x2: number, n2: number, alternative: Alternative = "two-sided", confidence = 0.95): TwoProportionsResult {
  for (const [x, n, label] of [[x1, n1, "Sample 1"], [x2, n2, "Sample 2"]] as const) {
    if (!Number.isInteger(x) || !Number.isInteger(n) || x < 0 || n <= 0) {
      throw new StatsError(`${label}: events and trials must be whole numbers, with at least one trial.`);
    }
    if (x > n) throw new StatsError(`${label}: events (${x}) cannot be more than trials (${n}).`);
  }
  const p1 = x1 / n1;
  const p2 = x2 / n2;
  const pooled = (x1 + x2) / (n1 + n2);
  const sePooled = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (sePooled === 0) throw new StatsError("Both samples have 0% or both have 100% events, so there is nothing to compare.");
  const diff = p1 - p2;
  const z = diff / sePooled;
  const seSeparate = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return { p1, p2, difference: diff, z, p: pFromZ(z, alternative), ci: interval(diff, seSeparate, confidence, alternative, normalInv) };
}

export interface FTestResult {
  sd1: number;
  sd2: number;
  ratio: number;
  f: number;
  df1: number;
  df2: number;
  p: number;
  ci: Interval;
}

/** F-test for the ratio of two variances (assumes both samples are normal). */
export function fTest(a: number[], b: number[], alternative: Alternative = "two-sided", confidence = 0.95): FTestResult {
  requireCount(a, 2, "Sample 1");
  requireCount(b, 2, "Sample 2");
  const v1 = variance(a);
  const v2 = variance(b);
  if (v2 === 0) throw new StatsError("Sample 2 has no variation, so the variance ratio is undefined.");
  const f = v1 / v2;
  const df1 = a.length - 1;
  const df2 = b.length - 1;
  const lower = fCdf(f, df1, df2);
  const upper = fSf(f, df1, df2);
  const p = alternative === "greater" ? upper : alternative === "less" ? lower : Math.min(1, 2 * Math.min(lower, upper));
  const alpha = 1 - confidence;
  const ci: Interval =
    alternative === "two-sided"
      ? [f / fInv(1 - alpha / 2, df1, df2), f / fInv(alpha / 2, df1, df2)]
      : alternative === "less"
        ? [0, f / fInv(alpha, df1, df2)]
        : [f / fInv(1 - alpha, df1, df2), Infinity];
  return { sd1: Math.sqrt(v1), sd2: Math.sqrt(v2), ratio: f, f, df1, df2, p, ci };
}

export interface MannWhitneyResult {
  n1: number;
  n2: number;
  median1: number;
  median2: number;
  w: number;
  u: number;
  z: number;
  p: number;
}

export function mannWhitney(a: number[], b: number[], alternative: Alternative = "two-sided"): MannWhitneyResult {
  requireCount(a, 3, "Sample 1");
  requireCount(b, 3, "Sample 2");
  const n1 = a.length;
  const n2 = b.length;
  const { ranks, tieGroups } = rank([...a, ...b]);
  let w = 0;
  for (let i = 0; i < n1; i++) w += ranks[i];
  const u = w - (n1 * (n1 + 1)) / 2;
  const n = n1 + n2;
  const mu = (n1 * n2) / 2;
  const tie = tieGroups.reduce((s, t) => s + (t ** 3 - t), 0);
  const sigma = Math.sqrt(((n1 * n2) / 12) * (n + 1 - tie / (n * (n - 1))));
  if (sigma === 0) throw new StatsError("Every value is the same, so the samples cannot be ranked.");
  const cc = alternative === "greater" ? -0.5 : alternative === "less" ? 0.5 : u > mu ? -0.5 : 0.5;
  const z = (u - mu + cc) / sigma;
  return { n1, n2, median1: median(a), median2: median(b), w, u, z, p: pFromZ(z, alternative) };
}

// ---------- Normality and randomness ----------

export interface AndersonDarlingResult {
  n: number;
  mean: number;
  sd: number;
  a2: number;
  a2Adjusted: number;
  p: number;
}

/** Anderson-Darling normality test; p-value from D'Agostino and Stephens (1986). */
export function andersonDarling(xs: number[]): AndersonDarlingResult {
  requireCount(xs, 8, "An Anderson-Darling test");
  requireSpread(xs, "the column");
  const n = xs.length;
  const m = mean(xs);
  const s = sd(xs);
  const o = sorted(xs);
  const clamp = (p: number) => Math.min(1 - 1e-15, Math.max(1e-15, p));
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const fi = clamp(normalCdf((o[i] - m) / s));
    const fj = clamp(normalCdf((o[n - 1 - i] - m) / s));
    acc += (2 * i + 1) * (Math.log(fi) + Math.log(1 - fj));
  }
  const a2 = -n - acc / n;
  const a = a2 * (1 + 0.75 / n + 2.25 / (n * n));
  let p: number;
  if (a >= 0.6) p = Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a);
  else if (a >= 0.34) p = Math.exp(0.9177 - 4.279 * a - 1.38 * a * a);
  else if (a >= 0.2) p = 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a);
  else p = 1 - Math.exp(-13.436 + 101.14 * a - 223.73 * a * a);
  return { n, mean: m, sd: s, a2, a2Adjusted: a, p: Math.min(1, Math.max(0, p)) };
}

export interface RunsTestResult {
  n: number;
  reference: number;
  above: number;
  below: number;
  runs: number;
  expectedRuns: number;
  z: number;
  p: number;
}

/** Runs test about the mean: too few runs suggests trends or shifts, too many suggests mixing. */
export function runsTest(xs: number[], reference?: number): RunsTestResult {
  requireCount(xs, 10, "A runs test");
  const k = reference ?? mean(xs);
  const signs = xs.map((x) => x > k);
  const above = signs.filter(Boolean).length;
  const below = signs.length - above;
  if (above === 0 || below === 0) {
    throw new StatsError("Every value falls on the same side of the reference, so runs cannot be counted.");
  }
  let runs = 1;
  for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) runs++;
  const n = xs.length;
  const expected = (2 * above * below) / n + 1;
  const varRuns = (2 * above * below * (2 * above * below - n)) / (n * n * (n - 1));
  const z = (runs - expected) / Math.sqrt(varRuns);
  return { n, reference: k, above, below, runs, expectedRuns: expected, z, p: pFromZ(z, "two-sided") };
}

// ---------- Categorical ----------

export interface ChiSquareResult {
  chiSquare: number;
  df: number;
  p: number;
  lowExpected: boolean;
}

export interface CrossTab {
  rowLabels: string[];
  colLabels: string[];
  observed: number[][];
  expected: number[][];
}

export function crossTab(rows: string[], cols: string[]): CrossTab {
  if (rows.length !== cols.length) throw new StatsError("Both columns need the same number of rows.");
  const rowLabels = [...new Set(rows)].sort();
  const colLabels = [...new Set(cols)].sort();
  const observed = rowLabels.map(() => colLabels.map(() => 0));
  rows.forEach((r, i) => {
    observed[rowLabels.indexOf(r)][colLabels.indexOf(cols[i])]++;
  });
  const total = rows.length;
  const rowTotals = observed.map((r) => r.reduce((a, b) => a + b, 0));
  const colTotals = colLabels.map((_, j) => observed.reduce((a, r) => a + r[j], 0));
  const expected = rowTotals.map((rt) => colTotals.map((ct) => (rt * ct) / total));
  return { rowLabels, colLabels, observed, expected };
}

export function chiSquareIndependence(rows: string[], cols: string[]): ChiSquareResult & CrossTab {
  const tab = crossTab(rows, cols);
  if (tab.rowLabels.length < 2 || tab.colLabels.length < 2) {
    throw new StatsError("Each variable needs at least two different categories.");
  }
  let chi = 0;
  let low = 0;
  tab.observed.forEach((r, i) =>
    r.forEach((o, j) => {
      const e = tab.expected[i][j];
      chi += (o - e) ** 2 / e;
      if (e < 5) low++;
    }),
  );
  const df = (tab.rowLabels.length - 1) * (tab.colLabels.length - 1);
  const cells = tab.rowLabels.length * tab.colLabels.length;
  return { ...tab, chiSquare: chi, df, p: chiSquareSf(chi, df), lowExpected: low / cells > 0.2 };
}

export function chiSquareGoodnessOfFit(observed: number[], expectedProportions?: number[]): ChiSquareResult & { expected: number[] } {
  requireCount(observed, 2, "A goodness-of-fit test");
  if (observed.some((o) => o < 0 || !Number.isFinite(o))) throw new StatsError("Observed counts must be zero or more.");
  const total = observed.reduce((a, b) => a + b, 0);
  if (total === 0) throw new StatsError("The observed counts add up to zero.");
  let props = expectedProportions ?? observed.map(() => 1 / observed.length);
  if (props.length !== observed.length) throw new StatsError("Observed and expected columns need the same number of rows.");
  const propTotal = props.reduce((a, b) => a + b, 0);
  if (!(propTotal > 0)) throw new StatsError("The expected values must add up to more than zero.");
  props = props.map((p) => p / propTotal);
  const expected = props.map((p) => p * total);
  let chi = 0;
  expected.forEach((e, i) => {
    if (e === 0) throw new StatsError("An expected count is zero; every category needs an expected share above zero.");
    chi += (observed[i] - e) ** 2 / e;
  });
  const df = observed.length - 1;
  return { expected, chiSquare: chi, df, p: chiSquareSf(chi, df), lowExpected: expected.filter((e) => e < 5).length / expected.length > 0.2 };
}

/** Two-sided Fisher's exact test on a 2×2 table [[a, b], [c, d]]. */
export function fisherExact(a: number, b: number, c: number, d: number): { p: number; oddsRatio: number } {
  const n = a + b + c + d;
  const r1 = a + b;
  const c1 = a + c;
  const logP = (x: number) =>
    lnFactorial(r1) + lnFactorial(n - r1) + lnFactorial(c1) + lnFactorial(n - c1) -
    lnFactorial(n) - lnFactorial(x) - lnFactorial(r1 - x) - lnFactorial(c1 - x) - lnFactorial(n - r1 - c1 + x);
  const observed = logP(a);
  let p = 0;
  for (let x = Math.max(0, r1 + c1 - n); x <= Math.min(r1, c1); x++) {
    const lp = logP(x);
    if (lp <= observed + 1e-7) p += Math.exp(lp);
  }
  return { p: Math.min(1, p), oddsRatio: b * c === 0 ? Infinity : (a * d) / (b * c) };
}

// ---------- Equal-variance and median tests for several groups ----------

export interface Group {
  name: string;
  values: number[];
}

/** Brown-Forsythe version of Levene's test (deviations from the group median). */
export function leveneTest(groups: Group[]): { f: number; df1: number; df2: number; p: number } {
  if (groups.length < 2) throw new StatsError("Levene's test needs at least two groups.");
  const dev = groups.map((g) => {
    requireCount(g.values, 2, `Group ${g.name}`);
    const med = median(g.values);
    return g.values.map((x) => Math.abs(x - med));
  });
  const all = dev.flat();
  const grand = mean(all);
  const k = dev.length;
  const n = all.length;
  let ssb = 0;
  let ssw = 0;
  dev.forEach((d) => {
    const m = mean(d);
    ssb += d.length * (m - grand) ** 2;
    d.forEach((x) => (ssw += (x - m) ** 2));
  });
  if (ssw === 0) throw new StatsError("No variation within the groups, so Levene's test cannot run.");
  const f = ssb / (k - 1) / (ssw / (n - k));
  return { f, df1: k - 1, df2: n - k, p: fSf(f, k - 1, n - k) };
}

export function bartlettTest(groups: Group[]): { statistic: number; df: number; p: number } {
  if (groups.length < 2) throw new StatsError("Bartlett's test needs at least two groups.");
  const k = groups.length;
  let n = 0;
  let pooledNum = 0;
  let sumLog = 0;
  let sumInv = 0;
  for (const g of groups) {
    requireCount(g.values, 2, `Group ${g.name}`);
    const v = variance(g.values);
    if (v === 0) throw new StatsError(`Group ${g.name} has no variation, so Bartlett's test cannot run. Try Levene's test.`);
    const df = g.values.length - 1;
    n += g.values.length;
    pooledNum += df * v;
    sumLog += df * Math.log(v);
    sumInv += 1 / df;
  }
  const sp2 = pooledNum / (n - k);
  const t = ((n - k) * Math.log(sp2) - sumLog) / (1 + (sumInv - 1 / (n - k)) / (3 * (k - 1)));
  return { statistic: t, df: k - 1, p: chiSquareSf(t, k - 1) };
}

export function moodsMedian(groups: Group[]): ChiSquareResult & { grandMedian: number; above: number[]; atOrBelow: number[] } {
  if (groups.length < 2) throw new StatsError("Mood's median test needs at least two groups.");
  const grand = median(groups.flatMap((g) => g.values));
  const above = groups.map((g) => g.values.filter((x) => x > grand).length);
  const atOrBelow = groups.map((g, i) => g.values.length - above[i]);
  const total = above.reduce((a, b) => a + b, 0) + atOrBelow.reduce((a, b) => a + b, 0);
  const totalAbove = above.reduce((a, b) => a + b, 0);
  if (totalAbove === 0 || totalAbove === total) throw new StatsError("Every value is on the same side of the overall median.");
  let chi = 0;
  let low = 0;
  groups.forEach((g, i) => {
    const eA = (g.values.length * totalAbove) / total;
    const eB = g.values.length - eA;
    chi += (above[i] - eA) ** 2 / eA + (atOrBelow[i] - eB) ** 2 / eB;
    if (eA < 5) low++;
    if (eB < 5) low++;
  });
  const df = groups.length - 1;
  return { grandMedian: grand, above, atOrBelow, chiSquare: chi, df, p: chiSquareSf(chi, df), lowExpected: low / (2 * groups.length) > 0.2 };
}

/** Confidence intervals for the mean and standard deviation of one column. */
export function confidenceIntervals(xs: number[], confidence = 0.95): { mean: Interval; sd: Interval; n: number; m: number; s: number } {
  const s = summarize(xs, confidence);
  const df = s.n - 1;
  const alpha = 1 - confidence;
  const sdLo = Math.sqrt((df * s.variance) / chiSquareInv(1 - alpha / 2, df));
  const sdHi = Math.sqrt((df * s.variance) / chiSquareInv(alpha / 2, df));
  return { mean: s.ciMean, sd: [sdLo, sdHi], n: s.n, m: s.mean, s: s.sd };
}

import { mean, median, rank, variance } from "./descriptive";
import { chiSquareSf, fSf, tInv } from "./distributions";
import { requireCount, StatsError } from "./errors";
import { ols } from "./regression";
import type { Group } from "./tests";

export interface AnovaRow {
  source: string;
  df: number;
  ss: number;
  ms: number;
  f?: number;
  p?: number;
}

export interface GroupSummary {
  name: string;
  n: number;
  mean: number;
  sd: number;
  ci: [number, number];
}

export interface OneWayResult {
  table: AnovaRow[];
  groups: GroupSummary[];
  f: number;
  p: number;
  rSquared: number;
  pooledSd: number;
}

function checkGroups(groups: Group[], minPerGroup: number, test: string): void {
  if (groups.length < 2) throw new StatsError(`${test} needs at least two groups.`);
  groups.forEach((g) => requireCount(g.values, minPerGroup, `Group ${g.name}`));
}

export function oneWayAnova(groups: Group[], confidence = 0.95): OneWayResult {
  checkGroups(groups, 2, "A one-way ANOVA");
  const all = groups.flatMap((g) => g.values);
  const grand = mean(all);
  const k = groups.length;
  const n = all.length;
  let ssb = 0;
  let ssw = 0;
  for (const g of groups) {
    const m = mean(g.values);
    ssb += g.values.length * (m - grand) ** 2;
    for (const x of g.values) ssw += (x - m) ** 2;
  }
  const dfb = k - 1;
  const dfw = n - k;
  if (ssw === 0) throw new StatsError("There is no variation inside any group, so the F-test is undefined.");
  const msb = ssb / dfb;
  const msw = ssw / dfw;
  const f = msb / msw;
  const p = fSf(f, dfb, dfw);
  const pooledSd = Math.sqrt(msw);
  const tc = tInv(1 - (1 - confidence) / 2, dfw);
  return {
    f, p, pooledSd, rSquared: ssb / (ssb + ssw),
    table: [
      { source: "Factor", df: dfb, ss: ssb, ms: msb, f, p },
      { source: "Error", df: dfw, ss: ssw, ms: msw },
      { source: "Total", df: n - 1, ss: ssb + ssw, ms: (ssb + ssw) / (n - 1) },
    ],
    groups: groups.map((g) => {
      const m = mean(g.values);
      const half = (tc * pooledSd) / Math.sqrt(g.values.length);
      return { name: g.name, n: g.values.length, mean: m, sd: Math.sqrt(variance(g.values)), ci: [m - half, m + half] };
    }),
  };
}

/** Welch's ANOVA: compares means without assuming equal variances. */
export function welchAnova(groups: Group[]): { f: number; df1: number; df2: number; p: number } {
  checkGroups(groups, 2, "Welch's ANOVA");
  const k = groups.length;
  const stats = groups.map((g) => {
    const v = variance(g.values);
    if (v === 0) throw new StatsError(`Group ${g.name} has no variation, so Welch's ANOVA cannot weight it.`);
    return { n: g.values.length, m: mean(g.values), w: g.values.length / v };
  });
  const wSum = stats.reduce((s, g) => s + g.w, 0);
  const mw = stats.reduce((s, g) => s + g.w * g.m, 0) / wSum;
  const a = stats.reduce((s, g) => s + g.w * (g.m - mw) ** 2, 0) / (k - 1);
  const lambda = stats.reduce((s, g) => s + (1 - g.w / wSum) ** 2 / (g.n - 1), 0);
  const b = 1 + ((2 * (k - 2)) / (k * k - 1)) * lambda;
  const f = a / b;
  const df1 = k - 1;
  const df2 = (k * k - 1) / (3 * lambda);
  return { f, df1, df2, p: fSf(f, df1, df2) };
}

export function kruskalWallis(groups: Group[]): { h: number; df: number; p: number; medians: number[]; meanRanks: number[] } {
  checkGroups(groups, 1, "A Kruskal-Wallis test");
  const all = groups.flatMap((g) => g.values);
  const n = all.length;
  const { ranks, tieGroups } = rank(all);
  let offset = 0;
  let h = 0;
  const meanRanks: number[] = [];
  for (const g of groups) {
    const r = ranks.slice(offset, offset + g.values.length);
    offset += g.values.length;
    const rs = r.reduce((a, b) => a + b, 0);
    meanRanks.push(rs / g.values.length);
    h += (rs * rs) / g.values.length;
  }
  h = (12 / (n * (n + 1))) * h - 3 * (n + 1);
  const tieCorrection = 1 - tieGroups.reduce((s, t) => s + (t ** 3 - t), 0) / (n ** 3 - n);
  if (tieCorrection === 0) throw new StatsError("Every value is the same, so the groups cannot be ranked.");
  h /= tieCorrection;
  const df = groups.length - 1;
  return { h, df, p: chiSquareSf(h, df), medians: groups.map((g) => median(g.values)), meanRanks };
}

/** Rows are blocks, columns are treatments. Rows with any missing value must be removed first. */
export function friedman(matrix: number[][], treatmentNames: string[]): { s: number; df: number; p: number; rankSums: number[]; medians: number[] } {
  const n = matrix.length;
  const k = treatmentNames.length;
  if (k < 2) throw new StatsError("Friedman's test needs at least two treatment columns.");
  if (n < 2) throw new StatsError("Friedman's test needs at least two complete rows (blocks).");
  const rankSums = new Array(k).fill(0);
  let tieSum = 0;
  for (const row of matrix) {
    const { ranks, tieGroups } = rank(row);
    ranks.forEach((r, j) => (rankSums[j] += r));
    tieSum += tieGroups.reduce((s, t) => s + (t ** 3 - t), 0);
  }
  let s = (12 / (n * k * (k + 1))) * rankSums.reduce((a, r) => a + r * r, 0) - 3 * n * (k + 1);
  const correction = 1 - tieSum / (n * k * (k * k - 1));
  if (correction > 0) s /= correction;
  const df = k - 1;
  return { s, df, p: chiSquareSf(s, df), rankSums, medians: treatmentNames.map((_, j) => median(matrix.map((r) => r[j]))) };
}

/** Two-way ANOVA without replication: rows are blocks, columns are treatments. */
export function randomizedBlockAnova(matrix: number[][]): AnovaRow[] {
  const b = matrix.length;
  const t = matrix[0]?.length ?? 0;
  if (t < 2 || b < 2) throw new StatsError("A randomized block ANOVA needs at least two treatment columns and two complete rows.");
  const grand = mean(matrix.flat());
  const rowMeans = matrix.map((r) => mean(r));
  const colMeans = matrix[0].map((_, j) => mean(matrix.map((r) => r[j])));
  const ssTreat = b * colMeans.reduce((s, m) => s + (m - grand) ** 2, 0);
  const ssBlock = t * rowMeans.reduce((s, m) => s + (m - grand) ** 2, 0);
  const ssTotal = matrix.flat().reduce((s, x) => s + (x - grand) ** 2, 0);
  const ssError = ssTotal - ssTreat - ssBlock;
  const dfT = t - 1;
  const dfB = b - 1;
  const dfE = dfT * dfB;
  const msE = ssError / dfE;
  if (!(msE > 0)) throw new StatsError("There is no leftover variation, so the F-tests are undefined.");
  return [
    { source: "Treatment", df: dfT, ss: ssTreat, ms: ssTreat / dfT, f: ssTreat / dfT / msE, p: fSf(ssTreat / dfT / msE, dfT, dfE) },
    { source: "Block", df: dfB, ss: ssBlock, ms: ssBlock / dfB, f: ssBlock / dfB / msE, p: fSf(ssBlock / dfB / msE, dfB, dfE) },
    { source: "Error", df: dfE, ss: ssError, ms: msE },
    { source: "Total", df: b * t - 1, ss: ssTotal, ms: ssTotal / (b * t - 1) },
  ];
}

/** Effect (sum-to-zero) coding: one column per level except the last. */
function effectColumns(labels: string[], levels: string[]): number[][] {
  const last = levels[levels.length - 1];
  return labels.map((l) => levels.slice(0, -1).map((lev) => (l === lev ? 1 : l === last ? -1 : 0)));
}

export interface TwoWayResult {
  table: AnovaRow[];
  interactionIncluded: boolean;
  cellMeans: { a: string; b: string; mean: number; n: number }[];
  levelsA: string[];
  levelsB: string[];
  rSquared: number;
}

/**
 * Two-way ANOVA via regression with effect coding, so unbalanced data gets
 * adjusted (Type III) sums of squares. The interaction is fitted only when
 * every cell has at least two observations.
 */
export function twoWayAnova(y: number[], a: string[], b: string[], nameA: string, nameB: string): TwoWayResult {
  requireCount(y, 4, "A two-way ANOVA");
  const levelsA = [...new Set(a)].sort();
  const levelsB = [...new Set(b)].sort();
  if (levelsA.length < 2 || levelsB.length < 2) throw new StatsError("Each factor needs at least two levels.");
  const cellMeans: TwoWayResult["cellMeans"] = [];
  let allCellsReplicated = true;
  for (const la of levelsA) {
    for (const lb of levelsB) {
      const vals = y.filter((_, i) => a[i] === la && b[i] === lb);
      if (vals.length < 2) allCellsReplicated = false;
      if (vals.length > 0) cellMeans.push({ a: la, b: lb, mean: mean(vals), n: vals.length });
    }
  }
  const ca = effectColumns(a, levelsA);
  const cb = effectColumns(b, levelsB);
  const cab = ca.map((rowA, i) => rowA.flatMap((va) => cb[i].map((vb) => va * vb)));
  const interaction = allCellsReplicated;
  const build = (useA: boolean, useB: boolean, useAB: boolean) =>
    y.map((_, i) => [1, ...(useA ? ca[i] : []), ...(useB ? cb[i] : []), ...(useAB && interaction ? cab[i] : [])]);

  const full = ols(build(true, true, true), y);
  const dfE = full.dfError;
  const msE = full.mse;
  const adjusted = (label: string, df: number, reduced: number[][]): AnovaRow => {
    const ss = Math.max(0, ols(reduced, y).sse - full.sse);
    const ms = ss / df;
    const f = msE > 0 ? ms / msE : NaN;
    return { source: label, df, ss, ms, f, p: Number.isFinite(f) ? fSf(f, df, dfE) : NaN };
  };
  const dfA = levelsA.length - 1;
  const dfB = levelsB.length - 1;
  const table: AnovaRow[] = [adjusted(nameA, dfA, build(false, true, true)), adjusted(nameB, dfB, build(true, false, true))];
  if (interaction) table.push(adjusted(`${nameA} × ${nameB}`, dfA * dfB, build(true, true, false)));
  table.push({ source: "Error", df: dfE, ss: full.sse, ms: msE });
  table.push({ source: "Total", df: y.length - 1, ss: full.sst, ms: full.sst / (y.length - 1) });
  return { table, interactionIncluded: interaction, cellMeans, levelsA, levelsB, rSquared: full.rSquared };
}

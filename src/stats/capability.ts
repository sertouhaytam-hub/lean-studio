import { mean, sd } from "./descriptive";
import { chiSquareInv, normalCdf, normalInv } from "./distributions";
import { requireCount, StatsError } from "./errors";
import { d2 } from "./spc";

export interface SpecLimits {
  lsl?: number;
  usl?: number;
  target?: number;
}

export interface Ppm {
  below: number;
  above: number;
  total: number;
}

export interface CapabilityResult {
  n: number;
  mean: number;
  sdWithin: number;
  sdOverall: number;
  spec: SpecLimits;
  cp?: number;
  cpl?: number;
  cpu?: number;
  cpk: number;
  pp?: number;
  ppl?: number;
  ppu?: number;
  ppk: number;
  cpm?: number;
  observed: Ppm;
  expectedWithin: Ppm;
  expectedOverall: Ppm;
}

function checkSpec(spec: SpecLimits) {
  if (spec.lsl === undefined && spec.usl === undefined) {
    throw new StatsError("Enter at least one spec limit (LSL or USL).");
  }
  if (spec.lsl !== undefined && spec.usl !== undefined && spec.lsl >= spec.usl) {
    throw new StatsError(`The lower spec limit (${spec.lsl}) must be below the upper spec limit (${spec.usl}).`);
  }
}

function expectedPpm(m: number, s: number, spec: SpecLimits): Ppm {
  const below = spec.lsl !== undefined ? normalCdf((spec.lsl - m) / s) * 1e6 : 0;
  const above = spec.usl !== undefined ? (1 - normalCdf((spec.usl - m) / s)) * 1e6 : 0;
  return { below, above, total: below + above };
}

function indices(m: number, s: number, spec: SpecLimits) {
  const lower = spec.lsl !== undefined ? (m - spec.lsl) / (3 * s) : undefined;
  const upper = spec.usl !== undefined ? (spec.usl - m) / (3 * s) : undefined;
  const both = spec.lsl !== undefined && spec.usl !== undefined ? (spec.usl - spec.lsl) / (6 * s) : undefined;
  const k = Math.min(lower ?? Infinity, upper ?? Infinity);
  return { both, lower, upper, k };
}

/**
 * Normal capability for individual values. Within-subgroup sigma comes from the
 * average moving range (MR-bar / d2), overall sigma from the sample standard deviation.
 */
export function normalCapability(xs: number[], spec: SpecLimits): CapabilityResult {
  checkSpec(spec);
  requireCount(xs, 5, "A capability study");
  const n = xs.length;
  const m = mean(xs);
  const overall = sd(xs);
  const mrBar = mean(xs.slice(1).map((x, i) => Math.abs(x - xs[i])));
  const within = mrBar / d2(2);
  if (!(within > 0) || !(overall > 0)) throw new StatsError("The data has no variation, so capability cannot be estimated.");
  const w = indices(m, within, spec);
  const o = indices(m, overall, spec);
  const below = spec.lsl !== undefined ? xs.filter((x) => x < spec.lsl!).length : 0;
  const above = spec.usl !== undefined ? xs.filter((x) => x > spec.usl!).length : 0;
  let cpm: number | undefined;
  if (spec.target !== undefined && spec.lsl !== undefined && spec.usl !== undefined) {
    cpm = (spec.usl - spec.lsl) / (6 * Math.sqrt(overall ** 2 + (m - spec.target) ** 2));
  }
  return {
    n, mean: m, sdWithin: within, sdOverall: overall, spec,
    cp: w.both, cpl: w.lower, cpu: w.upper, cpk: w.k,
    pp: o.both, ppl: o.lower, ppu: o.upper, ppk: o.k, cpm,
    observed: { below: (below / n) * 1e6, above: (above / n) * 1e6, total: ((below + above) / n) * 1e6 },
    expectedWithin: expectedPpm(m, within, spec),
    expectedOverall: expectedPpm(m, overall, spec),
  };
}

export interface BinomialCapabilityResult {
  pBar: number;
  ci: [number, number];
  ppm: number;
  processZ: number;
  totalDefectives: number;
  totalUnits: number;
  rates: number[];
}

/** Capability for pass/fail data. The interval is the Wilson score interval. */
export function binomialCapability(defectives: number[], sizes: number[], confidence = 0.95): BinomialCapabilityResult {
  if (defectives.length !== sizes.length) throw new StatsError("Defectives and sample sizes need the same number of rows.");
  requireCount(defectives, 2, "Binomial capability");
  defectives.forEach((d, i) => {
    if (d < 0 || sizes[i] <= 0 || d > sizes[i]) throw new StatsError(`Row ${i + 1}: defectives must be between 0 and the sample size.`);
  });
  const x = defectives.reduce((a, b) => a + b, 0);
  const n = sizes.reduce((a, b) => a + b, 0);
  const p = x / n;
  const z = normalInv(1 - (1 - confidence) / 2);
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return {
    pBar: p, ci: [Math.max(0, centre - half), Math.min(1, centre + half)], ppm: p * 1e6,
    processZ: normalInv(1 - p), totalDefectives: x, totalUnits: n, rates: defectives.map((d, i) => d / sizes[i]),
  };
}

export interface PoissonCapabilityResult {
  dpu: number;
  ci: [number, number];
  minDpu: number;
  maxDpu: number;
  totalDefects: number;
  totalUnits: number;
}

/** Capability for defect counts; exact Poisson interval for the mean defects per unit. */
export function poissonCapability(defects: number[], units: number[], confidence = 0.95): PoissonCapabilityResult {
  if (defects.length !== units.length) throw new StatsError("Defects and units need the same number of rows.");
  requireCount(defects, 2, "Poisson capability");
  defects.forEach((d, i) => {
    if (d < 0 || !(units[i] > 0)) throw new StatsError(`Row ${i + 1}: defects must be zero or more and units above zero.`);
  });
  const c = defects.reduce((a, b) => a + b, 0);
  const n = units.reduce((a, b) => a + b, 0);
  const alpha = 1 - confidence;
  const lo = c === 0 ? 0 : chiSquareInv(alpha / 2, 2 * c) / (2 * n);
  const hi = chiSquareInv(1 - alpha / 2, 2 * c + 2) / (2 * n);
  const rates = defects.map((d, i) => d / units[i]);
  return { dpu: c / n, ci: [lo, hi], minDpu: Math.min(...rates), maxDpu: Math.max(...rates), totalDefects: c, totalUnits: n };
}

export interface SigmaLevelResult {
  dpu: number;
  dpo: number;
  dpmo: number;
  yield: number;
  /** Long-term sigma level including the conventional 1.5 sigma shift; null when no defects were seen. */
  sigmaLevel: number | null;
}

export function sigmaLevel(defects: number, units: number, opportunitiesPerUnit: number): SigmaLevelResult {
  if (!(units > 0)) throw new StatsError("Units must be greater than zero.");
  if (!(opportunitiesPerUnit > 0)) throw new StatsError("Opportunities per unit must be greater than zero.");
  if (!(defects >= 0)) throw new StatsError("Defects must be zero or more.");
  const opportunities = units * opportunitiesPerUnit;
  if (defects > opportunities) {
    throw new StatsError(`There are more defects (${defects}) than opportunities (${opportunities}). Check the units and opportunities per unit.`);
  }
  const dpo = defects / opportunities;
  return {
    dpu: defects / units, dpo, dpmo: dpo * 1e6, yield: 1 - dpo,
    sigmaLevel: dpo === 0 ? null : dpo === 1 ? normalInv(1e-12) + 1.5 : normalInv(1 - dpo) + 1.5,
  };
}

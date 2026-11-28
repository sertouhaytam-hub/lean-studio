/** Two-level full factorial designs: generate the run sheet, then estimate effects. */
import { median } from "./descriptive";
import { pFromT } from "./distributions";
import { StatsError } from "./errors";
import { ols } from "./regression";

export interface DesignRun {
  stdOrder: number;
  runOrder: number;
  replicate: number;
  /** −1 (low) or +1 (high) for each factor. */
  coded: number[];
}

/** Small seeded generator so a randomized run order can be reproduced. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fullFactorial(factorCount: number, replicates: number, randomize: boolean, seed = 1): DesignRun[] {
  if (!Number.isInteger(factorCount) || factorCount < 2 || factorCount > 6) {
    throw new StatsError("A full factorial here supports 2 to 6 factors.");
  }
  if (!Number.isInteger(replicates) || replicates < 1 || replicates > 10) {
    throw new StatsError("Replicates must be a whole number from 1 to 10.");
  }
  const base = 2 ** factorCount;
  const runs: DesignRun[] = [];
  for (let r = 0; r < replicates; r++) {
    for (let i = 0; i < base; i++) {
      runs.push({
        stdOrder: r * base + i + 1,
        runOrder: 0,
        replicate: r + 1,
        coded: Array.from({ length: factorCount }, (_, j) => ((i >> j) & 1 ? 1 : -1)),
      });
    }
  }
  const order = runs.map((_, i) => i);
  if (randomize) {
    const rand = seededRandom(seed);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  order.forEach((runIndex, position) => (runs[runIndex].runOrder = position + 1));
  return runs;
}

export interface EffectRow {
  term: string;
  effect: number;
  coefficient: number;
  se?: number;
  t?: number;
  p?: number;
}

export interface FactorialAnalysis {
  effects: EffectRow[];
  method: "regression" | "lenth";
  pse?: number;
  rSquared?: number;
}

/**
 * Estimates main effects and interactions. With replicates the model is fitted
 * by least squares; a single replicate is saturated, so significance comes from
 * Lenth's pseudo standard error.
 */
export function analyzeFactorial(runs: DesignRun[], responses: number[], factorLetters: string[]): FactorialAnalysis {
  if (responses.length !== runs.length) throw new StatsError("Enter a response for every run before analyzing.");
  if (responses.some((r) => !Number.isFinite(r))) throw new StatsError("Every response must be a number. Fill in the empty runs first.");
  const k = factorLetters.length;
  const subsets: number[][] = [];
  for (let mask = 1; mask < 2 ** k; mask++) {
    subsets.push(factorLetters.map((_, j) => j).filter((j) => (mask >> j) & 1));
  }
  subsets.sort((a, b) => a.length - b.length || a.join().localeCompare(b.join()));
  const names = subsets.map((s) => s.map((j) => factorLetters[j]).join(""));
  const x = runs.map((r) => [1, ...subsets.map((s) => s.reduce((p, j) => p * r.coded[j], 1))]);

  if (runs.length > subsets.length + 1) {
    const fit = ols(x, responses);
    const effects = names.map((term, i) => ({
      term, coefficient: fit.coefficients[i + 1], effect: 2 * fit.coefficients[i + 1],
      se: fit.se[i + 1], t: fit.t[i + 1], p: fit.p[i + 1],
    }));
    return { effects: effects.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)), method: "regression", rSquared: fit.rSquared };
  }

  // Saturated design: solve exactly (orthogonal columns), then Lenth's method.
  const n = runs.length;
  const coefs = subsets.map((_, i) => x.reduce((s, row, r) => s + row[i + 1] * responses[r], 0) / n);
  const abs = coefs.map(Math.abs);
  const s0 = 1.5 * median(abs);
  const trimmed = abs.filter((c) => c < 2.5 * s0);
  const pse = 1.5 * (trimmed.length ? median(trimmed) : s0);
  const df = coefs.length / 3;
  const effects = names.map((term, i) => {
    const t = pse > 0 ? coefs[i] / pse : NaN;
    return { term, coefficient: coefs[i], effect: 2 * coefs[i], se: pse, t, p: Number.isFinite(t) ? pFromT(t, df, "two-sided") : NaN };
  });
  return { effects: effects.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect)), method: "lenth", pse: 2 * pse };
}

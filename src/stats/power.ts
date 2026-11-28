/** Sample-size planning for t-tests and proportion tests. */
import { Alternative, normalInv, tInv } from "./distributions";
import { StatsError } from "./errors";

function checkCommon(alpha: number, power: number) {
  if (!(alpha > 0 && alpha < 0.5)) throw new StatsError("Significance level must be between 0 and 0.5, for example 0.05.");
  if (!(power > 0.5 && power < 1)) throw new StatsError("Power must be between 0.5 and 1, for example 0.8 or 0.9.");
}

/**
 * Sample size for a 1-sample (samples = 1, also paired) or 2-sample t-test.
 * Iterates the t-based formula until n is stable; this matches exact
 * noncentral-t answers to within one unit. Returns n per group.
 */
export function sampleSizeMeans(difference: number, sigma: number, alpha: number, power: number, samples: 1 | 2, alternative: Alternative): number {
  checkCommon(alpha, power);
  if (!(Math.abs(difference) > 0)) throw new StatsError("The difference to detect must not be zero.");
  if (!(sigma > 0)) throw new StatsError("The standard deviation must be greater than zero.");
  const a = alternative === "two-sided" ? alpha / 2 : alpha;
  const factor = samples === 2 ? 2 : 1;
  const ratio = (sigma / Math.abs(difference)) ** 2;
  let n = Math.max(2, Math.ceil(factor * ratio * (normalInv(1 - a) + normalInv(power)) ** 2));
  for (let i = 0; i < 50; i++) {
    const df = samples === 2 ? 2 * (n - 1) : n - 1;
    const next = Math.max(2, Math.ceil(factor * ratio * (tInv(1 - a, df) + tInv(power, df)) ** 2));
    if (next === n) break;
    n = next;
  }
  return n;
}

/** Sample size per group to detect p1 vs p2 (two proportions) or p1 vs a target p0 (one proportion). */
export function sampleSizeProportions(p1: number, p2: number, alpha: number, power: number, samples: 1 | 2, alternative: Alternative): number {
  checkCommon(alpha, power);
  for (const p of [p1, p2]) {
    if (!(p > 0 && p < 1)) throw new StatsError("Proportions must be between 0 and 1, for example 0.064 for 6.4%.");
  }
  if (p1 === p2) throw new StatsError("The two proportions must differ.");
  const za = normalInv(1 - (alternative === "two-sided" ? alpha / 2 : alpha));
  const zb = normalInv(power);
  if (samples === 1) {
    return Math.ceil(((za * Math.sqrt(p2 * (1 - p2)) + zb * Math.sqrt(p1 * (1 - p1))) / (p1 - p2)) ** 2);
  }
  const pBar = (p1 + p2) / 2;
  const top = za * Math.sqrt(2 * pBar * (1 - pBar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil((top / (p1 - p2)) ** 2);
}

/**
 * Reference values come from published tables and R's built-in datasets
 * (sleep, PlantGrowth, warpbreaks), plus the figures in the design.
 */
import { describe, expect, it } from "vitest";
import { chiSquareInv, fInv, lnGamma, normalCdf, normalInv, tInv } from "./distributions";
import { describe as summarize, quantileSorted } from "./descriptive";
import {
  andersonDarling, bartlettTest, chiSquareIndependence, fisherExact, leveneTest, mannWhitney,
  oneSampleT, pairedT, twoProportions, twoSampleT, wilcoxonSignedRank,
} from "./tests";
import { kruskalWallis, oneWayAnova, twoWayAnova } from "./anova";
import { multipleRegression, pearson } from "./regression";
import { c4, d2, individualsChart, pChart, applyRules, npChart } from "./spc";
import { normalCapability, sigmaLevel } from "./capability";
import { singleMovingAverage, holtWinters } from "./forecast";
import { analyzeFactorial, fullFactorial } from "./doe";
import { sampleSizeMeans } from "./power";
import { StatsError } from "./errors";
import { sampleDataset } from "../data/sample";
import { numbers, numericCells } from "../data/dataset";

const SLEEP_1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0];
const SLEEP_2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4];
const PLANT = [
  { name: "ctrl", values: [4.17, 5.58, 5.18, 6.11, 4.5, 4.61, 5.17, 4.53, 5.33, 5.14] },
  { name: "trt1", values: [4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69] },
  { name: "trt2", values: [6.31, 5.12, 5.54, 5.5, 5.37, 5.29, 4.92, 6.15, 5.8, 5.26] },
];

describe("distributions", () => {
  it("matches standard table values", () => {
    expect(normalCdf(1.959963985)).toBeCloseTo(0.975, 9);
    expect(normalInv(0.95)).toBeCloseTo(1.644853627, 8);
    expect(tInv(0.975, 10)).toBeCloseTo(2.228138852, 6);
    expect(tInv(0.975, 5)).toBeCloseTo(2.570581836, 6);
    expect(chiSquareInv(0.95, 1)).toBeCloseTo(3.841458821, 6);
    expect(chiSquareInv(0.95, 10)).toBeCloseTo(18.30703805, 5);
    expect(fInv(0.95, 1, 10)).toBeCloseTo(4.964602701, 5);
    expect(fInv(0.95, 3, 20)).toBeCloseTo(3.098391212, 5);
    expect(lnGamma(5)).toBeCloseTo(Math.log(24), 10);
  });
});

describe("descriptive statistics", () => {
  it("uses the (n + 1)p quartile rule", () => {
    const s = summarize([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s.mean).toBe(5);
    expect(s.sd).toBeCloseTo(2.13809, 5);
    expect(s.q1).toBe(4);
    expect(s.q3).toBe(6.5);
    expect(quantileSorted([1, 2, 3], 0.5)).toBe(2);
  });
  it("refuses columns that are too short", () => {
    expect(() => summarize([1])).toThrow(StatsError);
  });
});

describe("t-tests (R sleep data)", () => {
  it("Welch two-sample", () => {
    const r = twoSampleT(SLEEP_1, SLEEP_2, false);
    expect(r.t).toBeCloseTo(-1.8608, 4);
    expect(r.df).toBeCloseTo(17.776, 3);
    expect(r.p).toBeCloseTo(0.07939, 4);
    expect(r.ci[0]).toBeCloseTo(-3.3654832, 5);
  });
  it("pooled two-sample", () => {
    const r = twoSampleT(SLEEP_1, SLEEP_2, true);
    expect(r.df).toBe(18);
    expect(r.p).toBeCloseTo(0.07919, 4);
  });
  it("paired", () => {
    const r = pairedT(SLEEP_1, SLEEP_2);
    expect(r.t).toBeCloseTo(-4.0621, 4);
    expect(r.p).toBeCloseTo(0.002833, 5);
  });
  it("one-sample rejects constant data", () => {
    expect(() => oneSampleT([3, 3, 3], 2)).toThrow(/same/);
  });
});

describe("nonparametric tests (R sleep data)", () => {
  it("Mann-Whitney with tie and continuity corrections", () => {
    const r = mannWhitney(SLEEP_1, SLEEP_2);
    expect(r.u).toBeCloseTo(25.5, 6);
    expect(r.p).toBeCloseTo(0.06933, 4);
  });
  it("Wilcoxon signed-rank on paired differences", () => {
    const diffs = SLEEP_1.map((x, i) => x - SLEEP_2[i]);
    const r = wilcoxonSignedRank(diffs, 0);
    expect(r.w).toBe(0);
    expect(r.p).toBeCloseTo(0.009091, 5);
  });
});

describe("ANOVA and equal-variance tests (R PlantGrowth)", () => {
  it("one-way ANOVA", () => {
    const r = oneWayAnova(PLANT);
    expect(r.f).toBeCloseTo(4.846, 3);
    expect(r.p).toBeCloseTo(0.01591, 4);
    expect(r.table[0].ss).toBeCloseTo(3.76634, 4);
  });
  it("Kruskal-Wallis", () => {
    const r = kruskalWallis(PLANT);
    expect(r.h).toBeCloseTo(7.9882, 3);
    expect(r.p).toBeCloseTo(0.01842, 4);
  });
  it("Bartlett and Levene (median-centred)", () => {
    expect(bartlettTest(PLANT).statistic).toBeCloseTo(2.8786, 3);
    expect(leveneTest(PLANT).f).toBeCloseTo(1.1192, 3);
  });
});

describe("two-way ANOVA (R warpbreaks)", () => {
  const cells: [string, string, number[]][] = [
    ["A", "L", [26, 30, 54, 25, 70, 52, 51, 26, 67]],
    ["A", "M", [18, 21, 29, 17, 12, 18, 35, 30, 36]],
    ["A", "H", [36, 21, 24, 18, 10, 43, 28, 15, 26]],
    ["B", "L", [27, 14, 29, 19, 29, 31, 41, 20, 44]],
    ["B", "M", [42, 26, 19, 16, 39, 28, 21, 39, 29]],
    ["B", "H", [20, 21, 24, 17, 13, 15, 15, 16, 28]],
  ];
  const y = cells.flatMap((c) => c[2]);
  const wool = cells.flatMap((c) => c[2].map(() => c[0]));
  const tension = cells.flatMap((c) => c[2].map(() => c[1]));
  it("matches aov(breaks ~ wool * tension)", () => {
    const r = twoWayAnova(y, wool, tension, "wool", "tension");
    expect(r.interactionIncluded).toBe(true);
    expect(r.table[0].f).toBeCloseTo(3.765, 3);
    expect(r.table[1].f).toBeCloseTo(8.498, 3);
    expect(r.table[1].p).toBeCloseTo(0.000693, 5);
    expect(r.table[2].p).toBeCloseTo(0.021044, 5);
  });
});

describe("categorical tests", () => {
  it("Fisher's exact test (tea tasting)", () => {
    expect(fisherExact(3, 1, 1, 3).p).toBeCloseTo(0.4857, 4);
  });
  it("chi-square independence (Agresti party by gender)", () => {
    const counts = [[762, 327, 468], [484, 239, 477]];
    const rows: string[] = [];
    const cols: string[] = [];
    counts.forEach((r, i) => r.forEach((c, j) => {
      for (let k = 0; k < c; k++) {
        rows.push(i === 0 ? "F" : "M");
        cols.push(["Dem", "Ind", "Rep"][j]);
      }
    }));
    const r = chiSquareIndependence(rows, cols);
    expect(r.chiSquare).toBeCloseTo(30.07, 2);
    expect(r.df).toBe(2);
  });
  it("two proportions reproduce the design's channel comparison", () => {
    const r = twoProportions(120, 1773, 109, 1811);
    expect(r.z).toBeCloseTo(0.92, 2);
    expect(r.p).toBeCloseTo(0.359, 3);
  });
  it("rejects events above trials", () => {
    expect(() => twoProportions(12, 10, 1, 10)).toThrow(/more than trials/);
  });
});

describe("regression", () => {
  it("simple fit", () => {
    const r = multipleRegression("y", [2, 4, 5, 4, 5], [{ name: "x", values: [1, 2, 3, 4, 5] }]);
    expect(r.coefficients[0]).toBeCloseTo(2.2, 10);
    expect(r.coefficients[1]).toBeCloseTo(0.6, 10);
    expect(r.rSquared).toBeCloseTo(0.6, 10);
    expect(pearson([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]).r).toBeCloseTo(0.774597, 6);
  });
  it("explains collinear predictors", () => {
    const x = [1, 2, 3, 4, 5, 6];
    expect(() => multipleRegression("y", [1, 3, 2, 5, 4, 6], [{ name: "a", values: x }, { name: "b", values: x.map((v) => 2 * v) }])).toThrow(/collinear/);
  });
});

describe("control charts", () => {
  it("has the standard constants", () => {
    expect(d2(5)).toBe(2.326);
    expect(c4(2)).toBeCloseTo(0.7979, 4);
    expect(c4(5)).toBeCloseTo(0.94, 4);
  });
  it("P chart on the sample data centres at 229 / 3,584", () => {
    const ds = sampleDataset();
    const r = pChart(numericCells(ds, "Defects"), numericCells(ds, "Sample_Size"));
    expect(r.stages[0].params.center).toBeCloseTo(229 / 3584, 10);
    expect(r.series[0].flags).toHaveLength(0);
  });
  it("NP chart refuses varying sample sizes and points to the P chart", () => {
    const ds = sampleDataset();
    expect(() => npChart(numericCells(ds, "Defects"), numericCells(ds, "Sample_Size"))).toThrow(/P chart/);
  });
  it("I-MR flags a point beyond 3 sigma and recalculates limits per stage", () => {
    const values = [10, 11, 10, 9, 10, 11, 10, 30, 10, 9];
    const r = individualsChart(values);
    expect(r.series[0].flags.some((f) => f.index === 7 && f.rules.includes(1))).toBe(true);
    const staged = individualsChart([...values, 20, 21, 20, 19, 20], undefined, [...values.map(() => "Before"), ...Array(5).fill("After")]);
    expect(staged.stages).toHaveLength(2);
    expect(staged.stages[1].params.mean).toBe(20);
  });
  it("rule 4 fires on 8 points on one side", () => {
    const z = [0.5, 0.2, 0.3, 0.1, 0.4, 0.6, 0.2, 0.3];
    expect(applyRules(z, z, [false, false, false, true]).get(7)).toEqual([4]);
  });
});

describe("capability and sigma level", () => {
  it("reproduces the design's sigma level", () => {
    const r = sigmaLevel(229, 3584, 1);
    expect(Math.round(r.dpmo)).toBe(63895);
    expect(r.sigmaLevel!).toBeCloseTo(3.02, 2);
  });
  it("handles zero defects without an infinite sigma", () => {
    expect(sigmaLevel(0, 100, 1).sigmaLevel).toBeNull();
  });
  it("needs at least one spec limit in the right order", () => {
    expect(() => normalCapability([1, 2, 3, 4, 5, 6], {})).toThrow(/spec limit/);
    expect(() => normalCapability([1, 2, 3, 4, 5, 6], { lsl: 5, usl: 2 })).toThrow(/below/);
  });
});

describe("normality", () => {
  it("accepts the sample defect rates as normal, as in the design", () => {
    const r = andersonDarling(numbers(sampleDataset(), "Defect_Rate"));
    expect(r.p).toBeGreaterThan(0.05);
  });
  it("rejects strongly skewed data", () => {
    const skewed = Array.from({ length: 40 }, (_, i) => Math.exp(i / 6));
    expect(andersonDarling(skewed).p).toBeLessThan(0.01);
  });
});

describe("forecasting", () => {
  it("moving average forecasts the mean of the last window", () => {
    const r = singleMovingAverage([1, 2, 3, 4, 5, 6], 3, 2);
    expect(r.fitted[3]).toBe(2);
    expect(r.forecast).toEqual([5, 5]);
  });
  it("Holt-Winters needs two full seasons", () => {
    expect(() => holtWinters([1, 2, 3, 4, 5], 4, "additive")).toThrow(/needs at least 9/);
  });
});

describe("design of experiments", () => {
  it("recovers known effects from a replicated 2^3 design", () => {
    const runs = fullFactorial(3, 2, true, 7);
    expect(runs).toHaveLength(16);
    const y = runs.map((r, i) => 10 + 3 * r.coded[0] - 1 * r.coded[1] + 0.5 * r.coded[0] * r.coded[2] + (i % 2 ? 0.01 : -0.01));
    const a = analyzeFactorial(runs, y, ["A", "B", "C"]);
    expect(a.method).toBe("regression");
    expect(a.effects[0].term).toBe("A");
    expect(a.effects[0].effect).toBeCloseTo(6, 1);
    expect(a.effects.find((e) => e.term === "AC")!.effect).toBeCloseTo(1, 1);
  });
});

describe("sample size", () => {
  it("matches exact noncentral-t answers", () => {
    expect(sampleSizeMeans(1, 1, 0.05, 0.8, 1, "two-sided")).toBe(10);
    expect(sampleSizeMeans(1, 1, 0.05, 0.8, 2, "two-sided")).toBe(17);
  });
});

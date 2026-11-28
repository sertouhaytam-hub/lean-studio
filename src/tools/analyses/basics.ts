/** Descriptive statistics, distribution graphs, normality and randomness checks. */
import { boxStats, describe, histogramBins, median, sorted } from "../../stats/descriptive";
import { normalInv } from "../../stats/distributions";
import { StatsError } from "../../stats/errors";
import { andersonDarling, confidenceIntervals, runsTest } from "../../stats/tests";
import { numericCells, textCells } from "../../data/dataset";
import { fixed, int, interval, looksLikeRate, num, pct, pText, pValue } from "../../lib/format";
import { analysis, CONFIDENCE, numericColumn, textColumn } from "../define";
import { columnTotal } from "../inputs";
import type { Report } from "../types";

const RATE_FIRST = ["Defect_Rate", "Store_C", "Store_A", "Sales"];

function formatter(name: string, values: number[]): (x: number) => string {
  return looksLikeRate(name, values) ? (x) => pct(x) : (x) => num(x);
}

export const descriptiveStats = analysis("desc", [numericColumn("variable", "Variable", RATE_FIRST), CONFIDENCE], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const conf = inp.confidence();
  const s = describe(xs, conf);
  const f = formatter(name, xs);
  const missing = numericCells(inp.dataset, name).length - xs.length;
  return {
    subtitle: `Variable: ${name}`,
    headline: `Mean ${f(s.mean)}, SD ${f(s.sd)}, N = ${s.n}`,
    stats: [
      { label: "N", value: int(s.n) },
      { label: "Mean", value: f(s.mean) },
      { label: "StDev", value: f(s.sd) },
      { label: "Median", value: f(s.median) },
      { label: "Skewness", value: fixed(s.skewness, 2) },
      { label: "Minimum", value: f(s.min) },
      { label: "Q1", value: f(s.q1) },
      { label: "Q3", value: f(s.q3) },
      { label: "Maximum", value: f(s.max) },
      { label: `${Math.round(conf * 100)}% CI for mean`, value: interval(s.ciMean, f) },
    ],
    tables: [{
      caption: "All statistics",
      columns: ["Statistic", "Value"],
      rows: [
        ["N missing", int(missing)], ["SE of mean", f(s.se)], ["Variance", num(s.variance)],
        ["Range", f(s.range)], ["IQR", f(s.iqr)], ["Kurtosis", fixed(s.kurtosis, 2)],
      ],
    }],
    columnsUsed: [name],
  };
});

export const runChart = analysis("runchart", [numericColumn("variable", "Variable", RATE_FIRST)], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const med = median(xs);
  const r = runsTest(xs, med);
  const f = formatter(name, xs);
  // Fewer runs than expected means clustering; more means mixing.
  const pCluster = r.z < 0 ? r.p / 2 : 1 - r.p / 2;
  const pMix = 1 - pCluster;
  const percent = looksLikeRate(name, xs);
  return {
    subtitle: `Variable: ${name}`,
    headline: `${r.runs} runs about the median (${num(r.expectedRuns, 3)} expected)`,
    stats: [
      { label: "Median", value: f(med) },
      { label: "Runs observed", value: int(r.runs) },
      { label: "Runs expected", value: num(r.expectedRuns, 3) },
      { label: "p for clustering", value: pValue(pCluster), tone: pCluster < 0.05 ? "warn" : undefined },
      { label: "p for mixtures", value: pValue(pMix), tone: pMix < 0.05 ? "warn" : undefined },
    ],
    charts: [{
      kind: "line", title: `Run chart of ${name}`, percent,
      xLabels: xs.map((_, i) => String(i + 1)), xTitle: "Observation",
      series: [{ name, values: xs }], refLines: [{ value: med, label: `Median ${f(med)}` }],
    }],
    reading:
      pCluster < 0.05 ? "Fewer runs than chance would give: points cluster together, which suggests shifts or batches over time."
      : pMix < 0.05 ? "More runs than chance would give: values alternate too often, which suggests two mixed streams (shifts, machines or operators)."
      : "The number of runs is consistent with random variation, so there is no sign of clustering or mixing over time.",
    columnsUsed: [name],
  };
});

export const paretoChart = analysis(
  "pareto",
  [textColumn("category", "Defect type", ["Defect_Type", "Region", "Channel"]), { ...numericColumn("count", "Count (optional)", ["Defects", "Count"]), optional: true, help: "Leave empty to count how often each category appears." }],
  (inp) => {
    const cat = inp.column("category");
    const countCol = inp.optColumn("count");
    const labels = textCells(inp.dataset, cat);
    const counts = countCol ? numericCells(inp.dataset, countCol) : null;
    const totals = new Map<string, number>();
    labels.forEach((l, i) => {
      if (l === null) return;
      const c = counts ? counts[i] : 1;
      if (c === null) return;
      if (c < 0) throw new StatsError(`Counts must be zero or more; row ${i + 1} has ${c}.`);
      totals.set(l, (totals.get(l) ?? 0) + c);
    });
    if (totals.size < 2) throw new StatsError("A Pareto chart needs at least two categories.");
    const items = [...totals.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
    const grand = items.reduce((s, i) => s + i.count, 0);
    if (grand === 0) throw new StatsError("Every count is zero, so there is nothing to rank.");
    let cum = 0;
    let vital = 0;
    const rows = items.map((i) => {
      const before = cum;
      cum += i.count;
      if (before / grand < 0.8) vital++;
      return [i.label, num(i.count), pct(i.count / grand, 1), pct(cum / grand, 1)];
    });
    const top = items.slice(0, vital).map((i) => i.label);
    return {
      subtitle: countCol ? `${countCol} by ${cat}` : `Frequency of ${cat}`,
      headline: `${top.join(", ")} make up ${pct(items.slice(0, vital).reduce((s, i) => s + i.count, 0) / grand, 0)} of the total`,
      charts: [{ kind: "pareto", title: `Pareto chart of ${cat}`, items }],
      reading: `${vital} of ${items.length} categories (${top.join(", ")}) account for about 80% of the total. Start with ${top[0]}.`,
      tables: [{ columns: ["Category", "Count", "Percent", "Cumulative"], rows }],
      columnsUsed: countCol ? [cat, countCol] : [cat],
    };
  },
);

export const costOfPoorQuality = analysis(
  "copq",
  [
    { key: "perYear", label: "Defects per year", type: "number", min: 0, help: "Prefilled from the Defects column, scaled to 12 rows (months).", defaultFrom: (ds) => {
      const total = columnTotal(ds, "Defects");
      const rows = numericCells(ds, "Defects").filter((v) => v !== null).length;
      return total !== undefined && rows > 0 ? Math.round((total / rows) * 12) : undefined;
    } },
    { key: "cost", label: "Cost per defect", type: "number", min: 0, placeholder: "e.g. 85" },
    { key: "goal", label: "Defects per year at goal (optional)", type: "number", optional: true, min: 0 },
  ],
  (inp) => {
    const perYear = inp.num("perYear");
    const cost = inp.num("cost");
    const goal = inp.optNum("goal");
    const copq = perYear * cost;
    const stats = [
      { label: "Defects per year", value: num(perYear) },
      { label: "Cost per defect", value: num(cost) },
      { label: "Cost of poor quality per year", value: int(copq) },
    ];
    if (goal !== undefined) {
      if (goal > perYear) throw new StatsError("The goal is higher than today's defects per year. Enter a lower number of defects.");
      stats.push({ label: "Yearly savings at goal", value: int((perYear - goal) * cost) });
    }
    return {
      headline: `About ${int(copq)} per year`,
      stats,
      reading: goal !== undefined
        ? `Reaching ${num(goal)} defects a year would save about ${int((perYear - goal) * cost)} a year. Use this as the business case in the charter.`
        : "Add a goal to see the yearly savings, then copy the figure into the charter's business case.",
      notes: ["Counts only the direct cost per defect. Add rework time, scrap, returns and lost orders to the cost per defect if you track them."],
      columnsUsed: [],
    };
  },
  { needsData: false },
);

export const graphicalSummary = analysis("gsummary", [numericColumn("variable", "Variable", RATE_FIRST), CONFIDENCE], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const conf = inp.confidence();
  const s = describe(xs, conf);
  const ad = andersonDarling(xs);
  const ci = confidenceIntervals(xs, conf);
  const f = formatter(name, xs);
  const percent = looksLikeRate(name, xs);
  const level = `${Math.round(conf * 100)}%`;
  return {
    subtitle: `Variable: ${name}`,
    headline: `Anderson-Darling ${pText(ad.p)}; mean ${f(s.mean)}, SD ${f(s.sd)}`,
    charts: [{ kind: "histogram", title: `Histogram of ${name}`, bins: histogramBins(xs), normal: { mean: s.mean, sd: s.sd, n: s.n }, percent }],
    stats: [
      { label: "Anderson-Darling A²", value: fixed(ad.a2, 3) },
      { label: "p-value", value: pValue(ad.p), tone: ad.p < 0.05 ? "warn" : undefined },
      { label: "Mean", value: f(s.mean) },
      { label: "StDev", value: f(s.sd) },
      { label: `${level} CI for mean`, value: interval(s.ciMean, f) },
      { label: `${level} CI for StDev`, value: interval(ci.sd, f) },
    ],
    reading: ad.p >= 0.05
      ? `${pText(ad.p)} is above 0.05, so ${name} is consistent with a normal distribution. Normal-based tests are safe to use.`
      : `${pText(ad.p)} is below 0.05, so ${name} is probably not normal. Prefer nonparametric tests, or try a transformation before using normal-based capability.`,
    tables: [{
      caption: "Summary",
      columns: ["N", "Minimum", "Q1", "Median", "Q3", "Maximum", "Skewness", "Kurtosis"],
      rows: [[int(s.n), f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max), fixed(s.skewness, 2), fixed(s.kurtosis, 2)]],
    }],
    columnsUsed: [name],
  };
});

export const histogram = analysis("histogram", [numericColumn("variable", "Variable", RATE_FIRST)], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const s = describe(xs);
  const f = formatter(name, xs);
  return {
    subtitle: `Variable: ${name}`,
    headline: `${s.n} values from ${f(s.min)} to ${f(s.max)}`,
    charts: [{ kind: "histogram", title: `Histogram of ${name}`, bins: histogramBins(xs), normal: { mean: s.mean, sd: s.sd, n: s.n }, percent: looksLikeRate(name, xs) }],
    stats: [
      { label: "N", value: int(s.n) },
      { label: "Mean", value: f(s.mean) },
      { label: "StDev", value: f(s.sd) },
      { label: "Skewness", value: fixed(s.skewness, 2) },
    ],
    notes: ["The curve is a normal distribution with the same mean and standard deviation, for comparison."],
    columnsUsed: [name],
  };
});

export const boxplot = analysis(
  "boxplot",
  [{ key: "data", label: "Data", type: "groups", minGroups: 1, prefer: { layout: "columns", columns: ["Store_A", "Store_B", "Store_C"] } }],
  (inp) => {
    const { groups, columnsUsed, label } = inp.groups("data");
    const boxes = groups.map((g) => ({ name: g.name, ...boxStats(g.values) }));
    const outliers = boxes.reduce((s, b) => s + b.outliers.length, 0);
    return {
      subtitle: label,
      headline: `${groups.length} group${groups.length === 1 ? "" : "s"}, ${outliers} outlier${outliers === 1 ? "" : "s"}`,
      charts: [{ kind: "box", title: `Boxplot of ${label}`, groups: boxes }],
      tables: [{
        columns: ["Group", "N", "Q1", "Median", "Q3", "IQR", "Outliers"],
        rows: boxes.map((b) => [b.name, int(b.n), num(b.q1), num(b.median), num(b.q3), num(b.q3 - b.q1), int(b.outliers.length)]),
      }],
      notes: ["Whiskers reach the furthest point within 1.5 × IQR of the box; points beyond are drawn as outliers."],
      columnsUsed,
    };
  },
);

export const probabilityPlot = analysis("probplot", [numericColumn("variable", "Variable", RATE_FIRST)], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const ad = andersonDarling(xs);
  const o = sorted(xs);
  const n = o.length;
  // Benard's median-rank approximation for plotting positions.
  const points = o.map((y, i) => ({ x: normalInv((i + 1 - 0.3) / (n + 0.4)), y }));
  return {
    subtitle: `Variable: ${name}`,
    headline: `Anderson-Darling ${pText(ad.p)}`,
    charts: [{ kind: "scatter", title: `Normal probability plot of ${name}`, xLabel: "Normal score (z)", yLabel: name, points, line: { slope: ad.sd, intercept: ad.mean } }],
    stats: [
      { label: "Mean", value: num(ad.mean) },
      { label: "StDev", value: num(ad.sd) },
      { label: "N", value: int(n) },
      { label: "AD p-value", value: pValue(ad.p), tone: ad.p < 0.05 ? "warn" : undefined },
    ],
    reading: ad.p >= 0.05
      ? "Points follow the straight line closely, consistent with normal data."
      : "Points bend away from the line, so the data is probably not normal. Look at the tails: curving up at the right means a long right tail.",
    columnsUsed: [name],
  };
});

export const andersonDarlingTest = analysis("adtest", [numericColumn("variable", "Variable", RATE_FIRST)], (inp) => {
  const name = inp.column("variable");
  const r = andersonDarling(inp.values("variable"));
  return {
    subtitle: `Variable: ${name}`,
    headline: `A² = ${fixed(r.a2, 3)}, ${pText(r.p)}`,
    stats: [
      { label: "N", value: int(r.n) },
      { label: "A²", value: fixed(r.a2, 3) },
      { label: "Adjusted A²", value: fixed(r.a2Adjusted, 3) },
      { label: "p-value", value: pValue(r.p), tone: r.p < 0.05 ? "warn" : undefined },
    ],
    reading: r.p >= 0.05 ? "No evidence against normality at the 0.05 level." : "The data departs from a normal distribution at the 0.05 level.",
    columnsUsed: [name],
  };
});

export const runsTestTool = analysis(
  "runstest",
  [numericColumn("variable", "Variable", RATE_FIRST), { key: "reference", label: "Reference value (optional)", type: "number", optional: true, help: "Leave empty to count runs above and below the mean." }],
  (inp) => {
    const name = inp.column("variable");
    const r = runsTest(inp.values("variable"), inp.optNum("reference"));
    return {
      subtitle: `Variable: ${name}`,
      headline: `${r.runs} runs, ${pText(r.p)}`,
      stats: [
        { label: "Runs observed", value: int(r.runs) },
        { label: "Runs expected", value: num(r.expectedRuns, 3) },
        { label: "Above / below", value: `${r.above} / ${r.below}` },
        { label: "p-value", value: pValue(r.p), tone: r.p < 0.05 ? "warn" : undefined },
      ],
      reading: r.p >= 0.05
        ? "The order of the data looks random: no sign of trends, cycles or mixing."
        : r.runs < r.expectedRuns ? "Too few runs: the data clusters, suggesting trends or shifts over time." : "Too many runs: the data alternates more than chance, suggesting mixed sources.",
      notes: [`Reference value: ${num(r.reference)}. Values equal to it count as below.`],
      columnsUsed: [name],
    };
  },
);

export const confidenceIntervalTool = analysis("ci", [numericColumn("variable", "Variable", RATE_FIRST), CONFIDENCE], (inp) => {
  const name = inp.column("variable");
  const xs = inp.values("variable");
  const conf = inp.confidence();
  const r = confidenceIntervals(xs, conf);
  const f = formatter(name, xs);
  const level = `${Math.round(conf * 100)}%`;
  return {
    subtitle: `Variable: ${name}`,
    headline: `Mean ${f(r.m)}, ${level} CI ${interval(r.mean, f)}`,
    stats: [
      { label: "N", value: int(r.n) },
      { label: "Mean", value: f(r.m) },
      { label: `${level} CI for mean`, value: interval(r.mean, f) },
      { label: "StDev", value: f(r.s) },
      { label: `${level} CI for StDev`, value: interval(r.sd, f) },
    ],
    notes: ["The mean interval uses the t distribution; the standard deviation interval assumes normal data."],
    columnsUsed: [name],
  };
});

export type { Report };

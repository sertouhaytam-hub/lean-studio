/** One-sample, two-sample, proportion, variance, nonparametric and categorical tests, plus sample size. */
import {
  bartlettTest, chiSquareGoodnessOfFit, chiSquareIndependence, fisherExact, fTest, leveneTest, mannWhitney, moodsMedian,
  oneProportion, oneSampleT, oneSampleZ, oneVariance, pairedT, twoProportions, twoSampleT, twoSampleZ, wilcoxonSignedRank,
} from "../../stats/tests";
import { boxStats, mean, median } from "../../stats/descriptive";
import { sampleSizeMeans, sampleSizeProportions } from "../../stats/power";
import { StatsError } from "../../stats/errors";
import { completeRows, numericCells, textCells } from "../../data/dataset";
import { fixed, int, interval, num, pct, pText, pValue } from "../../lib/format";
import { alternative, ALTERNATIVE, analysis, CONFIDENCE, numericColumn, textColumn } from "../define";
import { columnTotal, Inputs } from "../inputs";
import type { GroupsValue, InputSpec, Report } from "../types";

const level = (c: number) => `${Math.round(c * 1000) / 10}%`;

function decision(p: number, yes: string, no: string): string {
  return p < 0.05 ? `${pText(p)} is below 0.05: ${yes}` : `${pText(p)} is above 0.05: ${no}`;
}

// ---------- One sample ----------

export const oneSampleTTool = analysis(
  "t1",
  [numericColumn("variable", "Variable", ["Store_C", "Defect_Rate"]), { key: "target", label: "Target mean", type: "number" }, ALTERNATIVE, CONFIDENCE],
  (inp) => {
    const name = inp.column("variable");
    const target = inp.num("target");
    const conf = inp.confidence();
    const r = oneSampleT(inp.values("variable"), target, inp.alternative(), conf);
    return {
      subtitle: `${name} versus a target of ${num(target)}`,
      headline: `Mean ${num(r.mean)} vs target ${num(target)}, ${pText(r.p)}`,
      stats: [
        { label: "N", value: int(r.n) }, { label: "Mean", value: num(r.mean) }, { label: "StDev", value: num(r.sd) },
        { label: "t", value: fixed(r.t, 2) }, { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for mean`, value: interval(r.ci) },
      ],
      reading: decision(r.p, `the mean differs from ${num(target)}.`, `the data does not show the mean differs from ${num(target)}.`),
      notes: [`Degrees of freedom: ${r.df}. Assumes roughly normal data, or 20 or more values.`],
      columnsUsed: [name],
    };
  },
);

export const oneSampleZTool = analysis(
  "z1",
  [numericColumn("variable", "Variable", ["Store_C"]), { key: "target", label: "Target mean", type: "number" }, { key: "sigma", label: "Known sigma", type: "number", min: 0 }, ALTERNATIVE, CONFIDENCE],
  (inp) => {
    const name = inp.column("variable");
    const target = inp.num("target");
    const conf = inp.confidence();
    const r = oneSampleZ(inp.values("variable"), target, inp.num("sigma"), inp.alternative(), conf);
    return {
      subtitle: `${name} versus a target of ${num(target)}`,
      headline: `Mean ${num(r.mean)}, z = ${fixed(r.z, 2)}, ${pText(r.p)}`,
      stats: [
        { label: "N", value: int(r.n) }, { label: "Mean", value: num(r.mean) }, { label: "z", value: fixed(r.z, 2) },
        { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for mean`, value: interval(r.ci) },
      ],
      reading: decision(r.p, `the mean differs from ${num(target)}.`, `the data does not show the mean differs from ${num(target)}.`),
      columnsUsed: [name],
    };
  },
);

export const oneProportionTool = analysis(
  "prop1",
  [
    { key: "events", label: "Events (defectives)", type: "number", integer: true, min: 0, defaultFrom: (ds) => columnTotal(ds, "Defects", "Defectives") },
    { key: "trials", label: "Trials (units)", type: "number", integer: true, min: 1, defaultFrom: (ds) => columnTotal(ds, "Sample_Size", "Units") },
    { key: "target", label: "Target proportion", type: "number", min: 0, max: 1, placeholder: "e.g. 0.05", help: "As a fraction: 0.05 means 5%." },
    ALTERNATIVE, CONFIDENCE,
  ],
  (inp) => {
    const target = inp.num("target");
    const conf = inp.confidence();
    const r = oneProportion(inp.num("events"), inp.num("trials"), target, inp.alternative(), conf);
    return {
      headline: `${pct(r.pHat)} vs target ${pct(target)}, ${pText(r.p)}`,
      stats: [
        { label: "Sample proportion", value: pct(r.pHat) }, { label: "Target", value: pct(target) },
        { label: "z", value: fixed(r.z, 2) }, { label: "p-value", value: pValue(r.p) },
        { label: `${level(conf)} CI`, value: interval(r.ci, (x) => pct(x)) },
      ],
      reading: decision(r.p, `the defect rate differs from ${pct(target)}.`, `the data does not show the rate differs from ${pct(target)}.`),
      notes: ["Uses the normal approximation to the binomial.", ...(r.lowCountWarning ? ["Fewer than 5 expected events or non-events: the normal approximation may be poor. Collect more units."] : [])],
      columnsUsed: [],
    };
  },
  { needsData: false },
);

export const oneVarianceTool = analysis(
  "var1",
  [numericColumn("variable", "Variable", ["Store_C"]), { key: "targetSd", label: "Target standard deviation", type: "number", min: 0 }, ALTERNATIVE, CONFIDENCE],
  (inp) => {
    const name = inp.column("variable");
    const target = inp.num("targetSd");
    const conf = inp.confidence();
    const r = oneVariance(inp.values("variable"), target, inp.alternative(), conf);
    return {
      subtitle: `${name} versus a target SD of ${num(target)}`,
      headline: `SD ${num(r.sd)} vs target ${num(target)}, ${pText(r.p)}`,
      stats: [
        { label: "N", value: int(r.n) }, { label: "StDev", value: num(r.sd) }, { label: "Chi-square", value: fixed(r.chiSquare, 2) },
        { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for StDev`, value: interval(r.ciSd) },
      ],
      reading: decision(r.p, `the spread differs from the target.`, `the data does not show the spread differs from the target.`),
      notes: ["The chi-square test is sensitive to non-normal data. Check normality first."],
      columnsUsed: [name],
    };
  },
);

export const oneSampleWilcoxonTool = analysis(
  "wilcoxon1",
  [numericColumn("variable", "Variable", ["Store_C"]), { key: "target", label: "Target median", type: "number" }, ALTERNATIVE],
  (inp) => {
    const name = inp.column("variable");
    const target = inp.num("target");
    const r = wilcoxonSignedRank(inp.values("variable"), target, inp.alternative());
    return {
      subtitle: `${name} versus a target median of ${num(target)}`,
      headline: `Median ${num(r.median)} vs target ${num(target)}, ${pText(r.p)}`,
      stats: [
        { label: "N used", value: `${r.nUsed} of ${r.n}` }, { label: "Median", value: num(r.median) },
        { label: "Wilcoxon W", value: num(r.w) }, { label: "p-value", value: pValue(r.p) },
      ],
      reading: decision(r.p, `the median differs from ${num(target)}.`, `the data does not show the median differs from ${num(target)}.`),
      notes: ["Values equal to the target are left out. Uses the normal approximation with tie and continuity corrections."],
      columnsUsed: [name],
    };
  },
);

// ---------- Two samples ----------

interface PairLabels {
  alt: { two: string; less: string; greater: string };
  prefer: GroupsValue;
}

const GENERAL: PairLabels = {
  alt: { two: "Not equal", less: "First is less than second", greater: "First is greater than second" },
  prefer: { layout: "columns", columns: ["Store_A", "Store_C"] },
};

const BEFORE_AFTER: PairLabels = {
  alt: { two: "Before and after differ", less: "Before is lower than after", greater: "Before is higher than after (a drop)" },
  prefer: { layout: "stacked", response: "Defect_Rate", group: "Stage" },
};

function groupsInput(labels: PairLabels, label = "Samples"): InputSpec {
  return { key: "data", label, type: "groups", minGroups: 2, maxGroups: 2, prefer: labels.prefer, help: "Two columns, or one data column plus a column naming the two groups." };
}

function boxChart(groups: { name: string; values: number[] }[], title: string) {
  return { kind: "box" as const, title, groups: groups.map((g) => ({ name: g.name, ...boxStats(g.values) })) };
}

function makeTwoSampleT(id: string, equal: boolean, labels: PairLabels) {
  return analysis(id, [groupsInput(labels), alternative(labels.alt), CONFIDENCE], (inp) => {
    const { groups, columnsUsed, label } = inp.groups("data");
    const [a, b] = groups;
    const conf = inp.confidence();
    const r = twoSampleT(a.values, b.values, equal, inp.alternative(), conf);
    return {
      subtitle: `${label}. Difference = ${a.name} − ${b.name}`,
      headline: `${a.name} ${num(r.mean1)} vs ${b.name} ${num(r.mean2)}, ${pText(r.p)}`,
      stats: [
        { label: `Mean, ${a.name} (n ${r.n1})`, value: num(r.mean1) }, { label: `Mean, ${b.name} (n ${r.n2})`, value: num(r.mean2) },
        { label: "Difference", value: num(r.difference) }, { label: "t", value: fixed(r.t, 2) },
        { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for difference`, value: interval(r.ci) },
      ],
      charts: [boxChart(groups, `Boxplot of ${label}`)],
      reading: decision(r.p, `the means of ${a.name} and ${b.name} differ.`, `the gap between ${a.name} and ${b.name} is within what chance alone would produce.`),
      notes: [equal ? `Pooled StDev ${num(r.pooledSd ?? NaN)}, ${r.df} degrees of freedom. Assumes equal variances; use Welch's t if the F-test says they differ.` : `Welch's test does not assume equal variances (${fixed(r.df, 1)} degrees of freedom).`],
      columnsUsed,
    };
  });
}

export const twoSampleTTool = makeTwoSampleT("t2", true, GENERAL);
export const welchTTool = makeTwoSampleT("welch", false, GENERAL);
export const twoSampleTBeforeAfter = makeTwoSampleT("t2ba", false, BEFORE_AFTER);

export const twoSampleZTool = analysis("z2", [groupsInput(GENERAL), alternative(GENERAL.alt), CONFIDENCE], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const [a, b] = groups;
  const conf = inp.confidence();
  const r = twoSampleZ(a.values, b.values, inp.alternative(), conf);
  return {
    subtitle: `${label}. Difference = ${a.name} − ${b.name}`,
    headline: `Difference ${num(r.difference)}, z = ${fixed(r.z, 2)}, ${pText(r.p)}`,
    stats: [
      { label: `Mean, ${a.name}`, value: num(r.mean1) }, { label: `Mean, ${b.name}`, value: num(r.mean2) },
      { label: "z", value: fixed(r.z, 2) }, { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for difference`, value: interval(r.ci) },
    ],
    reading: decision(r.p, "the means differ.", "the data does not show the means differ."),
    notes: ["Uses the sample standard deviations, which is reasonable when each sample has 30 or more values."],
    columnsUsed,
  };
});

function makeTwoProportions(id: string, names: [string, string], labels: PairLabels) {
  const inputs: InputSpec[] = [
    { key: "name1", label: "First sample name", type: "text", default: names[0] },
    { key: "e1", label: "Events, first sample", type: "number", integer: true, min: 0 },
    { key: "n1", label: "Trials, first sample", type: "number", integer: true, min: 1 },
    { key: "name2", label: "Second sample name", type: "text", default: names[1] },
    { key: "e2", label: "Events, second sample", type: "number", integer: true, min: 0 },
    { key: "n2", label: "Trials, second sample", type: "number", integer: true, min: 1 },
    alternative(labels.alt), CONFIDENCE,
  ];
  return analysis(id, inputs, (inp) => {
    const n1 = inp.text("name1") || names[0];
    const n2 = inp.text("name2") || names[1];
    const conf = inp.confidence();
    const r = twoProportions(inp.num("e1"), inp.num("n1"), inp.num("e2"), inp.num("n2"), inp.alternative(), conf);
    return {
      subtitle: `Difference = ${n1} − ${n2}`,
      headline: `${n1} ${pct(r.p1)} vs ${n2} ${pct(r.p2)}, ${pText(r.p)}`,
      stats: [
        { label: `${n1} (${int(inp.num("e1"))} of ${int(inp.num("n1"))})`, value: pct(r.p1) },
        { label: `${n2} (${int(inp.num("e2"))} of ${int(inp.num("n2"))})`, value: pct(r.p2) },
        { label: "z", value: fixed(r.z, 2) }, { label: "p-value", value: pValue(r.p) },
        { label: `${level(conf)} CI for difference`, value: interval(r.ci, (x) => pct(x)) },
      ],
      reading: decision(r.p, `the rates of ${n1} and ${n2} differ.`, `the gap between ${n1} and ${n2} is not significant. It is within what chance alone would produce.`),
      notes: ["The test uses the pooled proportion; the interval uses separate estimates."],
      columnsUsed: [],
    };
  }, { needsData: false });
}

export const twoProportionsTool = makeTwoProportions("prop2", ["Sample 1", "Sample 2"], GENERAL);
export const twoProportionsBeforeAfter = makeTwoProportions("prop2ba", ["Before", "After"], BEFORE_AFTER);

function makeFTest(id: string, labels: PairLabels) {
  return analysis(id, [groupsInput(labels), alternative(labels.alt), CONFIDENCE], (inp) => {
    const { groups, columnsUsed, label } = inp.groups("data");
    const [a, b] = groups;
    const conf = inp.confidence();
    const r = fTest(a.values, b.values, inp.alternative(), conf);
    return {
      subtitle: `${label}. Ratio = ${a.name} / ${b.name}`,
      headline: `Variance ratio ${fixed(r.ratio, 2)}, ${pText(r.p)}`,
      stats: [
        { label: `StDev, ${a.name}`, value: num(r.sd1) }, { label: `StDev, ${b.name}`, value: num(r.sd2) },
        { label: "Variance ratio (F)", value: fixed(r.f, 2) }, { label: "p-value", value: pValue(r.p) },
        { label: `${level(conf)} CI for ratio`, value: interval(r.ci, (x) => fixed(x, 2)) },
      ],
      charts: [boxChart(groups, `Boxplot of ${label}`)],
      reading: decision(r.p, `the spread differs, and ${r.ratio > 1 ? a.name : b.name}'s variance is ${fixed(Math.max(r.ratio, 1 / r.ratio), 1)} times ${r.ratio > 1 ? b.name : a.name}'s.`, "the data does not show the spread differs."),
      notes: [`Degrees of freedom ${r.df1} and ${r.df2}. The F-test assumes normal data; use Levene's test when it is not.`],
      columnsUsed,
    };
  });
}

export const fTestTool = makeFTest("ftest", GENERAL);
export const fTestBeforeAfter = makeFTest("f2ba", BEFORE_AFTER);

export const mannWhitneyTool = analysis("mannwhitney", [groupsInput(GENERAL), alternative(GENERAL.alt)], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const [a, b] = groups;
  const r = mannWhitney(a.values, b.values, inp.alternative());
  return {
    subtitle: label,
    headline: `Medians ${num(r.median1)} vs ${num(r.median2)}, ${pText(r.p)}`,
    stats: [
      { label: `Median, ${a.name}`, value: num(r.median1) }, { label: `Median, ${b.name}`, value: num(r.median2) },
      { label: "W", value: num(r.w) }, { label: "p-value", value: pValue(r.p) },
    ],
    charts: [boxChart(groups, `Boxplot of ${label}`)],
    reading: decision(r.p, "the two groups differ in location.", "the data does not show the groups differ."),
    notes: ["Normal approximation with tie and continuity corrections."],
    columnsUsed,
  };
});

const PAIRED_ALT = alternative(BEFORE_AFTER.alt);

export const pairedTTool = analysis(
  "pairedt",
  [numericColumn("before", "Before", ["Before"]), numericColumn("after", "After", ["After"]), PAIRED_ALT, CONFIDENCE],
  (inp) => {
    const b = inp.column("before");
    const a = inp.column("after");
    const rows = completeRows(inp.dataset, [b, a]);
    const bc = numericCells(inp.dataset, b);
    const ac = numericCells(inp.dataset, a);
    const conf = inp.confidence();
    const r = pairedT(rows.map((i) => bc[i] as number), rows.map((i) => ac[i] as number), inp.alternative(), conf);
    return {
      subtitle: `Difference = ${b} − ${a}, ${r.n} pairs`,
      headline: `Mean difference ${num(r.mean)}, ${pText(r.p)}`,
      stats: [
        { label: `Mean, ${b}`, value: num(r.meanFirst) }, { label: `Mean, ${a}`, value: num(r.meanSecond) },
        { label: "Mean difference", value: num(r.mean) }, { label: "t", value: fixed(r.t, 2) },
        { label: "p-value", value: pValue(r.p) }, { label: `${level(conf)} CI for difference`, value: interval(r.ci) },
      ],
      reading: decision(r.p, "the change is real.", "the data does not show a change."),
      notes: ["Each row must be the same unit measured before and after. Rows missing either value are left out."],
      columnsUsed: [b, a],
    };
  },
);

export const pairedWilcoxonTool = analysis(
  "wilcoxonba",
  [numericColumn("before", "Before", ["Before"]), numericColumn("after", "After", ["After"]), PAIRED_ALT],
  (inp) => {
    const b = inp.column("before");
    const a = inp.column("after");
    const rows = completeRows(inp.dataset, [b, a]);
    const bc = numericCells(inp.dataset, b);
    const ac = numericCells(inp.dataset, a);
    const diffs = rows.map((i) => (bc[i] as number) - (ac[i] as number));
    const r = wilcoxonSignedRank(diffs, 0, inp.alternative());
    return {
      subtitle: `Difference = ${b} − ${a}`,
      headline: `Median difference ${num(r.median)}, ${pText(r.p)}`,
      stats: [{ label: "Pairs used", value: `${r.nUsed} of ${r.n}` }, { label: "Median difference", value: num(r.median) }, { label: "W", value: num(r.w) }, { label: "p-value", value: pValue(r.p) }],
      reading: decision(r.p, "the change is real.", "the data does not show a change."),
      notes: ["Pairs with no change are left out."],
      columnsUsed: [b, a],
    };
  },
);

// ---------- Several groups: variances and medians ----------

const MANY_GROUPS: InputSpec = { key: "data", label: "Groups", type: "groups", minGroups: 2, prefer: { layout: "columns", columns: ["Store_A", "Store_B", "Store_C"] } };

export const leveneTool = analysis("levene", [MANY_GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = leveneTest(groups);
  return {
    subtitle: label,
    headline: `Levene F = ${fixed(r.f, 2)}, ${pText(r.p)}`,
    stats: [{ label: "F", value: fixed(r.f, 2) }, { label: "Degrees of freedom", value: `${r.df1}, ${r.df2}` }, { label: "p-value", value: pValue(r.p) }],
    tables: [{ columns: ["Group", "N", "Median", "StDev"], rows: groups.map((g) => [g.name, int(g.values.length), num(median(g.values)), num(Math.sqrt(g.values.reduce((s, x) => s + (x - mean(g.values)) ** 2, 0) / (g.values.length - 1)))]) }],
    reading: decision(r.p, "at least one group's spread differs. Use Welch's ANOVA rather than the standard one.", "the variances are consistent with being equal."),
    notes: ["Brown-Forsythe version (deviations from each group's median), which holds up for non-normal data."],
    columnsUsed,
  };
});

export const bartlettTool = analysis("bartlett", [MANY_GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = bartlettTest(groups);
  return {
    subtitle: label,
    headline: `Bartlett statistic ${fixed(r.statistic, 2)}, ${pText(r.p)}`,
    stats: [{ label: "Test statistic", value: fixed(r.statistic, 2) }, { label: "Degrees of freedom", value: String(r.df) }, { label: "p-value", value: pValue(r.p) }],
    reading: decision(r.p, "at least one group's spread differs.", "the variances are consistent with being equal."),
    notes: ["Bartlett's test assumes normal data. Use Levene's test otherwise."],
    columnsUsed,
  };
});

export const moodsMedianTool = analysis("mood", [MANY_GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = moodsMedian(groups);
  return {
    subtitle: label,
    headline: `Chi-square ${fixed(r.chiSquare, 2)}, ${pText(r.p)}`,
    stats: [{ label: "Overall median", value: num(r.grandMedian) }, { label: "Chi-square", value: fixed(r.chiSquare, 2) }, { label: "p-value", value: pValue(r.p) }],
    tables: [{ columns: ["Group", "Median", "Above overall median", "At or below"], rows: groups.map((g, i) => [g.name, num(median(g.values)), int(r.above[i]), int(r.atOrBelow[i])]) }],
    reading: decision(r.p, "at least one group's median differs.", "the medians are consistent with being equal."),
    notes: r.lowExpected ? ["Some expected counts are below 5, so the p-value is approximate."] : undefined,
    columnsUsed,
  };
});

// ---------- Categorical ----------

export const chiSquareIndependenceTool = analysis("chiind", [textColumn("rows", "Row variable", ["Region"]), textColumn("cols", "Column variable", ["Channel"])], (inp) => {
  const rc = inp.column("rows");
  const cc = inp.column("cols");
  const rows = completeRows(inp.dataset, [rc, cc]);
  const rv = textCells(inp.dataset, rc);
  const cv = textCells(inp.dataset, cc);
  const r = chiSquareIndependence(rows.map((i) => rv[i] as string), rows.map((i) => cv[i] as string));
  return {
    subtitle: `${rc} by ${cc}`,
    headline: `Chi-square ${fixed(r.chiSquare, 2)}, ${pText(r.p)}`,
    stats: [{ label: "Chi-square", value: fixed(r.chiSquare, 2) }, { label: "Degrees of freedom", value: String(r.df) }, { label: "p-value", value: pValue(r.p) }],
    tables: [{
      caption: "Observed counts (expected in brackets)",
      columns: [rc, ...r.colLabels, "Total"],
      rows: r.rowLabels.map((l, i) => [l, ...r.observed[i].map((o, j) => `${o} (${num(r.expected[i][j], 3)})`), String(r.observed[i].reduce((a, b) => a + b, 0))]),
    }],
    reading: decision(r.p, `${rc} and ${cc} are related.`, `${rc} and ${cc} look independent.`),
    notes: r.lowExpected ? ["More than 20% of expected counts are below 5, so the p-value is approximate. For a 2×2 table use Fisher's exact test."] : undefined,
    columnsUsed: [rc, cc],
  };
});

export const fisherTool = analysis("fisher", [textColumn("rows", "Row variable", ["Channel"]), textColumn("cols", "Column variable", ["Result"])], (inp) => {
  const rc = inp.column("rows");
  const cc = inp.column("cols");
  const rows = completeRows(inp.dataset, [rc, cc]);
  const rv = textCells(inp.dataset, rc);
  const cv = textCells(inp.dataset, cc);
  const rl = [...new Set(rows.map((i) => rv[i] as string))].sort();
  const cl = [...new Set(rows.map((i) => cv[i] as string))].sort();
  if (rl.length !== 2 || cl.length !== 2) throw new StatsError(`Fisher's exact test needs a 2×2 table; ${rc} has ${rl.length} categories and ${cc} has ${cl.length}.`);
  const count = (a: string, b: string) => rows.filter((i) => rv[i] === a && cv[i] === b).length;
  const t = [[count(rl[0], cl[0]), count(rl[0], cl[1])], [count(rl[1], cl[0]), count(rl[1], cl[1])]];
  const r = fisherExact(t[0][0], t[0][1], t[1][0], t[1][1]);
  return {
    subtitle: `${rc} by ${cc}`,
    headline: `Fisher's exact ${pText(r.p)}`,
    stats: [{ label: "p-value", value: pValue(r.p) }, { label: "Odds ratio", value: num(r.oddsRatio) }],
    tables: [{ columns: [rc, ...cl], rows: rl.map((l, i) => [l, String(t[i][0]), String(t[i][1])]) }],
    reading: decision(r.p, `${rc} and ${cc} are related.`, `${rc} and ${cc} look independent.`),
    columnsUsed: [rc, cc],
  };
});

export const chiSquareGofTool = analysis(
  "chigof",
  [numericColumn("observed", "Observed counts", ["Count", "Defects"]), { ...textColumn("labels", "Category names (optional)", ["Defect_Type", "Category"]), optional: true }, { ...numericColumn("expected", "Expected proportions (optional)", ["Expected"]), optional: true, help: "Leave empty to test for an equal share in every category." }],
  (inp) => {
    const oc = inp.column("observed");
    const lc = inp.optColumn("labels");
    const ec = inp.optColumn("expected");
    const used = [oc, ...(lc ? [lc] : []), ...(ec ? [ec] : [])];
    const rows = completeRows(inp.dataset, used);
    const obs = numericCells(inp.dataset, oc);
    const exp = ec ? numericCells(inp.dataset, ec) : null;
    const labels = lc ? textCells(inp.dataset, lc) : null;
    const r = chiSquareGoodnessOfFit(rows.map((i) => obs[i] as number), exp ? rows.map((i) => exp[i] as number) : undefined);
    return {
      subtitle: ec ? `${oc} against ${ec}` : `${oc} against equal shares`,
      headline: `Chi-square ${fixed(r.chiSquare, 2)}, ${pText(r.p)}`,
      stats: [{ label: "Chi-square", value: fixed(r.chiSquare, 2) }, { label: "Degrees of freedom", value: String(r.df) }, { label: "p-value", value: pValue(r.p) }],
      tables: [{ columns: ["Category", "Observed", "Expected", "Contribution"], rows: rows.map((i, k) => [labels ? String(labels[i]) : `Row ${i + 1}`, num(obs[i] as number), num(r.expected[k], 4), fixed(((obs[i] as number) - r.expected[k]) ** 2 / r.expected[k], 2)]) }],
      reading: decision(r.p, "the counts do not match the expected mix.", "the counts are consistent with the expected mix."),
      notes: r.lowExpected ? ["Some expected counts are below 5, so the p-value is approximate."] : undefined,
      columnsUsed: used,
    };
  },
);

// ---------- Sample size ----------

const TEST_CHOICE = { key: "test", label: "Test", type: "choice" as const, default: "1t", options: [
  { value: "1t", label: "1-sample or paired t" }, { value: "2t", label: "2-sample t" },
  { value: "1p", label: "1 proportion" }, { value: "2p", label: "2 proportions" },
] };
const MEANS = { key: "test", values: ["1t", "2t"] };
const PROPS = { key: "test", values: ["1p", "2p"] };

export const powerTool = analysis(
  "power",
  [
    TEST_CHOICE,
    { key: "difference", label: "Difference to detect", type: "number", showWhen: MEANS, placeholder: "e.g. 2.5" },
    { key: "sigma", label: "Standard deviation", type: "number", min: 0, showWhen: MEANS, placeholder: "e.g. 8.9" },
    { key: "p1", label: "Proportion you want to detect", type: "number", min: 0, max: 1, showWhen: PROPS, placeholder: "e.g. 0.04" },
    { key: "p2", label: "Current or target proportion", type: "number", min: 0, max: 1, showWhen: PROPS, placeholder: "e.g. 0.064" },
    { key: "alpha", label: "Significance level", type: "number", default: 0.05, min: 0.001, max: 0.5 },
    { key: "power", label: "Power", type: "number", default: 0.8, min: 0.5, max: 0.999 },
    ALTERNATIVE,
  ],
  (inp) => {
    const test = inp.choice("test");
    const alpha = inp.num("alpha");
    const power = inp.num("power");
    const alt = inp.alternative();
    let n: number;
    let what: string;
    if (test === "1t" || test === "2t") {
      const d = inp.num("difference");
      const s = inp.num("sigma");
      n = sampleSizeMeans(d, s, alpha, power, test === "2t" ? 2 : 1, alt);
      what = `a difference of ${num(d)} with a standard deviation of ${num(s)}`;
    } else {
      const p1 = inp.num("p1");
      const p2 = inp.num("p2");
      n = sampleSizeProportions(p1, p2, alpha, power, test === "2p" ? 2 : 1, alt);
      what = `${pct(p1)} against ${pct(p2)}`;
    }
    const perGroup = test === "2t" || test === "2p";
    return {
      headline: `${int(n)} ${perGroup ? "per group" : "in total"}`,
      stats: [{ label: perGroup ? "Sample size per group" : "Sample size", value: int(n) }, { label: "Power", value: pct(power, 0) }, { label: "Significance level", value: num(alpha) }],
      reading: `To detect ${what} with ${pct(power, 0)} power at α = ${num(alpha)}, collect ${int(n)} ${perGroup ? "values in each group" : "values"}.`,
      notes: ["Means use an iterated t-based formula (within one unit of exact answers); proportions use the normal approximation."],
      columnsUsed: [],
    };
  },
  { needsData: false },
);

export type { Inputs, Report };

/** Relationships (scatter, correlation, regression) and ANOVA. */
import { friedman, kruskalWallis, oneWayAnova, randomizedBlockAnova, twoWayAnova, welchAnova } from "../../stats/anova";
import { boxStats, mean } from "../../stats/descriptive";
import { covariance, multipleRegression, pearson, simpleFit, spearman } from "../../stats/regression";
import { StatsError } from "../../stats/errors";
import { completeRows, numericCells, textCells } from "../../data/dataset";
import { fixed, int, interval, looksLikeRate, num, pct, pText, pValue } from "../../lib/format";
import { analysis, numericColumn, textColumn } from "../define";
import type { AnovaRow } from "../../stats/anova";
import type { InputSpec, TableSpec } from "../types";

function anovaTable(rows: AnovaRow[], caption = "Analysis of variance"): TableSpec {
  return {
    caption,
    columns: ["Source", "DF", "SS", "MS", "F", "p-value"],
    rows: rows.map((r) => [r.source, String(Math.round(r.df * 100) / 100), num(r.ss), num(r.ms), r.f === undefined ? "" : fixed(r.f, 2), r.p === undefined ? "" : pValue(r.p)]),
  };
}

function pairedColumns(inp: { dataset: Parameters<typeof completeRows>[0] }, names: string[]): number[][] {
  const rows = completeRows(inp.dataset, names);
  if (rows.length < 3) throw new StatsError("Fewer than 3 rows have values in every chosen column.");
  return names.map((n) => {
    const cells = numericCells(inp.dataset, n);
    return rows.map((i) => cells[i] as number);
  });
}

export const scatterPlot = analysis("scatter", [numericColumn("y", "Y (response)", ["Sales", "Defect_Rate"]), numericColumn("x", "X (input)", ["Advertising", "Month"])], (inp) => {
  const yName = inp.column("y");
  const xName = inp.column("x");
  const [x, y] = pairedColumns(inp, [xName, yName]);
  const fit = simpleFit(x, y);
  const r = pearson(x, y);
  return {
    subtitle: `${yName} versus ${xName}`,
    headline: `r = ${fixed(r.r, 2)}, R² = ${pct(fit.rSquared, 1)}, ${pText(r.p)}`,
    charts: [{ kind: "scatter", title: `${yName} versus ${xName}`, xLabel: xName, yLabel: yName, points: x.map((v, i) => ({ x: v, y: y[i] })), line: fit }],
    stats: [
      { label: "Correlation (r)", value: fixed(r.r, 3) }, { label: "R²", value: pct(fit.rSquared, 1) },
      { label: "Slope", value: num(fit.slope) }, { label: "p-value", value: pValue(r.p) },
    ],
    reading: r.p < 0.05
      ? `${yName} ${r.r > 0 ? "rises" : "falls"} with ${xName}: each unit of ${xName} goes with ${num(Math.abs(fit.slope))} ${r.r > 0 ? "more" : "less"} ${yName}. Correlation alone does not prove cause.`
      : `No clear straight-line relationship between ${yName} and ${xName}.`,
    columnsUsed: [yName, xName],
  };
});

export const correlationTool = analysis(
  "correlation",
  [
    { key: "vars", label: "Variables", type: "columns", accepts: "numeric", min: 2, prefer: ["Sales", "Advertising", "Price", "Month"] },
    { key: "method", label: "Method", type: "choice", default: "pearson", options: [{ value: "pearson", label: "Pearson (straight-line)" }, { value: "spearman", label: "Spearman (rank, any monotone trend)" }] },
  ],
  (inp) => {
    const names = inp.columns("vars");
    const data = pairedColumns(inp, names);
    const method = inp.choice("method");
    const f = method === "spearman" ? spearman : pearson;
    const strongest = { pair: "", r: 0, p: 1 };
    const rows = names.map((a, i) => [a, ...names.map((b, j) => {
      if (j >= i) return j === i ? "1" : "";
      const r = f(data[i], data[j]);
      if (Math.abs(r.r) > Math.abs(strongest.r)) Object.assign(strongest, { pair: `${a} and ${b}`, r: r.r, p: r.p });
      return `${fixed(r.r, 3)} (p ${pValue(r.p)})`;
    })]);
    return {
      subtitle: `${method === "spearman" ? "Spearman" : "Pearson"} correlation, ${data[0].length} rows`,
      headline: `Strongest: ${strongest.pair}, r = ${fixed(strongest.r, 2)}`,
      tables: [{ caption: "Correlation (p-value)", columns: ["", ...names], rows }],
      reading: `The strongest relationship is between ${strongest.pair} (r = ${fixed(strongest.r, 2)}, ${pText(strongest.p)}). ${strongest.p < 0.05 ? "It is significant at 0.05." : "It is not significant at 0.05."}`,
      notes: ["Rows missing any chosen column are left out."],
      columnsUsed: names,
    };
  },
);

export const covarianceTool = analysis("covariance", [{ key: "vars", label: "Variables", type: "columns", accepts: "numeric", min: 2, prefer: ["Sales", "Advertising", "Price"] }], (inp) => {
  const names = inp.columns("vars");
  const data = pairedColumns(inp, names);
  return {
    subtitle: `${data[0].length} rows`,
    headline: `Covariance matrix of ${names.length} variables`,
    tables: [{ columns: ["", ...names], rows: names.map((a, i) => [a, ...names.map((_, j) => (j > i ? "" : num(covariance(data[i], data[j]))))]) }],
    notes: ["The diagonal holds each variable's variance. Covariance depends on units; use Correlation to compare strength."],
    columnsUsed: names,
  };
});

export const regressionTool = analysis(
  "regression",
  [numericColumn("y", "Response (Y)", ["Sales", "Defect_Rate"]), { key: "xs", label: "Predictors (X)", type: "columns", accepts: "numeric", min: 1, prefer: ["Advertising", "Price", "Month"] }],
  (inp) => {
    const yName = inp.column("y");
    const xNames = inp.columns("xs");
    if (xNames.includes(yName)) throw new StatsError(`${yName} is both the response and a predictor. Remove it from the predictors.`);
    const [y, ...xs] = pairedColumns(inp, [yName, ...xNames]);
    const r = multipleRegression(yName, y, xNames.map((name, j) => ({ name, values: xs[j] })));
    const significant = xNames.filter((_, j) => r.p[j + 1] < 0.05);
    const notSignificant = xNames.filter((_, j) => !(r.p[j + 1] < 0.05));
    const highVif = xNames.filter((_, j) => r.vif[j] > 5);
    return {
      subtitle: `${yName} on ${xNames.join(", ")}, ${r.n} rows`,
      headline: `R² ${pct(r.rSquared, 1)}; significant: ${significant.join(", ") || "none"}`,
      stats: [
        { label: "R²", value: pct(r.rSquared, 1) }, { label: "Adjusted R²", value: pct(r.adjRSquared, 1) },
        { label: "S (residual SD)", value: num(r.s) }, { label: "Model p-value", value: pValue(r.pF) },
      ],
      reading: `${r.equation}. ${significant.length ? `${significant.join(" and ")} ${significant.length === 1 ? "has" : "have"} a significant effect on ${yName}` : `No predictor is significant`}${notSignificant.length ? `; ${notSignificant.join(", ")} ${notSignificant.length === 1 ? "is" : "are"} not.` : "."}`,
      tables: [{
        caption: "Coefficients",
        columns: ["Term", "Coefficient", "SE", "t", "p-value", "VIF"],
        rows: r.terms.map((t, j) => [t, num(r.coefficients[j]), num(r.se[j]), fixed(r.t[j], 2), pValue(r.p[j]), j === 0 ? "" : fixed(r.vif[j - 1], 2)]),
      }, anovaTable([
        { source: "Regression", df: r.dfModel, ss: r.sst - r.sse, ms: (r.sst - r.sse) / r.dfModel, f: r.f, p: r.pF },
        { source: "Error", df: r.dfError, ss: r.sse, ms: r.mse },
        { source: "Total", df: r.n - 1, ss: r.sst, ms: r.sst / (r.n - 1) },
      ])],
      charts: [{ kind: "scatter", title: "Residuals versus fitted values", xLabel: "Fitted value", yLabel: "Residual", points: r.fitted.map((f, i) => ({ x: f, y: r.residuals[i] })), refY: 0 }],
      notes: [
        "Residuals should scatter evenly around zero with no curve or funnel shape.",
        ...(highVif.length ? [`${highVif.join(", ")} ${highVif.length === 1 ? "has" : "have"} a VIF above 5: the predictors overlap, so their individual coefficients are unstable.`] : []),
      ],
      columnsUsed: [yName, ...xNames],
    };
  },
);

const RESPONSE = numericColumn("response", "Response", ["Defect_Rate", "Sales"]);

export const mainEffectsPlot = analysis("maineffects", [RESPONSE, { key: "factors", label: "Factors", type: "columns", accepts: "any", min: 1, max: 6, prefer: ["Region", "Channel"] }], (inp) => {
  const resp = inp.column("response");
  const factors = inp.columns("factors");
  const y = numericCells(inp.dataset, resp);
  const values = y.filter((v): v is number => v !== null);
  const grand = mean(values);
  const percent = looksLikeRate(resp, values);
  const f = (x: number) => (percent ? pct(x) : num(x));
  let biggest = { factor: "", range: -1 };
  const charts = factors.map((fac) => {
    const labels = textCells(inp.dataset, fac);
    const levels = [...new Set(labels.filter((l): l is string => l !== null))].sort();
    if (levels.length > 30) throw new StatsError(`${fac} has ${levels.length} levels; a main effects plot needs 30 or fewer.`);
    const means = levels.map((lev) => mean(y.filter((v, i): v is number => v !== null && labels[i] === lev)));
    const range = Math.max(...means) - Math.min(...means);
    if (range > biggest.range) biggest = { factor: fac, range };
    return { kind: "line" as const, title: `Mean of ${resp} by ${fac}`, xLabels: levels, xTitle: fac, percent, series: [{ name: resp, values: means }], refLines: [{ value: grand, label: `Overall ${f(grand)}` }] };
  });
  return {
    subtitle: `${resp} by ${factors.join(", ")}`,
    headline: `Largest effect: ${biggest.factor} (range ${f(biggest.range)})`,
    charts,
    reading: `${biggest.factor} moves the mean of ${resp} the most (a range of ${f(biggest.range)} across its levels). Test it with ANOVA before acting on it.`,
    columnsUsed: [resp, ...factors],
  };
});

export const interactionPlot = analysis("interaction", [RESPONSE, textColumn("a", "Factor A", ["Region"]), textColumn("b", "Factor B", ["Channel"])], (inp) => {
  const resp = inp.column("response");
  const a = inp.column("a");
  const b = inp.column("b");
  const y = numericCells(inp.dataset, resp);
  const la = textCells(inp.dataset, a);
  const lb = textCells(inp.dataset, b);
  const levelsA = [...new Set(la.filter((l): l is string => l !== null))].sort();
  const levelsB = [...new Set(lb.filter((l): l is string => l !== null))].sort();
  const values = y.filter((v): v is number => v !== null);
  return {
    subtitle: `${resp} by ${a} and ${b}`,
    headline: `Mean ${resp} for each ${a} and ${b} combination`,
    charts: [{
      kind: "line", title: `Interaction plot for ${resp}`, xLabels: levelsA, xTitle: a, percent: looksLikeRate(resp, values),
      series: levelsB.map((lv) => ({ name: `${b}: ${lv}`, values: levelsA.map((lev) => {
        const cell = y.filter((v, i): v is number => v !== null && la[i] === lev && lb[i] === lv);
        return cell.length ? mean(cell) : null;
      }) })),
    }],
    reading: "Parallel lines mean the factors act independently. Lines that cross or diverge mean the effect of one factor depends on the other; confirm with a two-way ANOVA.",
    columnsUsed: [resp, a, b],
  };
});

// ---------- ANOVA ----------

const GROUPS: InputSpec = { key: "data", label: "Groups", type: "groups", minGroups: 2, prefer: { layout: "columns", columns: ["Store_A", "Store_B", "Store_C"] } };

export const oneWayAnovaTool = analysis("anova1", [GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = oneWayAnova(groups);
  const hi = r.groups.reduce((m, g) => (g.mean > m.mean ? g : m));
  const lo = r.groups.reduce((m, g) => (g.mean < m.mean ? g : m));
  return {
    subtitle: label,
    headline: `F = ${fixed(r.f, 2)}, ${pText(r.p)}`,
    stats: [{ label: "F", value: fixed(r.f, 2) }, { label: "p-value", value: pValue(r.p) }, { label: "R²", value: pct(r.rSquared, 1) }, { label: "Pooled StDev", value: num(r.pooledSd) }],
    charts: [{ kind: "box", title: `Boxplot of ${label}`, groups: groups.map((g) => ({ name: g.name, ...boxStats(g.values) })) }],
    reading: r.p < 0.05
      ? `${pText(r.p)} is below 0.05: at least one group's mean differs. ${hi.name} is highest (${num(hi.mean)}) and ${lo.name} lowest (${num(lo.mean)}).`
      : `${pText(r.p)} is above 0.05: the data does not show the group means differ.`,
    tables: [anovaTable(r.table), { caption: "Means", columns: ["Group", "N", "Mean", "StDev", "95% CI"], rows: r.groups.map((g) => [g.name, int(g.n), num(g.mean), num(g.sd), interval(g.ci)]) }],
    notes: ["Assumes equal variances. Run Levene's test; if it is significant, use Welch's ANOVA."],
    columnsUsed,
  };
});

export const welchAnovaTool = analysis("welchanova", [GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = welchAnova(groups);
  return {
    subtitle: label,
    headline: `Welch F = ${fixed(r.f, 2)}, ${pText(r.p)}`,
    stats: [{ label: "F", value: fixed(r.f, 2) }, { label: "Degrees of freedom", value: `${r.df1}, ${fixed(r.df2, 1)}` }, { label: "p-value", value: pValue(r.p) }],
    tables: [{ columns: ["Group", "N", "Mean", "StDev"], rows: groups.map((g) => [g.name, int(g.values.length), num(mean(g.values)), num(Math.sqrt(g.values.reduce((s, x) => s + (x - mean(g.values)) ** 2, 0) / (g.values.length - 1)))]) }],
    reading: r.p < 0.05 ? "At least one group's mean differs, allowing for unequal spreads." : "The data does not show the group means differ.",
    columnsUsed,
  };
});

export const kruskalWallisTool = analysis("kruskal", [GROUPS], (inp) => {
  const { groups, columnsUsed, label } = inp.groups("data");
  const r = kruskalWallis(groups);
  return {
    subtitle: label,
    headline: `H = ${fixed(r.h, 2)}, ${pText(r.p)}`,
    stats: [{ label: "H (adjusted for ties)", value: fixed(r.h, 2) }, { label: "Degrees of freedom", value: String(r.df) }, { label: "p-value", value: pValue(r.p) }],
    tables: [{ columns: ["Group", "N", "Median", "Mean rank"], rows: groups.map((g, i) => [g.name, int(g.values.length), num(r.medians[i]), num(r.meanRanks[i])]) }],
    reading: r.p < 0.05 ? "At least one group's median differs." : "The data does not show the medians differ.",
    columnsUsed,
  };
});

const TREATMENTS: InputSpec = { key: "treatments", label: "Treatment columns", type: "columns", accepts: "numeric", min: 2, prefer: ["Store_A", "Store_B", "Store_C"], help: "Each row is one block (for example a month) measured under every treatment." };

export const randomizedBlockTool = analysis("rbanova", [TREATMENTS], (inp) => {
  const names = inp.columns("treatments");
  const cols = pairedColumns(inp, names);
  const matrix = cols[0].map((_, i) => cols.map((c) => c[i]));
  const table = randomizedBlockAnova(matrix);
  return {
    subtitle: `${names.join(", ")} in ${matrix.length} blocks`,
    headline: `Treatment ${pText(table[0].p!)}, block ${pText(table[1].p!)}`,
    stats: [{ label: "Treatment F", value: fixed(table[0].f!, 2) }, { label: "Treatment p", value: pValue(table[0].p!) }, { label: "Block p", value: pValue(table[1].p!) }],
    tables: [anovaTable(table), { caption: "Treatment means", columns: ["Treatment", "Mean"], rows: names.map((n, j) => [n, num(mean(cols[j]))]) }],
    reading: table[0].p! < 0.05 ? "The treatments differ once block-to-block variation is removed." : "The treatments do not differ once blocks are accounted for.",
    columnsUsed: names,
  };
});

export const friedmanTool = analysis("friedman", [TREATMENTS], (inp) => {
  const names = inp.columns("treatments");
  const cols = pairedColumns(inp, names);
  const matrix = cols[0].map((_, i) => cols.map((c) => c[i]));
  const r = friedman(matrix, names);
  return {
    subtitle: `${names.join(", ")} in ${matrix.length} blocks`,
    headline: `S = ${fixed(r.s, 2)}, ${pText(r.p)}`,
    stats: [{ label: "S (adjusted for ties)", value: fixed(r.s, 2) }, { label: "Degrees of freedom", value: String(r.df) }, { label: "p-value", value: pValue(r.p) }],
    tables: [{ columns: ["Treatment", "Median", "Sum of ranks"], rows: names.map((n, j) => [n, num(r.medians[j]), num(r.rankSums[j])]) }],
    reading: r.p < 0.05 ? "At least one treatment differs." : "The data does not show the treatments differ.",
    columnsUsed: names,
  };
});

export const twoWayAnovaTool = analysis("anova2", [RESPONSE, textColumn("a", "Factor A", ["Region"]), textColumn("b", "Factor B", ["Channel"])], (inp) => {
  const resp = inp.column("response");
  const a = inp.column("a");
  const b = inp.column("b");
  if (a === b) throw new StatsError("Choose two different factors.");
  const rows = completeRows(inp.dataset, [resp, a, b]);
  const y = numericCells(inp.dataset, resp);
  const la = textCells(inp.dataset, a);
  const lb = textCells(inp.dataset, b);
  const r = twoWayAnova(rows.map((i) => y[i] as number), rows.map((i) => la[i] as string), rows.map((i) => lb[i] as string), a, b);
  const effects = r.table.filter((t) => t.p !== undefined);
  const verdict = (t: AnovaRow) => (t.p! < 0.05 ? (t.source.includes("×") ? "Interaction" : "Effect") : t.p! < 0.1 ? (t.source.includes("×") ? "No interaction (close)" : "No effect (close)") : t.source.includes("×") ? "No interaction" : "No effect");
  const significant = effects.filter((t) => t.p! < 0.05).map((t) => t.source);
  const close = effects.filter((t) => t.p! >= 0.05 && t.p! < 0.1).map((t) => t.source);
  const percent = looksLikeRate(resp, y.filter((v): v is number => v !== null));
  return {
    subtitle: `Response: ${resp}`,
    headline: significant.length ? `Significant: ${significant.join(", ")}` : `No ${a} or ${b} effect`,
    tables: [
      { caption: "Effects", columns: ["Source", "p-value", "Verdict at 0.05"], rows: effects.map((t) => [t.source, pValue(t.p!), verdict(t)]) },
      anovaTable(r.table, "Analysis of variance (adjusted sums of squares)"),
    ],
    charts: [{
      kind: "line", title: `Interaction plot for ${resp}`, xLabels: r.levelsA, xTitle: a, percent,
      series: r.levelsB.map((lv) => ({ name: `${b}: ${lv}`, values: r.levelsA.map((la2) => r.cellMeans.find((c) => c.a === la2 && c.b === lv)?.mean ?? null) })),
    }],
    reading: `${significant.length ? `${significant.join(" and ")} ${significant.length === 1 ? "matters" : "matter"}.` : "Neither factor matters."}${close.length ? ` ${close.join(" and ")} ${close.length === 1 ? "is" : "are"} near the line, so recheck when more data arrives.` : ""}`,
    notes: r.interactionIncluded ? undefined : ["Some combinations have fewer than 2 rows, so the interaction could not be estimated and was left out of the model."],
    columnsUsed: [resp, a, b],
  };
});

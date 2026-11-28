/** Control charts, capability and sigma level. */
import {
  cChart, ControlChartResult, cusumChart, ewmaChart, individualsChart, npChart, pChart, RULE_TEXT, uChart, xbarChart,
} from "../../stats/spc";
import { binomialCapability, normalCapability, poissonCapability, sigmaLevel } from "../../stats/capability";
import { describe, histogramBins } from "../../stats/descriptive";
import { StatsError } from "../../stats/errors";
import { completeRows, numericCells, textCells } from "../../data/dataset";
import { fixed, int, interval, looksLikeRate, num, pct } from "../../lib/format";
import { analysis, numericColumn, STAGE, textColumn } from "../define";
import { columnTotal, Inputs } from "../inputs";
import type { ChartSpec, Report, Stat } from "../types";

function stageCells(inp: Inputs): (string | null)[] | undefined {
  const col = inp.optColumn("stage");
  return col ? textCells(inp.dataset, col) : undefined;
}

interface ChartReportOptions {
  title: string;
  percent?: boolean;
  /** What the centre line measures, for the plain-language reading. */
  metric: string;
  columnsUsed: string[];
  extraStats?: Stat[];
  notes?: string[];
}

/** Turns any control chart result into a report with the same layout and wording. */
function chartReport(result: ControlChartResult, o: ChartReportOptions): Report {
  const f = (x: number) => (o.percent ? pct(x) : num(x));
  const staged = result.stages.length > 1;
  const stageStarts = staged ? result.stages.map((s) => ({ index: s.start, name: s.name })) : undefined;
  const charts: ChartSpec[] = result.series.map((s, i) => ({
    kind: "control", title: i === 0 ? o.title : s.label, series: s, percent: i === 0 ? o.percent : false, stageStarts,
  }));
  const primary = result.series[0];
  const last = primary.values.length - 1;
  const lastStage = result.stages[result.stages.length - 1];
  // P and U chart limits step with the sample size; say so instead of implying one fixed limit.
  const limitsVary = primary.ucl.slice(lastStage.start).some((u) => !Number.isNaN(u) && Math.abs(u - primary.ucl[last]) > 1e-12);
  const flagged = result.series.flatMap((s) => s.flags.map((fl) => ({ ...fl, series: s.label })));
  const stats: Stat[] = [
    { label: staged ? `Centre (${lastStage.name})` : "Centre line", value: f(primary.center[last]) },
    { label: limitsVary ? "Upper limit (last point)" : "Upper limit", value: f(primary.ucl[last]) },
    { label: limitsVary ? "Lower limit (last point)" : "Lower limit", value: f(primary.lcl[last]) },
    { label: "Points flagged", value: int(new Set(flagged.map((x) => x.index)).size), tone: flagged.length ? "warn" : "good" },
    ...(o.extraStats ?? []),
  ];
  const rulesBroken = [...new Set(flagged.flatMap((x) => x.rules))].sort((a, b) => a - b);
  const reading = flagged.length === 0
    ? `No point breaks any rule. The process is stable, so its ${o.metric} of ${f(primary.center[last])} comes from the way it normally runs, not from one-off events.`
    : `${new Set(flagged.map((x) => x.index)).size} point${flagged.length === 1 ? "" : "s"} break${flagged.length === 1 ? "s" : ""} ${rulesBroken.length === 1 ? "a rule" : "rules"} (${rulesBroken.map((r) => `rule ${r}`).join(", ")}). Find out what was different at those times before trusting the limits or computing capability.`;
  const tables = flagged.length
    ? [{
        caption: "Flagged points",
        columns: ["Point", "Chart", "Value", "Rule broken"],
        rows: flagged.map((x) => {
          const s = result.series.find((ser) => ser.label === x.series)!;
          const isPrimary = s === primary;
          return [String(x.index + 1), x.series, isPrimary ? f(s.values[x.index] as number) : num(s.values[x.index] as number), x.rules.map((r) => RULE_TEXT[r - 1]).join("; ")];
        }),
      }]
    : undefined;
  if (staged) {
    const stageRows = result.stages.map((s) => [s.name, `${s.start + 1} to ${s.end + 1}`, f(primary.center[s.start]), f(primary.ucl[s.start]), f(primary.lcl[s.start])]);
    return {
      headline: flagged.length ? `${result.stages.length} stages, ${new Set(flagged.map((x) => x.index)).size} points flagged` : `${result.stages.length} stages; ${lastStage.name} centre ${f(primary.center[last])}, nothing flagged`,
      charts, stats, reading,
      tables: [{ caption: "Limits by stage", columns: ["Stage", "Points", "Centre", "Upper limit", "Lower limit"], rows: stageRows }, ...(tables ?? [])],
      notes: o.notes, columnsUsed: o.columnsUsed,
    };
  }
  return {
    headline: flagged.length ? `${new Set(flagged.map((x) => x.index)).size} points flagged around ${f(primary.center[last])}` : `Stable at ${f(primary.center[last])}, nothing flagged`,
    charts, stats, reading, tables, notes: o.notes, columnsUsed: o.columnsUsed,
  };
}

const withStage = (cols: string[], inp: Inputs) => {
  const s = inp.optColumn("stage");
  return s ? [...cols, s] : cols;
};

export const imrChart = analysis("imr", [numericColumn("variable", "Variable", ["Store_C", "Defect_Rate", "Sales"]), STAGE], (inp) => {
  const name = inp.column("variable");
  const cells = inp.cells("variable");
  const percent = looksLikeRate(name, cells.filter((v): v is number => v !== null));
  const r = individualsChart(cells, inp.rules, stageCells(inp));
  return chartReport(r, {
    title: `I chart of ${name}`, percent, metric: "average", columnsUsed: withStage([name], inp),
    extraStats: [{ label: "Sigma (within)", value: percent ? pct(r.stages.at(-1)!.params.sigma) : num(r.stages.at(-1)!.params.sigma) }],
  });
});

function subgroupRows(inp: Inputs): { groups: number[][]; cols: string[] } {
  const cols = inp.columns("subgroups");
  const cells = cols.map((c) => numericCells(inp.dataset, c));
  const groups = cells[0].map((_, i) => cells.map((c) => c[i]).filter((v): v is number => v !== null));
  return { groups, cols };
}

const SUBGROUPS = { key: "subgroups", label: "Subgroup columns", type: "columns" as const, accepts: "numeric" as const, min: 2, max: 25, prefer: ["Store_A", "Store_B", "Store_C"], help: "Each row is one subgroup; each chosen column is one measurement in it." };

export const xbarRChart = analysis("xbarr", [SUBGROUPS, STAGE], (inp) => {
  const { groups, cols } = subgroupRows(inp);
  const r = xbarChart(groups, false, inp.rules, stageCells(inp));
  return chartReport(r, {
    title: `X-bar chart of ${cols.join(", ")}`, metric: "average", columnsUsed: withStage(cols, inp),
    extraStats: [{ label: "Sigma (within)", value: num(r.stages.at(-1)!.params.sigma) }],
    notes: cols.length > 10 ? ["Subgroups larger than 10 are better served by the X-bar S chart."] : undefined,
  });
});

export const xbarSChart = analysis("xbars", [SUBGROUPS, STAGE], (inp) => {
  const { groups, cols } = subgroupRows(inp);
  const r = xbarChart(groups, true, inp.rules, stageCells(inp));
  return chartReport(r, {
    title: `X-bar chart of ${cols.join(", ")}`, metric: "average", columnsUsed: withStage(cols, inp),
    extraStats: [{ label: "Sigma (within)", value: num(r.stages.at(-1)!.params.sigma) }],
  });
});

const DEFECTIVES = numericColumn("defectives", "Defectives", ["Defects", "Defectives"]);
const SIZES = numericColumn("sizes", "Sample sizes", ["Sample_Size", "Units"]);

export const pChartTool = analysis("pchart", [DEFECTIVES, SIZES, STAGE], (inp) => {
  const d = inp.column("defectives");
  const n = inp.column("sizes");
  const r = pChart(inp.cells("defectives"), inp.cells("sizes"), inp.rules, stageCells(inp));
  const st = r.stages.at(-1)!.params;
  return chartReport(r, {
    title: `P chart of ${d}`, percent: true, metric: "defect rate", columnsUsed: withStage([d, n], inp),
    extraStats: [{ label: "Defectives / units", value: `${int(st.totalCount)} / ${int(st.totalSize)}` }],
    notes: ["Limits widen for small samples and narrow for large ones, so they step with the sample size."],
  });
});

export const laneyPChart = analysis("laneyp", [DEFECTIVES, SIZES, STAGE], (inp) => {
  const d = inp.column("defectives");
  const r = pChart(inp.cells("defectives"), inp.cells("sizes"), inp.rules, stageCells(inp), true);
  const sz = r.stages.at(-1)!.params.sigmaZ;
  return chartReport(r, {
    title: `Laney P′ chart of ${d}`, percent: true, metric: "defect rate", columnsUsed: withStage([d, inp.column("sizes")], inp),
    extraStats: [{ label: "Sigma Z", value: fixed(sz, 3) }],
    notes: [sz > 1.2 ? `Sigma Z is ${fixed(sz, 2)}: the data varies more than a binomial model expects (overdispersion), so the Laney limits are the right choice.` : sz < 0.8 ? `Sigma Z is ${fixed(sz, 2)}: less variation than a binomial model expects (underdispersion).` : `Sigma Z is ${fixed(sz, 2)}, close to 1, so a standard P chart would give similar limits.`],
  });
});

export const npChartTool = analysis("npchart", [DEFECTIVES, SIZES, STAGE], (inp) => {
  const d = inp.column("defectives");
  const r = npChart(inp.cells("defectives"), inp.cells("sizes"), inp.rules, stageCells(inp));
  return chartReport(r, { title: `NP chart of ${d}`, metric: "number defective", columnsUsed: withStage([d, inp.column("sizes")], inp) });
});

const COUNTS = numericColumn("counts", "Defect counts", ["Defects", "Defect_Count"]);
const UNITS = numericColumn("units", "Units inspected", ["Sample_Size", "Units"]);

export const cChartTool = analysis("cchart", [COUNTS, STAGE], (inp) => {
  const c = inp.column("counts");
  const r = cChart(inp.cells("counts"), inp.rules, stageCells(inp));
  return chartReport(r, { title: `C chart of ${c}`, metric: "defect count", columnsUsed: withStage([c], inp), notes: ["A C chart assumes each row covers the same amount of product. Use a U chart when it varies."] });
});

export const uChartTool = analysis("uchart", [COUNTS, UNITS, STAGE], (inp) => {
  const c = inp.column("counts");
  const r = uChart(inp.cells("counts"), inp.cells("units"), inp.rules, stageCells(inp));
  return chartReport(r, { title: `U chart of ${c}`, metric: "defects per unit", columnsUsed: withStage([c, inp.column("units")], inp) });
});

export const laneyUChart = analysis("laneyu", [COUNTS, UNITS, STAGE], (inp) => {
  const c = inp.column("counts");
  const r = uChart(inp.cells("counts"), inp.cells("units"), inp.rules, stageCells(inp), true);
  return chartReport(r, {
    title: `Laney U′ chart of ${c}`, metric: "defects per unit", columnsUsed: withStage([c, inp.column("units")], inp),
    extraStats: [{ label: "Sigma Z", value: fixed(r.stages.at(-1)!.params.sigmaZ, 3) }],
  });
});

export const ewmaTool = analysis(
  "ewma",
  [
    numericColumn("variable", "Variable", ["Store_C", "Defect_Rate"]),
    { key: "lambda", label: "Lambda (weight)", type: "number", default: 0.2, min: 0.01, max: 1 },
    { key: "width", label: "L (limit width in sigmas)", type: "number", default: 3, min: 0.5 },
    { key: "target", label: "Target (optional)", type: "number", optional: true, help: "Leave empty to use the mean of the data." },
  ],
  (inp) => {
    const name = inp.column("variable");
    const r = ewmaChart(inp.values("variable"), inp.num("lambda"), inp.num("width"), inp.optNum("target"));
    return chartReport(r, { title: `EWMA chart of ${name}`, metric: "target", columnsUsed: [name], notes: ["EWMA smooths the data, so it catches small sustained shifts that an I chart misses. Only points beyond the limits are flagged."] });
  },
);

export const cusumTool = analysis(
  "cusum",
  [
    numericColumn("variable", "Variable", ["Store_C", "Defect_Rate"]),
    { key: "target", label: "Target (optional)", type: "number", optional: true, help: "Leave empty to use the mean of the data." },
    { key: "k", label: "k (allowance, in sigmas)", type: "number", default: 0.5, min: 0 },
    { key: "h", label: "h (decision interval, in sigmas)", type: "number", default: 4, min: 0.5 },
  ],
  (inp) => {
    const name = inp.column("variable");
    const r = cusumChart(inp.values("variable"), inp.num("k"), inp.num("h"), inp.optNum("target"));
    return chartReport(r, { title: `CUSUM chart of ${name}`, metric: "cumulative sum", columnsUsed: [name], notes: ["The line above zero sums upward drift and the line below sums downward drift. A sum crossing ±h sigma signals a shift."] });
  },
);

export const forecastErrorChart = analysis("fcerror", [numericColumn("actual", "Actual", ["Sales"]), numericColumn("forecast", "Forecast", ["Forecast"])], (inp) => {
  const a = inp.column("actual");
  const f = inp.column("forecast");
  const rows = completeRows(inp.dataset, [a, f]);
  if (rows.length < 3) throw new StatsError("Need at least 3 rows with both an actual and a forecast value.");
  const actual = numericCells(inp.dataset, a);
  const fc = numericCells(inp.dataset, f);
  const errors = rows.map((i) => (actual[i] as number) - (fc[i] as number));
  const r = individualsChart(errors, inp.rules);
  return chartReport(r, { title: `I chart of forecast error (${a} − ${f})`, metric: "average error", columnsUsed: [a, f], notes: ["A signal means the forecast has started to miss in a new way and the model needs refitting."] });
});

// ---------- Capability ----------

const SPEC_INPUTS = [
  { key: "lsl", label: "Lower spec limit (LSL)", type: "number" as const, optional: true },
  { key: "usl", label: "Upper spec limit (USL)", type: "number" as const, optional: true },
];

export const normalCapabilityTool = analysis(
  "capnormal",
  [numericColumn("variable", "Variable", ["Store_C", "Store_A"]), ...SPEC_INPUTS, { key: "target", label: "Target (optional)", type: "number", optional: true }],
  (inp) => {
    const name = inp.column("variable");
    const xs = inp.values("variable");
    const spec = { lsl: inp.optNum("lsl"), usl: inp.optNum("usl"), target: inp.optNum("target") };
    const r = normalCapability(xs, spec);
    const verdict = r.cpk >= 1.33 ? "capable (Cpk at least 1.33)" : r.cpk >= 1 ? "marginal (Cpk between 1.00 and 1.33)" : "not capable (Cpk below 1.00)";
    const s = describe(xs);
    return {
      subtitle: `Variable: ${name}`,
      headline: `Cpk ${fixed(r.cpk, 2)}, Ppk ${fixed(r.ppk, 2)}, ${int(r.expectedOverall.total)} PPM expected`,
      stats: [
        { label: "Cp", value: fixed(r.cp ?? NaN, 2) },
        { label: "Cpk", value: fixed(r.cpk, 2), tone: r.cpk < 1 ? "warn" : r.cpk >= 1.33 ? "good" : undefined },
        { label: "Pp", value: fixed(r.pp ?? NaN, 2) },
        { label: "Ppk", value: fixed(r.ppk, 2), tone: r.ppk < 1 ? "warn" : undefined },
        { label: "Expected PPM (overall)", value: int(r.expectedOverall.total) },
        { label: "Observed PPM", value: int(r.observed.total) },
      ],
      charts: [{ kind: "histogram", title: `Capability of ${name}`, bins: histogramBins(xs), normal: { mean: s.mean, sd: s.sd, n: s.n }, specs: spec }],
      reading: `The process is ${verdict}. ${r.cp !== undefined && r.cp - r.cpk > 0.25 ? "Cp is well above Cpk, so centring the process would gain more than reducing spread." : "Reducing spread is the main lever."}`,
      tables: [{
        columns: ["", "Within", "Overall"],
        rows: [
          ["Standard deviation", num(r.sdWithin), num(r.sdOverall)],
          ["Lower index (CPL / PPL)", fixed(r.cpl ?? NaN, 2), fixed(r.ppl ?? NaN, 2)],
          ["Upper index (CPU / PPU)", fixed(r.cpu ?? NaN, 2), fixed(r.ppu ?? NaN, 2)],
          ["PPM below LSL", int(r.expectedWithin.below), int(r.expectedOverall.below)],
          ["PPM above USL", int(r.expectedWithin.above), int(r.expectedOverall.above)],
          ...(r.cpm !== undefined ? [["Cpm", "", fixed(r.cpm, 2)]] : []),
        ],
      }],
      notes: [
        "Within sigma uses the average moving range (MR-bar / 1.128); overall sigma is the sample standard deviation.",
        "Assumes normal data from a stable process. Check the I-MR chart and graphical summary first.",
      ],
      columnsUsed: [name],
    };
  },
);

export const beforeAfterCapability = analysis(
  "capba",
  [numericColumn("variable", "Variable", ["Store_C", "Defect_Rate"]), textColumn("stage", "Stage column", ["Stage"]), ...SPEC_INPUTS],
  (inp) => {
    const name = inp.column("variable");
    const stageCol = inp.column("stage");
    const spec = { lsl: inp.optNum("lsl"), usl: inp.optNum("usl") };
    const values = inp.cells("variable");
    const stages = textCells(inp.dataset, stageCol);
    const order: string[] = [];
    const byStage = new Map<string, number[]>();
    values.forEach((v, i) => {
      const s = stages[i];
      if (v === null || s === null) return;
      if (!byStage.has(s)) {
        byStage.set(s, []);
        order.push(s);
      }
      byStage.get(s)!.push(v);
    });
    if (order.length !== 2) throw new StatsError(`${stageCol} needs exactly two stages (for example Before and After); it has ${order.length}.`);
    const [r1, r2] = order.map((s) => normalCapability(byStage.get(s)!, spec));
    const drop = r1.expectedOverall.total - r2.expectedOverall.total;
    return {
      subtitle: `${name} by ${stageCol}`,
      headline: `Ppk ${fixed(r1.ppk, 2)} → ${fixed(r2.ppk, 2)}; PPM ${int(r1.expectedOverall.total)} → ${int(r2.expectedOverall.total)}`,
      stats: [
        { label: `Ppk, ${order[0]}`, value: fixed(r1.ppk, 2) },
        { label: `Ppk, ${order[1]}`, value: fixed(r2.ppk, 2), tone: r2.ppk > r1.ppk ? "good" : "warn" },
        { label: "Change in expected PPM", value: `${drop >= 0 ? "−" : "+"}${int(Math.abs(drop))}` },
      ],
      tables: [{
        columns: ["", order[0], order[1]],
        rows: [
          ["N", int(r1.n), int(r2.n)], ["Mean", num(r1.mean), num(r2.mean)], ["StDev (overall)", num(r1.sdOverall), num(r2.sdOverall)],
          ["Cpk", fixed(r1.cpk, 2), fixed(r2.cpk, 2)], ["Ppk", fixed(r1.ppk, 2), fixed(r2.ppk, 2)],
          ["Expected PPM", int(r1.expectedOverall.total), int(r2.expectedOverall.total)],
        ],
      }],
      reading: drop > 0 ? `Expected defects fall by ${int(drop)} per million after the change.` : "Expected defects did not fall after the change.",
      notes: ["Confirm the improvement with a before/after test (2-sample t or 2 variances) before claiming it."],
      columnsUsed: [name, stageCol],
    };
  },
);

export const binomialCapabilityTool = analysis("capbinomial", [DEFECTIVES, SIZES], (inp) => {
  const d = inp.column("defectives");
  const n = inp.column("sizes");
  const rows = completeRows(inp.dataset, [d, n]);
  const dc = numericCells(inp.dataset, d);
  const nc = numericCells(inp.dataset, n);
  const r = binomialCapability(rows.map((i) => dc[i] as number), rows.map((i) => nc[i] as number));
  return {
    subtitle: `${d} out of ${n}`,
    headline: `${pct(r.pBar)} defective, process Z ${fixed(r.processZ, 2)}`,
    stats: [
      { label: "% defective", value: pct(r.pBar) },
      { label: "95% CI", value: interval(r.ci, (x) => pct(x)) },
      { label: "PPM defective", value: int(r.ppm) },
      { label: "Process Z", value: fixed(r.processZ, 2) },
    ],
    charts: [{ kind: "line", title: "% defective by sample", percent: true, xLabels: r.rates.map((_, i) => String(i + 1)), series: [{ name: "% defective", values: r.rates }], refLines: [{ value: r.pBar, label: `Average ${pct(r.pBar)}` }] }],
    reading: `${int(r.totalDefectives)} of ${int(r.totalUnits)} units were defective. Process Z is the short-term sigma level without the 1.5 shift; add 1.5 to compare with sigma tables.`,
    columnsUsed: [d, n],
  };
});

export const poissonCapabilityTool = analysis("cappoisson", [COUNTS, UNITS], (inp) => {
  const c = inp.column("counts");
  const u = inp.column("units");
  const rows = completeRows(inp.dataset, [c, u]);
  const cc = numericCells(inp.dataset, c);
  const uc = numericCells(inp.dataset, u);
  const r = poissonCapability(rows.map((i) => cc[i] as number), rows.map((i) => uc[i] as number));
  return {
    subtitle: `${c} per ${u}`,
    headline: `${num(r.dpu)} defects per unit`,
    stats: [
      { label: "Mean DPU", value: num(r.dpu) },
      { label: "95% CI", value: interval(r.ci) },
      { label: "Lowest DPU", value: num(r.minDpu) },
      { label: "Highest DPU", value: num(r.maxDpu) },
    ],
    reading: `${int(r.totalDefects)} defects were found in ${num(r.totalUnits)} units.`,
    columnsUsed: [c, u],
  };
});

export const sigmaLevelTool = analysis(
  "sigma",
  [
    { key: "defects", label: "Defects", type: "number", min: 0, defaultFrom: (ds) => columnTotal(ds, "Defects", "Defectives") },
    { key: "units", label: "Units", type: "number", min: 0, defaultFrom: (ds) => columnTotal(ds, "Sample_Size", "Units") },
    { key: "opps", label: "Opportunities per unit", type: "number", default: 1, min: 0 },
  ],
  (inp) => {
    const r = sigmaLevel(inp.num("defects"), inp.num("units"), inp.num("opps"));
    const sigmaText = r.sigmaLevel === null ? "Above 6" : fixed(r.sigmaLevel, 2);
    return {
      headline: `${int(r.dpmo)} DPMO, ${r.sigmaLevel === null ? "no defects" : `${fixed(r.sigmaLevel, 2)} sigma`}`,
      stats: [
        { label: "DPU", value: fixed(r.dpu, 4) },
        { label: "DPMO", value: int(r.dpmo) },
        { label: "Yield", value: pct(r.yield) },
        { label: "Sigma level", value: sigmaText },
      ],
      reading: "Sigma level includes the conventional 1.5σ shift for long-term data. Six Sigma performance is 3.4 DPMO.",
      notes: r.sigmaLevel === null ? ["No defects were counted, so the sigma level cannot be estimated. Collect more data."] : undefined,
      columnsUsed: [],
    };
  },
  { needsData: false },
);

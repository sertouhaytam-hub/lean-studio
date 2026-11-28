/** Forecasting tools and model comparison. */
import {
  compareForecasts, doubleExponential, doubleMovingAverage, ForecastResult, holtWinters, singleExponential, singleMovingAverage,
} from "../../stats/forecast";
import { fixed, num } from "../../lib/format";
import { analysis, numericColumn } from "../define";
import type { ChartSpec, NumberInput, Report } from "../types";

const SERIES = numericColumn("series", "Series", ["Sales"], "Rows must be in time order, oldest first.");
const PERIODS: NumberInput = { key: "periods", label: "Periods to forecast", type: "number", default: 6, integer: true, min: 1, max: 120 };
const WINDOW: NumberInput = { key: "window", label: "Window (periods averaged)", type: "number", default: 3, integer: true, min: 1 };
const SEASON: NumberInput = { key: "season", label: "Season length", type: "number", default: 4, integer: true, min: 2, help: "4 for quarterly patterns, 12 for monthly patterns in yearly data." };

function forecastChart(name: string, y: number[], r: ForecastResult): ChartSpec {
  const n = y.length;
  const total = n + r.forecast.length;
  return {
    kind: "line",
    title: `${r.method} for ${name}`,
    xLabels: Array.from({ length: total }, (_, i) => String(i + 1)),
    xTitle: "Period",
    series: [
      { name: "Actual", values: [...y, ...r.forecast.map(() => null)] },
      { name: "Fitted", values: [...r.fitted, ...r.forecast.map(() => null)], style: "dashed" },
      { name: "Forecast", values: [...y.map((_, i) => (i === n - 1 ? y[i] : null)), ...r.forecast], style: "points" },
    ],
  };
}

function accuracyStats(r: ForecastResult) {
  return [
    { label: "MAPE", value: r.accuracy.mape === null ? "—" : `${fixed(r.accuracy.mape, 1)}%` },
    { label: "MAD", value: num(r.accuracy.mad) },
    { label: "RMSE", value: num(r.accuracy.rmse) },
    { label: "Next period", value: num(r.forecast[0]) },
  ];
}

function forecastReport(name: string, y: number[], r: ForecastResult): Report {
  const params = Object.entries(r.params).filter(([k]) => k !== "window" && k !== "seasonLength");
  return {
    subtitle: `Series: ${name}, ${y.length} periods`,
    headline: `${r.method}: MAPE ${r.accuracy.mape === null ? "—" : `${fixed(r.accuracy.mape, 1)}%`}, next ${num(r.forecast[0])}`,
    stats: accuracyStats(r),
    charts: [forecastChart(name, y, r)],
    tables: [
      { caption: "Forecasts", columns: ["Period", "Forecast"], rows: r.forecast.map((f, i) => [String(y.length + i + 1), num(f)]) },
      ...(params.length ? [{ caption: "Smoothing constants (chosen to minimise squared error)", columns: ["Constant", "Value"], rows: params.map(([k, v]) => [k, fixed(v, 3)]) }] : []),
    ],
    notes: ["Accuracy is measured on one-step-ahead fitted values. Compare methods with Forecast model comparison."],
    columnsUsed: [name],
  };
}

export const smaTool = analysis("sma", [SERIES, WINDOW, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, singleMovingAverage(y, inp.num("window"), inp.num("periods")));
});

export const dmaTool = analysis("dma", [SERIES, WINDOW, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, doubleMovingAverage(y, inp.num("window"), inp.num("periods")));
});

export const sesTool = analysis("ses", [SERIES, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, singleExponential(y, inp.num("periods")));
});

export const desTool = analysis("des", [SERIES, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, doubleExponential(y, inp.num("periods")));
});

export const hwAdditiveTool = analysis("hwadd", [SERIES, SEASON, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, holtWinters(y, inp.num("season"), "additive", inp.num("periods")));
});

export const hwMultiplicativeTool = analysis("hwmult", [SERIES, SEASON, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  return forecastReport(name, y, holtWinters(y, inp.num("season"), "multiplicative", inp.num("periods")));
});

export const forecastComparisonTool = analysis("fccompare", [SERIES, SEASON, WINDOW, PERIODS], (inp) => {
  const name = inp.column("series");
  const y = inp.values("series");
  const { results, skipped } = compareForecasts(y, inp.num("season"), inp.num("window"), inp.num("periods"));
  const best = results[0];
  const baseline = results.find((r) => r.method.startsWith("Single moving average"));
  return {
    subtitle: `Series: ${name}, ${y.length} periods`,
    headline: `Best: ${best.method}, MAPE ${best.accuracy.mape === null ? "—" : `${fixed(best.accuracy.mape, 1)}%`}`,
    stats: accuracyStats(best),
    charts: [forecastChart(name, y, best)],
    tables: [{
      caption: "Methods ranked by MAPE",
      columns: ["Method", "MAPE", "MAD", "RMSE", "Next period"],
      rows: results.map((r) => [r.method, r.accuracy.mape === null ? "—" : `${fixed(r.accuracy.mape, 1)}%`, num(r.accuracy.mad), num(r.accuracy.rmse), num(r.forecast[0])]),
      highlightRow: 0,
    }],
    reading: baseline && baseline !== best && best.accuracy.mape !== null && baseline.accuracy.mape !== null
      ? `${best.method} cuts MAPE to ${fixed(best.accuracy.mape, 1)}% from ${fixed(baseline.accuracy.mape, 1)}% for the ${baseline.method.toLowerCase()}.`
      : `${best.method} has the lowest error on this series.`,
    notes: skipped.length ? [`Not run: ${skipped.join(" ")}`] : undefined,
    columnsUsed: [name],
  };
});

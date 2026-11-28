/**
 * Forecasting methods. Each returns one-step-ahead fitted values aligned with
 * the series (null where the method has no forecast yet), forecasts for the
 * next periods, the smoothing parameters used, and accuracy measures.
 */
import { mean } from "./descriptive";
import { StatsError } from "./errors";

export interface Accuracy {
  mape: number | null;
  mad: number;
  msd: number;
  rmse: number;
  n: number;
}

export interface ForecastResult {
  method: string;
  fitted: (number | null)[];
  forecast: number[];
  params: Record<string, number>;
  accuracy: Accuracy;
}

export function accuracy(actual: number[], fitted: (number | null)[]): Accuracy {
  let n = 0;
  let abs = 0;
  let sq = 0;
  let pct = 0;
  let pctN = 0;
  actual.forEach((a, i) => {
    const f = fitted[i];
    if (f === null || f === undefined) return;
    const e = a - f;
    n++;
    abs += Math.abs(e);
    sq += e * e;
    if (a !== 0) {
      pct += Math.abs(e / a);
      pctN++;
    }
  });
  if (n === 0) throw new StatsError("The series is too short for this method to produce any fitted values.");
  return { n, mad: abs / n, msd: sq / n, rmse: Math.sqrt(sq / n), mape: pctN ? (pct / pctN) * 100 : null };
}

function checkSeries(y: number[], min: number, method: string) {
  if (y.length < min) throw new StatsError(`${method} needs at least ${min} values in the series; it has ${y.length}.`);
}

function checkHorizon(h: number) {
  if (!Number.isInteger(h) || h < 1 || h > 120) throw new StatsError("Forecast periods must be a whole number from 1 to 120.");
}

/** Minimizes a loss over parameters in (0, 1) with a coarse grid followed by two finer passes. */
function optimizeUnit(dims: number, loss: (p: number[]) => number): number[] {
  let best = new Array(dims).fill(0.5);
  let bestLoss = Infinity;
  const search = (centers: number[], step: number, points: number) => {
    const offsets = Array.from({ length: points }, (_, i) => (i - (points - 1) / 2) * step);
    const recurse = (d: number, cur: number[]) => {
      if (d === dims) {
        const l = loss(cur);
        if (l < bestLoss) {
          bestLoss = l;
          best = [...cur];
        }
        return;
      }
      for (const o of offsets) {
        const v = Math.min(0.99, Math.max(0.01, centers[d] + o));
        recurse(d + 1, [...cur, v]);
      }
    };
    recurse(0, []);
  };
  search(new Array(dims).fill(0.5), 0.1, 10);
  search(best, 0.025, 9);
  search(best, 0.005, 9);
  return best;
}

const sse = (y: number[], f: (number | null)[]) => y.reduce((s, v, i) => (f[i] === null ? s : s + (v - (f[i] as number)) ** 2), 0);

export function singleMovingAverage(y: number[], window: number, horizon = 6): ForecastResult {
  checkHorizon(horizon);
  if (!Number.isInteger(window) || window < 1) throw new StatsError("The window must be a whole number of 1 or more.");
  checkSeries(y, window + 1, "A moving average");
  const fitted: (number | null)[] = y.map((_, t) => (t < window ? null : mean(y.slice(t - window, t))));
  const last = mean(y.slice(-window));
  return { method: `Single moving average (${window})`, fitted, forecast: new Array(horizon).fill(last), params: { window }, accuracy: accuracy(y, fitted) };
}

export function doubleMovingAverage(y: number[], window: number, horizon = 6): ForecastResult {
  checkHorizon(horizon);
  if (!Number.isInteger(window) || window < 2) throw new StatsError("The window must be a whole number of 2 or more.");
  checkSeries(y, 2 * window, "A double moving average");
  const m1 = y.map((_, t) => (t < window - 1 ? null : mean(y.slice(t - window + 1, t + 1))));
  const m2 = m1.map((_, t) => (t < 2 * window - 2 ? null : mean(m1.slice(t - window + 1, t + 1) as number[])));
  const a = m1.map((v, t) => (m2[t] === null ? null : 2 * (v as number) - (m2[t] as number)));
  const b = m1.map((v, t) => (m2[t] === null ? null : (2 / (window - 1)) * ((v as number) - (m2[t] as number))));
  const fitted = y.map((_, t) => (t === 0 || a[t - 1] === null ? null : (a[t - 1] as number) + (b[t - 1] as number)));
  const n = y.length - 1;
  const forecast = Array.from({ length: horizon }, (_, m) => (a[n] as number) + (b[n] as number) * (m + 1));
  return { method: `Double moving average (${window})`, fitted, forecast, params: { window }, accuracy: accuracy(y, fitted) };
}

function sesFit(y: number[], alpha: number) {
  let level = y[0];
  const fitted: (number | null)[] = [null];
  for (let t = 1; t < y.length; t++) {
    fitted.push(level);
    level = alpha * y[t] + (1 - alpha) * level;
  }
  return { fitted, level };
}

export function singleExponential(y: number[], horizon = 6, alpha?: number): ForecastResult {
  checkHorizon(horizon);
  checkSeries(y, 3, "Single exponential smoothing");
  const a = alpha ?? optimizeUnit(1, ([p]) => sse(y, sesFit(y, p).fitted))[0];
  const { fitted, level } = sesFit(y, a);
  return { method: "Single exponential smoothing", fitted, forecast: new Array(horizon).fill(level), params: { alpha: a }, accuracy: accuracy(y, fitted) };
}

function holtFit(y: number[], alpha: number, beta: number) {
  let level = y[1];
  let trend = y[1] - y[0];
  const fitted: (number | null)[] = [null, null];
  for (let t = 2; t < y.length; t++) {
    fitted.push(level + trend);
    const prev = level;
    level = alpha * y[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prev) + (1 - beta) * trend;
  }
  return { fitted, level, trend };
}

export function doubleExponential(y: number[], horizon = 6): ForecastResult {
  checkHorizon(horizon);
  checkSeries(y, 4, "Double exponential smoothing");
  const [alpha, beta] = optimizeUnit(2, ([a, b]) => sse(y, holtFit(y, a, b).fitted));
  const { fitted, level, trend } = holtFit(y, alpha, beta);
  const forecast = Array.from({ length: horizon }, (_, h) => level + (h + 1) * trend);
  return { method: "Double exponential smoothing (Holt)", fitted, forecast, params: { alpha, beta }, accuracy: accuracy(y, fitted) };
}

export type Seasonality = "additive" | "multiplicative";

function hwFit(y: number[], m: number, mode: Seasonality, alpha: number, beta: number, gamma: number) {
  const first = mean(y.slice(0, m));
  let level = first;
  let trend = (mean(y.slice(m, 2 * m)) - first) / m;
  const season = y.slice(0, m).map((v) => (mode === "additive" ? v - first : v / first));
  const fitted: (number | null)[] = new Array(m).fill(null);
  for (let t = m; t < y.length; t++) {
    const s = season[t - m];
    fitted.push(mode === "additive" ? level + trend + s : (level + trend) * s);
    const prev = level;
    level = mode === "additive" ? alpha * (y[t] - s) + (1 - alpha) * (level + trend) : alpha * (y[t] / s) + (1 - alpha) * (level + trend);
    trend = beta * (level - prev) + (1 - beta) * trend;
    season.push(mode === "additive" ? gamma * (y[t] - level) + (1 - gamma) * s : gamma * (y[t] / level) + (1 - gamma) * s);
  }
  return { fitted, level, trend, season };
}

export function holtWinters(y: number[], seasonLength: number, mode: Seasonality, horizon = 6): ForecastResult {
  checkHorizon(horizon);
  const m = seasonLength;
  if (!Number.isInteger(m) || m < 2) throw new StatsError("Season length must be a whole number of 2 or more, for example 4 for quarters or 12 for months.");
  checkSeries(y, 2 * m + 1, `Holt-Winters with a season of ${m}`);
  if (mode === "multiplicative" && y.some((v) => v <= 0)) {
    throw new StatsError("Multiplicative seasonality needs every value above zero. Use the additive method instead.");
  }
  const [alpha, beta, gamma] = optimizeUnit(3, ([a, b, g]) => sse(y, hwFit(y, m, mode, a, b, g).fitted));
  const { fitted, level, trend, season } = hwFit(y, m, mode, alpha, beta, gamma);
  const n = y.length;
  const forecast = Array.from({ length: horizon }, (_, h) => {
    const s = season[n - m + (h % m)];
    return mode === "additive" ? level + (h + 1) * trend + s : (level + (h + 1) * trend) * s;
  });
  const name = mode === "additive" ? "Holt-Winters additive" : "Holt-Winters multiplicative";
  return { method: `${name} (season ${m})`, fitted, forecast, params: { alpha, beta, gamma, seasonLength: m }, accuracy: accuracy(y, fitted) };
}

/** Runs every method that fits the series length and ranks them by MAPE (then RMSE). */
export function compareForecasts(y: number[], seasonLength: number, window: number, horizon = 6): { results: ForecastResult[]; skipped: string[] } {
  const attempts: [string, () => ForecastResult][] = [
    [`Single moving average (${window})`, () => singleMovingAverage(y, window, horizon)],
    [`Double moving average (${window})`, () => doubleMovingAverage(y, window, horizon)],
    ["Single exponential smoothing", () => singleExponential(y, horizon)],
    ["Double exponential smoothing", () => doubleExponential(y, horizon)],
    ["Holt-Winters additive", () => holtWinters(y, seasonLength, "additive", horizon)],
    ["Holt-Winters multiplicative", () => holtWinters(y, seasonLength, "multiplicative", horizon)],
  ];
  const results: ForecastResult[] = [];
  const skipped: string[] = [];
  for (const [name, run] of attempts) {
    try {
      results.push(run());
    } catch (e) {
      skipped.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (results.length === 0) throw new StatsError("No forecasting method could run on this series. It may be too short.");
  results.sort((a, b) => (a.accuracy.mape ?? Infinity) - (b.accuracy.mape ?? Infinity) || a.accuracy.rmse - b.accuracy.rmse);
  return { results, skipped };
}

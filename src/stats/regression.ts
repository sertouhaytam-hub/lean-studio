import { mean, rank } from "./descriptive";
import { fSf, pFromT } from "./distributions";
import { requireCount, StatsError } from "./errors";

export type Matrix = number[][];

export function transpose(a: Matrix): Matrix {
  return a[0].map((_, j) => a.map((row) => row[j]));
}

export function multiply(a: Matrix, b: Matrix): Matrix {
  const out: Matrix = a.map(() => new Array(b[0].length).fill(0));
  for (let i = 0; i < a.length; i++) {
    for (let k = 0; k < b.length; k++) {
      const aik = a[i][k];
      if (aik === 0) continue;
      for (let j = 0; j < b[0].length; j++) out[i][j] += aik * b[k][j];
    }
  }
  return out;
}

/** Gauss-Jordan inverse with partial pivoting. Throws when the matrix is singular. */
export function invert(m: Matrix): Matrix {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  const scale = Math.max(1e-300, ...m.flat().map(Math.abs));
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) < 1e-10 * scale) {
      throw new StatsError("The predictors are perfectly related to each other (collinear). Remove one of the overlapping predictors and run again.");
    }
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const p = a[col][col];
    for (let j = 0; j < 2 * n; j++) a[col][j] /= p;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

export interface OlsFit {
  coefficients: number[];
  se: number[];
  t: number[];
  p: number[];
  fitted: number[];
  residuals: number[];
  sse: number;
  sst: number;
  dfModel: number;
  dfError: number;
  mse: number;
  rSquared: number;
  adjRSquared: number;
  f: number;
  pF: number;
  s: number;
}

/** Ordinary least squares. X must already include the intercept column if one is wanted. */
export function ols(x: Matrix, y: number[]): OlsFit {
  const n = y.length;
  const k = x[0].length;
  if (n <= k) {
    throw new StatsError(`The model has ${k} terms but only ${n} rows. It needs more rows than terms.`);
  }
  const xt = transpose(x);
  const xtxInv = invert(multiply(xt, x));
  const xty = multiply(xt, y.map((v) => [v]));
  const beta = multiply(xtxInv, xty).map((r) => r[0]);
  const fitted = x.map((row) => row.reduce((s, v, j) => s + v * beta[j], 0));
  const residuals = y.map((v, i) => v - fitted[i]);
  const sse = residuals.reduce((s, r) => s + r * r, 0);
  const ym = mean(y);
  const sst = y.reduce((s, v) => s + (v - ym) ** 2, 0);
  const dfError = n - k;
  const dfModel = k - 1;
  const mse = sse / dfError;
  const se = xtxInv.map((row, j) => Math.sqrt(Math.max(0, row[j] * mse)));
  const t = beta.map((b, j) => (se[j] > 0 ? b / se[j] : NaN));
  const p = t.map((tv) => (Number.isFinite(tv) ? pFromT(tv, dfError, "two-sided") : NaN));
  const rSquared = sst > 0 ? 1 - sse / sst : NaN;
  const adjRSquared = sst > 0 ? 1 - (sse / dfError) / (sst / (n - 1)) : NaN;
  const f = dfModel > 0 && mse > 0 ? (sst - sse) / dfModel / mse : NaN;
  return {
    coefficients: beta, se, t, p, fitted, residuals, sse, sst, dfModel, dfError, mse,
    rSquared, adjRSquared, f, pF: Number.isFinite(f) ? fSf(f, dfModel, dfError) : NaN, s: Math.sqrt(mse),
  };
}

export interface Predictor {
  name: string;
  values: number[];
}

export interface RegressionResult extends OlsFit {
  terms: string[];
  vif: number[];
  n: number;
  equation: string;
}

export function multipleRegression(responseName: string, y: number[], predictors: Predictor[]): RegressionResult {
  if (predictors.length === 0) throw new StatsError("Choose at least one predictor.");
  requireCount(y, predictors.length + 2, "This regression");
  predictors.forEach((p) => {
    if (p.values.length !== y.length) throw new StatsError(`${p.name} has a different number of rows from ${responseName}.`);
  });
  const x = y.map((_, i) => [1, ...predictors.map((p) => p.values[i])]);
  const fit = ols(x, y);
  const vif = predictors.map((_, j) => {
    if (predictors.length < 2) return 1;
    const others = predictors.filter((__, k) => k !== j);
    const xo = y.map((__, i) => [1, ...others.map((p) => p.values[i])]);
    try {
      const r2 = ols(xo, predictors[j].values).rSquared;
      return r2 < 1 ? 1 / (1 - r2) : Infinity;
    } catch {
      return Infinity;
    }
  });
  const terms = ["Constant", ...predictors.map((p) => p.name)];
  const parts = predictors.map((p, j) => {
    const c = fit.coefficients[j + 1];
    return `${c < 0 ? "−" : "+"} ${Math.abs(c).toPrecision(4)} ${p.name}`;
  });
  const equation = `${responseName} = ${fit.coefficients[0].toPrecision(4)} ${parts.join(" ")}`;
  return { ...fit, terms, vif, n: y.length, equation };
}

export interface CorrelationResult {
  r: number;
  p: number;
  n: number;
}

export function pearson(x: number[], y: number[]): CorrelationResult {
  if (x.length !== y.length) throw new StatsError("Both columns need the same number of rows.");
  requireCount(x, 3, "A correlation");
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) throw new StatsError("One of the columns has no variation, so correlation is undefined.");
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  const n = x.length;
  const t = Math.abs(r) === 1 ? Infinity : r * Math.sqrt((n - 2) / (1 - r * r));
  return { r, n, p: Number.isFinite(t) ? pFromT(t, n - 2, "two-sided") : 0 };
}

export function spearman(x: number[], y: number[]): CorrelationResult {
  return pearson(rank(x).ranks, rank(y).ranks);
}

export function covariance(x: number[], y: number[]): number {
  if (x.length !== y.length) throw new StatsError("Both columns need the same number of rows.");
  requireCount(x, 2, "A covariance");
  const mx = mean(x);
  const my = mean(y);
  let s = 0;
  for (let i = 0; i < x.length; i++) s += (x[i] - mx) * (y[i] - my);
  return s / (x.length - 1);
}

export function simpleFit(x: number[], y: number[]): { slope: number; intercept: number; rSquared: number } {
  const fit = ols(x.map((v) => [1, v]), y);
  return { intercept: fit.coefficients[0], slope: fit.coefficients[1], rSquared: fit.rSquared };
}

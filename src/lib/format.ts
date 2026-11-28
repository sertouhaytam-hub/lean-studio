/** Number formatting shared by reports, tables and charts. */

const EN = "en-US";

/** General number: about 4 significant digits, thousands separators for big values. */
export function num(x: number | null | undefined, sig = 4): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  if (x === Infinity) return "∞";
  if (x === -Infinity) return "−∞";
  if (Math.abs(x) >= 1e5) return Math.round(x).toLocaleString(EN);
  if (x !== 0 && Math.abs(x) < 1e-4) return x.toExponential(2);
  const rounded = Number(x.toPrecision(sig));
  return rounded.toLocaleString(EN, { maximumFractionDigits: 6 }).replace("-", "−");
}

export function fixed(x: number | null | undefined, digits: number): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return num(x ?? NaN);
  return x.toLocaleString(EN, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
}

export function int(x: number): string {
  return Number.isFinite(x) ? Math.round(x).toLocaleString(EN) : num(x);
}

export function pct(x: number | null | undefined, digits = 2): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return num(x ?? NaN);
  return `${fixed(x * 100, digits)}%`;
}

export function pValue(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.001) return "< 0.001";
  return p.toFixed(3);
}

/** A p-value inside a sentence: "p = 0.359" or "p < 0.001". */
export function pText(p: number): string {
  const v = pValue(p);
  return v.startsWith("<") ? `p ${v}` : `p = ${v}`;
}

/** "a to b", or a one-sided bound when one end is infinite. */
export function interval([lo, hi]: [number, number], f: (x: number) => string = num): string {
  if (!Number.isFinite(lo) && Number.isFinite(hi)) return `≤ ${f(hi)}`;
  if (Number.isFinite(lo) && !Number.isFinite(hi)) return `≥ ${f(lo)}`;
  return `${f(lo)} to ${f(hi)}`;
}

/** Formats values of a column as percentages when it holds rates (names like Defect_Rate, values 0–1). */
export function looksLikeRate(name: string, values: number[]): boolean {
  return /rate|proportion|pct|percent|yield|share|fraction/i.test(name) && values.length > 0 && values.every((v) => v >= 0 && v <= 1);
}

export function timeLabel(d: Date): string {
  return d.toLocaleTimeString(EN, { hour: "numeric", minute: "2-digit" }).toLowerCase();
}

export function dateTimeLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(EN, { day: "numeric", month: "short" })}, ${timeLabel(d)}`;
}

import { createContext, type ReactNode } from "react";
import { niceStep } from "../../stats/descriptive";
import { STATUS } from "../../theme/phases";

/** Main data colour; the app sets it to the current phase's colour. */
export const ChartAccent = createContext("#1D5BC6");

/** Hover and focus tooltips, provided by the visual canvas. Charts work without it. */
export interface TipApi {
  show: (at: { clientX: number; clientY: number } | Element, content: ReactNode) => void;
  hide: () => void;
}

/** Spread onto an SVG mark to give it a tooltip on hover and on keyboard focus. */
export function tipHandlers(tip: TipApi | undefined, content: () => ReactNode) {
  if (!tip) return {};
  return {
    onPointerEnter: (e: { clientX: number; clientY: number }) => tip.show(e, content()),
    onPointerMove: (e: { clientX: number; clientY: number }) => tip.show(e, content()),
    onPointerLeave: () => tip.hide(),
    onFocus: (e: { currentTarget: Element }) => tip.show(e.currentTarget, content()),
    onBlur: () => tip.hide(),
  };
}

export const COLORS = {
  ink: "#111A2E",
  muted: "#5D6878",
  faint: "#8A94A3",
  /** Axis baselines. */
  axis: "#C6CDD7",
  accent: "#1D5BC6",
  warn: STATUS.warnFill,
  warnInk: STATUS.warn,
  /** Centre line: green, as in most SPC software. */
  center: STATUS.good,
  /** Control and spec limits, and out-of-control points: red. */
  limit: STATUS.badFill,
  limitInk: STATUS.bad,
  /** Zone shading warms from the centre outwards: C green, B amber, A red. */
  zone1: STATUS.badTint,
  zone2: STATUS.warnTint,
  zone3: STATUS.goodTint,
  /** Horizontal gridlines at the axis ticks. */
  grid: "#E9EDF2",
  /** Series colours differ in lightness as well as hue, and each also gets its own dash pattern. */
  series: ["#1D5BC6", "#B4470F", "#15223B", "#0F7B6C", "#7A4FB5", "#9AA8B8"],
  dashes: ["", "6 4", "2 3", "10 4 2 4", "1 4", "8 2"],
};

export const FONT = "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif";
/** Large numbers and letters inside diagrams; the same family at a heavier weight. */
export const DISPLAY_FONT = FONT;

export function linear(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v) => r0 + (v - d0) * k;
}

export function finite(values: (number | null | undefined)[]): number[] {
  return values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
}

/** Data range with padding; never zero-width. */
export function extent(values: number[], pad = 0.06): [number, number] {
  if (values.length === 0) return [0, 1];
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (lo === hi) {
    const d = Math.abs(lo) * 0.1 || 1;
    lo -= d;
    hi += d;
  }
  const span = hi - lo;
  return [lo - span * pad, hi + span * pad];
}

export function ticks(lo: number, hi: number, count = 5): number[] {
  const step = niceStep((hi - lo) / count);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

/** Polyline path that breaks at missing values. */
export function linePath(points: (readonly [number, number] | null)[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Step path for limits that can change at every point (P and U charts, stages). */
export function stepPath(values: number[], x: (i: number) => number, halfWidth: number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      pen = false;
      return;
    }
    const x0 = x(i) - halfWidth;
    const x1 = x(i) + halfWidth;
    const yy = y(v).toFixed(1);
    d += pen ? `L${x0.toFixed(1)},${yy}L${x1.toFixed(1)},${yy}` : `M${x0.toFixed(1)},${yy}L${x1.toFixed(1)},${yy}`;
    pen = true;
  });
  return d;
}

export function truncate(s: string, max = 14): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

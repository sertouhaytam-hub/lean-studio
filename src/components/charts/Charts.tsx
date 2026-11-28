/**
 * SVG charts for reports. Every chart takes plain data from a ChartSpec, so the
 * same markup renders in the app and in exported HTML reports.
 */
import { useContext } from "react";
import { normalPdf } from "../../stats/distributions";
import { num, pct } from "../../lib/format";
import { RULE_TEXT } from "../../stats/spc";
import type { ChartSpec } from "../../tools/types";
import { ChartAccent, COLORS, extent, finite, FONT, linear, linePath, stepPath, ticks, tipHandlers, truncate, type TipApi } from "./scale";

const W = 720;
const text = { fontFamily: FONT, fontSize: 11, fill: COLORS.muted } as const;

function Figure({ title, label, height, children }: { title: string; label: string; height: number; children: React.ReactNode }) {
  return (
    <figure className="chart">
      <figcaption className="chart__caption">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} className="chart__svg">
        {children}
      </svg>
    </figure>
  );
}

/** Faint horizontal lines at the axis ticks, drawn under the data. */
function Grid({ values, y, x1, x2 }: { values: number[]; y: (v: number) => number; x1: number; x2: number }) {
  return (
    <g aria-hidden="true">
      {values.map((v) => <line key={v} x1={x1} x2={x2} y1={y(v)} y2={y(v)} stroke={COLORS.grid} strokeWidth={1} />)}
    </g>
  );
}

function YAxis({ values, y, x, format }: { values: number[]; y: (v: number) => number; x: number; format: (v: number) => string }) {
  return (
    <g aria-hidden="true">
      {values.map((v) => (
        <text key={v} x={x} y={y(v) + 4} textAnchor="end" {...text}>{format(v)}</text>
      ))}
    </g>
  );
}

// ---------- Control chart ----------

type ControlSpec = Extract<ChartSpec, { kind: "control" }>;

export const CONTROL_HEIGHT = 240;

export function controlLabel(spec: ControlSpec): string {
  const s = spec.series;
  const last = s.values.length - 1;
  const f = (v: number) => (spec.percent ? pct(v, 1) : num(v, 3));
  return `${spec.title}: ${s.values.length} points, centre ${f(s.center[last])}, upper limit ${f(s.ucl[last])}, lower limit ${f(s.lcl[last])}. ${s.flags.length ? `${s.flags.length} points flagged.` : "No points flagged."}`;
}

/**
 * The control chart drawing as an SVG group, `width` × 240. Centre line green,
 * limits red and dashed, out-of-control points red with the rule numbers broken.
 */
export function ControlPlot({ spec, width = W, tip, top = 0 }: { spec: ControlSpec; width?: number; tip?: TipApi; top?: number }) {
  // Control charts keep a blue data line in every phase: red is reserved for limits and
  // out-of-control points, and the Control phase's rose would be confused with it.
  const phaseAccent = useContext(ChartAccent);
  const accent = phaseAccent === "#E11D48" || phaseAccent === "#D97706" ? COLORS.accent : phaseAccent;
  const s = spec.series;
  const n = s.values.length;
  const H = CONTROL_HEIGHT;
  const m = { l: 58, r: 92, t: spec.stageStarts ? 26 : 14, b: 28 };
  const f = (v: number) => (spec.percent ? pct(v, 1) : num(v, 3));
  const [lo, hi] = extent(finite([...s.values, ...(s.overlay ?? []), ...s.ucl, ...s.lcl, ...s.center]), 0.08);
  const y = linear(lo, hi, H - m.b, m.t);
  const band = (width - m.l - m.r) / Math.max(1, n);
  const x = (i: number) => m.l + (i + 0.5) * band;
  const flagged = new Map(s.flags.map((fl) => [fl.index, fl.rules]));
  const drawZones = s.zones && n <= 500;
  const last = n - 1;
  const tickEvery = Math.max(1, Math.ceil(n / 12));
  const pointLabel = (i: number, v: number) => {
    const rules = flagged.get(i);
    return `Point ${i + 1}: ${f(v)}${rules ? `. Out of control: ${rules.map((r) => RULE_TEXT[r - 1]).join("; ")}` : ". In control"}`;
  };
  return (
    <g transform={top ? `translate(0 ${top})` : undefined}>
      {drawZones && s.values.map((_, i) => {
        const c = s.center[i];
        const sg = s.sigma[i];
        if (!Number.isFinite(c) || !Number.isFinite(sg)) return null;
        const rows: [number, number, string][] = [[2, 3, COLORS.zone1], [1, 2, COLORS.zone2], [-1, 1, COLORS.zone3], [-2, -1, COLORS.zone2], [-3, -2, COLORS.zone1]];
        return rows.map(([a, b, fill]) => {
          const t = Math.max(m.t, Math.min(y(c + b * sg), H - m.b));
          const bottom = Math.max(m.t, Math.min(y(c + a * sg), H - m.b));
          return bottom > t ? <rect key={`${i}${a}`} x={x(i) - band / 2} y={t} width={band + 0.5} height={bottom - t} fill={fill} /> : null;
        });
      })}
      {!drawZones && <Grid values={ticks(lo, hi, 4)} y={y} x1={m.l} x2={width - m.r} />}
      <YAxis values={ticks(lo, hi, 4)} y={y} x={m.l - 8} format={f} />
      <path d={stepPath(s.ucl, x, band / 2, y)} fill="none" stroke={COLORS.limit} strokeWidth={1.5} strokeDasharray="6 4" />
      <path d={stepPath(s.lcl, x, band / 2, y)} fill="none" stroke={COLORS.limit} strokeWidth={1.5} strokeDasharray="6 4" />
      <path d={stepPath(s.center, x, band / 2, y)} fill="none" stroke={COLORS.center} strokeWidth={1.8} />
      {spec.stageStarts?.map((st) => (
        <g key={st.index}>
          {st.index > 0 && <line x1={x(st.index) - band / 2} x2={x(st.index) - band / 2} y1={m.t - 14} y2={H - m.b} stroke={COLORS.faint} strokeDasharray="3 3" />}
          <text x={x(st.index) - band / 2 + 4} y={m.t - 6} {...text} fill={COLORS.ink}>{truncate(st.name, 18)}</text>
        </g>
      ))}
      {s.overlay && <path d={linePath(s.overlay.map((v, i) => (v === null ? null : [x(i), y(v)] as const)))} fill="none" stroke={COLORS.series[1]} strokeWidth={2} strokeDasharray="5 3" />}
      <path d={linePath(s.values.map((v, i) => (v === null ? null : [x(i), y(v)] as const)))} fill="none" stroke={accent} strokeWidth={2} strokeLinejoin="round" />
      {s.values.map((v, i) => {
        if (v === null) return null;
        const rules = flagged.get(i);
        const handlers = tipHandlers(tip, () => pointLabel(i, v));
        if (rules) {
          return (
            <g key={i}>
              <rect x={x(i) - 5} y={y(v) - 5} width={10} height={10} fill={COLORS.limit} stroke="#fff" strokeWidth={1.2}
                tabIndex={tip ? 0 : undefined} aria-label={tip ? pointLabel(i, v) : undefined} {...handlers}>
                {!tip && <title>{pointLabel(i, v)}</title>}
              </rect>
              <text x={x(i)} y={y(v) - 9} textAnchor="middle" {...text} fontSize={10} fill={COLORS.limitInk} fontWeight={700}>{rules.join(",")}</text>
            </g>
          );
        }
        if (n > 120 && !tip) return null;
        return <circle key={i} cx={x(i)} cy={y(v)} r={tip ? 3.4 : 2.3} fill={accent} tabIndex={tip ? 0 : undefined} aria-label={tip ? pointLabel(i, v) : undefined} {...handlers} />;
      })}
      {Number.isFinite(s.ucl[last]) && <text x={width - m.r + 6} y={y(s.ucl[last]) + 4} {...text} fontSize={12} fill={COLORS.limitInk}>UCL {f(s.ucl[last])}</text>}
      {Number.isFinite(s.center[last]) && <text x={width - m.r + 6} y={y(s.center[last]) + 4} {...text} fontSize={12} fill={COLORS.center}>CL {f(s.center[last])}</text>}
      {Number.isFinite(s.lcl[last]) && <text x={width - m.r + 6} y={y(s.lcl[last]) + 4} {...text} fontSize={12} fill={COLORS.limitInk}>LCL {f(s.lcl[last])}</text>}
      <g aria-hidden="true">
        {s.values.map((_, i) => (i % tickEvery === 0 || i === last ? <text key={i} x={x(i)} y={H - 8} textAnchor="middle" {...text}>{i + 1}</text> : null))}
      </g>
    </g>
  );
}

function ControlChart({ spec }: { spec: ControlSpec }) {
  return (
    <Figure title={spec.title} label={controlLabel(spec)} height={CONTROL_HEIGHT}>
      <ControlPlot spec={spec} />
    </Figure>
  );
}

// ---------- Histogram ----------

function Histogram({ spec }: { spec: Extract<ChartSpec, { kind: "histogram" }> }) {
  const accent = useContext(ChartAccent);
  const H = 220;
  const m = { l: 40, r: 20, t: 22, b: 30 };
  const bins = spec.bins;
  const f = (v: number) => (spec.percent ? pct(v, 1) : num(v, 3));
  const specVals = finite([spec.specs?.lsl, spec.specs?.usl, spec.specs?.target]);
  const normalSpan = spec.normal ? [spec.normal.mean - 3.2 * spec.normal.sd, spec.normal.mean + 3.2 * spec.normal.sd] : [];
  const [lo, hi] = extent([bins[0].x0, bins[bins.length - 1].x1, ...specVals, ...normalSpan], 0.02);
  const x = linear(lo, hi, m.l, W - m.r);
  const width = bins[0].x1 - bins[0].x0;
  const curve = spec.normal
    ? Array.from({ length: 101 }, (_, k) => {
        const v = lo + ((hi - lo) * k) / 100;
        return [v, (normalPdf((v - spec.normal!.mean) / spec.normal!.sd) / spec.normal!.sd) * spec.normal!.n * width] as const;
      })
    : [];
  const maxY = Math.max(...bins.map((b) => b.count), ...curve.map((c) => c[1]));
  const y = linear(0, maxY * 1.08, H - m.b, m.t);
  const total = bins.reduce((a, b) => a + b.count, 0);
  return (
    <Figure title={spec.title} label={`${spec.title}: ${total} values in ${bins.length} bins from ${f(bins[0].x0)} to ${f(bins[bins.length - 1].x1)}.`} height={H}>
      <Grid values={ticks(0, maxY, 4).filter((t) => Number.isInteger(t) && t > 0)} y={y} x1={m.l} x2={W - m.r} />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={COLORS.axis} />
      <YAxis values={ticks(0, maxY, 4).filter((t) => Number.isInteger(t))} y={y} x={m.l - 6} format={(v) => String(v)} />
      {bins.map((b, i) => (
        <rect key={i} x={x(b.x0) + 1} y={y(b.count)} width={Math.max(0, x(b.x1) - x(b.x0) - 2)} height={H - m.b - y(b.count)} fill={accent}>
          <title>{`${f(b.x0)} to ${f(b.x1)}: ${b.count}`}</title>
        </rect>
      ))}
      {curve.length > 0 && <path d={linePath(curve.map(([v, d]) => [x(v), y(d)] as const))} fill="none" stroke={COLORS.ink} strokeWidth={1.5} />}
      {(["lsl", "usl", "target"] as const).map((k) => {
        const v = spec.specs?.[k];
        if (v === undefined) return null;
        const isTarget = k === "target";
        return (
          <g key={k}>
            <line x1={x(v)} x2={x(v)} y1={m.t - 6} y2={H - m.b} stroke={isTarget ? COLORS.center : COLORS.limit} strokeWidth={1.5} strokeDasharray={isTarget ? "2 3" : "6 4"} />
            <text x={x(v)} y={m.t - 10} textAnchor="middle" {...text} fontSize={12} fill={isTarget ? COLORS.center : COLORS.limitInk}>{k === "lsl" ? "LSL" : k === "usl" ? "USL" : "Target"} {f(v)}</text>
          </g>
        );
      })}
      <g aria-hidden="true">
        {ticks(lo, hi, 6).map((t) => <text key={t} x={x(t)} y={H - 10} textAnchor="middle" {...text}>{f(t)}</text>)}
      </g>
    </Figure>
  );
}

// ---------- Pareto ----------

function Pareto({ spec }: { spec: Extract<ChartSpec, { kind: "pareto" }> }) {
  const accent = useContext(ChartAccent);
  const items = spec.items.slice(0, 20);
  const rotate = items.length > 7;
  const H = rotate ? 270 : 240;
  const m = { l: 48, r: 48, t: 16, b: rotate ? 70 : 32 };
  const total = spec.items.reduce((s, i) => s + i.count, 0);
  const band = (W - m.l - m.r) / items.length;
  const y = linear(0, total, H - m.b, m.t);
  const yPct = linear(0, 1, H - m.b, m.t);
  let cum = 0;
  const cumPts = items.map((it, i) => {
    cum += it.count;
    return [m.l + (i + 0.5) * band, yPct(cum / total)] as const;
  });
  return (
    <Figure title={spec.title} label={`${spec.title}: ${items.map((i) => `${i.label} ${num(i.count)}`).join(", ")}.`} height={H}>
      <Grid values={ticks(0, total, 4).filter((t) => t > 0)} y={y} x1={m.l} x2={W - m.r} />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={COLORS.axis} />
      <YAxis values={ticks(0, total, 4)} y={y} x={m.l - 6} format={(v) => num(v)} />
      <g aria-hidden="true">{[0, 0.25, 0.5, 0.75, 1].map((p) => <text key={p} x={W - m.r + 6} y={yPct(p) + 4} {...text}>{Math.round(p * 100)}%</text>)}</g>
      <line x1={m.l} x2={W - m.r} y1={yPct(0.8)} y2={yPct(0.8)} stroke={COLORS.faint} strokeDasharray="4 4" />
      {items.map((it, i) => (
        <g key={it.label}>
          <rect x={m.l + i * band + band * 0.12} y={y(it.count)} width={band * 0.76} height={H - m.b - y(it.count)} fill={accent}><title>{`${it.label}: ${num(it.count)}`}</title></rect>
          <text x={m.l + (i + 0.5) * band} y={H - m.b + 14} textAnchor={rotate ? "end" : "middle"} transform={rotate ? `rotate(-35 ${m.l + (i + 0.5) * band} ${H - m.b + 14})` : undefined} {...text}>{truncate(it.label, rotate ? 16 : 12)}</text>
        </g>
      ))}
      <path d={linePath(cumPts)} fill="none" stroke={COLORS.ink} strokeWidth={1.5} />
      {cumPts.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={3} fill={COLORS.ink} />)}
    </Figure>
  );
}

// ---------- Line chart ----------

function LineChart({ spec }: { spec: Extract<ChartSpec, { kind: "line" }> }) {
  const accent = useContext(ChartAccent);
  const H = 240;
  const legend = spec.series.length > 1;
  const m = { l: 58, r: spec.refLines?.length ? 110 : 24, t: legend ? 30 : 14, b: spec.xTitle ? 42 : 28 };
  const f = (v: number) => (spec.percent ? pct(v, 1) : num(v, 3));
  const [lo, hi] = extent(finite([...spec.series.flatMap((s) => s.values), ...(spec.refLines ?? []).map((r) => r.value)]), 0.08);
  const y = linear(lo, hi, H - m.b, m.t);
  const n = spec.xLabels.length;
  const band = (W - m.l - m.r) / Math.max(1, n);
  const x = (i: number) => m.l + (i + 0.5) * band;
  const every = Math.max(1, Math.ceil(n / 14));
  return (
    <Figure title={spec.title} label={`${spec.title}: ${spec.series.map((s) => s.name).join(", ")} across ${n} ${spec.xTitle?.toLowerCase() ?? "points"}.`} height={H}>
      <Grid values={ticks(lo, hi, 4)} y={y} x1={m.l} x2={W - m.r} />
      <YAxis values={ticks(lo, hi, 4)} y={y} x={m.l - 8} format={f} />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={COLORS.axis} />
      {spec.refLines?.map((r) => (
        <g key={r.label}>
          <line x1={m.l} x2={W - m.r} y1={y(r.value)} y2={y(r.value)} stroke={COLORS.ink} strokeWidth={1.2} strokeDasharray="5 4" />
          <text x={W - m.r + 6} y={y(r.value) + 4} {...text} fill={COLORS.ink}>{truncate(r.label, 18)}</text>
        </g>
      ))}
      {spec.series.map((s, k) => {
        const color = k === 0 ? accent : COLORS.series[k % COLORS.series.length];
        const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)] as const));
        return (
          <g key={s.name}>
            {s.style !== "points" && <path d={linePath(pts)} fill="none" stroke={color} strokeWidth={2} strokeDasharray={s.style === "dashed" ? "6 4" : COLORS.dashes[k % COLORS.dashes.length] || undefined} strokeLinejoin="round" />}
            {(n <= 60 || s.style === "points") && pts.map((p, i) => (p ? <circle key={i} cx={p[0]} cy={p[1]} r={s.style === "points" ? 3.5 : 2.5} fill={color}><title>{`${s.name}, ${spec.xLabels[i]}: ${f(s.values[i] as number)}`}</title></circle> : null))}
          </g>
        );
      })}
      {legend && (
        <g aria-hidden="true">
          {spec.series.map((s, k) => (
            <g key={s.name} transform={`translate(${m.l + k * 150}, 12)`}>
              <line x1={0} x2={20} y1={0} y2={0} stroke={k === 0 ? accent : COLORS.series[k % COLORS.series.length]} strokeWidth={2} strokeDasharray={s.style === "dashed" ? "6 4" : COLORS.dashes[k % COLORS.dashes.length] || undefined} />
              <text x={26} y={4} {...text} fill={COLORS.ink}>{truncate(s.name, 18)}</text>
            </g>
          ))}
        </g>
      )}
      <g aria-hidden="true">
        {spec.xLabels.map((l, i) => (i % every === 0 || i === n - 1 ? <text key={i} x={x(i)} y={H - m.b + 16} textAnchor="middle" {...text}>{truncate(l, 12)}</text> : null))}
        {spec.xTitle && <text x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle" {...text} fill={COLORS.ink}>{spec.xTitle}</text>}
      </g>
    </Figure>
  );
}

// ---------- Scatter ----------

function Scatter({ spec }: { spec: Extract<ChartSpec, { kind: "scatter" }> }) {
  const accent = useContext(ChartAccent);
  const H = 260;
  const m = { l: 62, r: 20, t: 14, b: 42 };
  const xs = spec.points.map((p) => p.x);
  const ys = spec.points.map((p) => p.y);
  const [x0, x1] = extent(xs);
  const [y0, y1] = extent([...ys, ...(spec.refY !== undefined ? [spec.refY] : [])]);
  const x = linear(x0, x1, m.l, W - m.r);
  const y = linear(y0, y1, H - m.b, m.t);
  return (
    <Figure title={spec.title} label={`${spec.title}: ${spec.points.length} points.`} height={H}>
      <Grid values={ticks(y0, y1, 4)} y={y} x1={m.l} x2={W - m.r} />
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={COLORS.axis} />
      <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} stroke={COLORS.axis} />
      <YAxis values={ticks(y0, y1, 4)} y={y} x={m.l - 8} format={(v) => num(v, 3)} />
      {spec.refY !== undefined && <line x1={m.l} x2={W - m.r} y1={y(spec.refY)} y2={y(spec.refY)} stroke={COLORS.ink} strokeDasharray="5 4" />}
      {spec.line && <line x1={x(x0)} x2={x(x1)} y1={y(spec.line.intercept + spec.line.slope * x0)} y2={y(spec.line.intercept + spec.line.slope * x1)} stroke={COLORS.ink} strokeWidth={1.5} />}
      {spec.points.map((p, i) => <circle key={i} cx={x(p.x)} cy={y(p.y)} r={3.2} fill={accent} fillOpacity={0.85}><title>{`${num(p.x)}, ${num(p.y)}`}</title></circle>)}
      <g aria-hidden="true">
        {ticks(x0, x1, 6).map((t) => <text key={t} x={x(t)} y={H - m.b + 16} textAnchor="middle" {...text}>{num(t, 3)}</text>)}
        <text x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle" {...text} fill={COLORS.ink}>{spec.xLabel}</text>
        <text x={14} y={(m.t + H - m.b) / 2} textAnchor="middle" transform={`rotate(-90 14 ${(m.t + H - m.b) / 2})`} {...text} fill={COLORS.ink}>{truncate(spec.yLabel, 28)}</text>
      </g>
    </Figure>
  );
}

// ---------- Boxplot ----------

function BoxPlot({ spec }: { spec: Extract<ChartSpec, { kind: "box" }> }) {
  const accent = useContext(ChartAccent);
  const H = 240;
  const m = { l: 58, r: 20, t: 14, b: 32 };
  const f = (v: number) => (spec.percent ? pct(v, 1) : num(v, 3));
  const [lo, hi] = extent(spec.groups.flatMap((g) => [g.min, g.max]), 0.08);
  const y = linear(lo, hi, H - m.b, m.t);
  const band = (W - m.l - m.r) / spec.groups.length;
  const bw = Math.min(70, band * 0.45);
  return (
    <Figure title={spec.title} label={`${spec.title}: ${spec.groups.map((g) => `${g.name} median ${f(g.median)}`).join(", ")}.`} height={H}>
      <Grid values={ticks(lo, hi, 4)} y={y} x1={m.l} x2={W - m.r} />
      <YAxis values={ticks(lo, hi, 4)} y={y} x={m.l - 8} format={f} />
      {spec.groups.map((g, i) => {
        const cx = m.l + (i + 0.5) * band;
        return (
          <g key={g.name}>
            <line x1={cx} x2={cx} y1={y(g.whiskerHigh)} y2={y(g.q3)} stroke={COLORS.ink} />
            <line x1={cx} x2={cx} y1={y(g.q1)} y2={y(g.whiskerLow)} stroke={COLORS.ink} />
            <line x1={cx - bw / 4} x2={cx + bw / 4} y1={y(g.whiskerHigh)} y2={y(g.whiskerHigh)} stroke={COLORS.ink} />
            <line x1={cx - bw / 4} x2={cx + bw / 4} y1={y(g.whiskerLow)} y2={y(g.whiskerLow)} stroke={COLORS.ink} />
            <rect x={cx - bw / 2} y={y(g.q3)} width={bw} height={Math.max(1, y(g.q1) - y(g.q3))} fill={COLORS.zone3} stroke={accent} strokeWidth={1.5}>
              <title>{`${g.name}: Q1 ${f(g.q1)}, median ${f(g.median)}, Q3 ${f(g.q3)}`}</title>
            </rect>
            <line x1={cx - bw / 2} x2={cx + bw / 2} y1={y(g.median)} y2={y(g.median)} stroke={accent} strokeWidth={2.5} />
            <path d={`M${cx - 4},${y(g.mean)}L${cx},${y(g.mean) - 4}L${cx + 4},${y(g.mean)}L${cx},${y(g.mean) + 4}Z`} fill={COLORS.ink}><title>{`Mean ${f(g.mean)}`}</title></path>
            {g.outliers.map((o, k) => <circle key={k} cx={cx} cy={y(o)} r={3} fill="none" stroke={COLORS.limit} strokeWidth={1.5}><title>{`Outlier ${f(o)}`}</title></circle>)}
            <text x={cx} y={H - 10} textAnchor="middle" {...text} fill={COLORS.ink}>{truncate(g.name, 16)}</text>
          </g>
        );
      })}
    </Figure>
  );
}

// ---------- Horizontal bars ----------

function Bars({ spec }: { spec: Extract<ChartSpec, { kind: "bars" }> }) {
  const accent = useContext(ChartAccent);
  const rowH = 24;
  const m = { l: 120, r: 70, t: 10, b: 24 };
  const H = m.t + m.b + spec.bars.length * rowH;
  const maxV = Math.max(...spec.bars.map((b) => Math.abs(b.value)), spec.refLine?.value ?? 0) * 1.05 || 1;
  const x = linear(0, maxV, m.l, W - m.r);
  return (
    <Figure title={spec.title} label={`${spec.title}: ${spec.bars.map((b) => `${b.label} ${num(b.value)}`).join(", ")}.`} height={H}>
      {spec.bars.map((b, i) => (
        <g key={b.label}>
          <text x={m.l - 8} y={m.t + i * rowH + 16} textAnchor="end" {...text} fill={COLORS.ink}>{truncate(b.label, 18)}</text>
          <rect x={m.l} y={m.t + i * rowH + 4} width={Math.max(1, x(Math.abs(b.value)) - m.l)} height={rowH - 8} fill={b.highlight ? accent : COLORS.faint} />
          <text x={x(Math.abs(b.value)) + 6} y={m.t + i * rowH + 16} {...text}>{num(b.value, 3)}</text>
        </g>
      ))}
      {spec.refLine && (
        <g>
          <line x1={x(spec.refLine.value)} x2={x(spec.refLine.value)} y1={m.t} y2={H - m.b + 4} stroke={COLORS.limit} strokeDasharray="5 4" />
          <text x={x(spec.refLine.value)} y={H - 6} textAnchor="middle" {...text} fill={COLORS.limitInk}>{spec.refLine.label}</text>
        </g>
      )}
    </Figure>
  );
}

export function Chart({ spec }: { spec: ChartSpec }) {
  switch (spec.kind) {
    case "control": return <ControlChart spec={spec} />;
    case "histogram": return <Histogram spec={spec} />;
    case "pareto": return <Pareto spec={spec} />;
    case "line": return <LineChart spec={spec} />;
    case "scatter": return <Scatter spec={spec} />;
    case "box": return <BoxPlot spec={spec} />;
    case "bars": return <Bars spec={spec} />;
  }
}

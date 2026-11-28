/** Analyze phase visuals: fishbone, Pareto, scatter, box plot, multi-vari, fault tree, interrelationship digraph. */
import { KeyboardEvent, useState } from "react";
import { FISHBONE_CATEGORIES, type Cause, type CauseStatus, type Fishbone, type FishboneCategory } from "../../forms/AnalyzeForms";
import { STATUS } from "../../theme/phases";
import { COLORS, tipHandlers, ticks as niceTicks } from "../../components/charts/scale";
import { boxStats } from "../../stats/descriptive";
import { oneWayAnova } from "../../stats/anova";
import { pearson, simpleFit } from "../../stats/regression";
import { columnKind, completeRows, numericCells } from "../../data/dataset";
import { Button } from "../../components/ui";
import { fixed, int, num, pct, pText } from "../../lib/format";
import { buildFaultTree, digraphCounts, faultProbability, multiVari, type FaultNode } from "../models";
import { ArrowDef, FAINT, FONT, INK, Label, Lines, MUTED, n, rid, rowsOf, s, setRows, state, wrap } from "../kit";
import type { ExtraProps, Metric, Row, VisualDef, VisualState } from "../types";
import { worksheetImport } from "./shared";

// ---------- Fishbone (6M) ----------

const SIX_M: { form: FishboneCategory; label: string }[] = [
  { form: "People", label: "Man (people)" },
  { form: "Machine", label: "Machine" },
  { form: "Material", label: "Material" },
  { form: "Method", label: "Method" },
  { form: "Measurement", label: "Measurement" },
  { form: "Environment", label: "Mother Nature (environment)" },
];
const STATUS_TEXT: Record<CauseStatus, string> = { open: "Not tested", "ruled-out": "Ruled out", confirmed: "Confirmed" };
const statusFromText = (t: string): CauseStatus => (t === "Ruled out" ? "ruled-out" : t === "Confirmed" ? "confirmed" : "open");

export function fishboneFromForm(value: unknown): VisualState {
  const f = (value ?? {}) as Partial<Fishbone>;
  const rows: Row[] = [];
  SIX_M.forEach((c) => (f[c.form] ?? []).forEach((cause: Cause) => rows.push({ id: cause.id, category: c.label, cause: cause.text, subs: cause.subs ?? "", status: STATUS_TEXT[cause.status] ?? "Not tested", evidence: cause.evidence ?? "" })));
  return { tables: { causes: rows }, params: { problem: f.problem ?? "" } };
}

export function fishboneToForm(st: VisualState): Fishbone {
  const out = Object.fromEntries(FISHBONE_CATEGORIES.map((c) => [c, [] as Cause[]])) as unknown as Fishbone;
  rowsOf(st, "causes").forEach((r) => {
    const cat = SIX_M.find((c) => c.label === s(r.category))?.form ?? "Method";
    out[cat].push({ id: r.id, text: s(r.cause), evidence: s(r.evidence), status: statusFromText(s(r.status)), subs: s(r.subs) });
  });
  out.problem = s(st.params.problem);
  return out;
}

const FB = { w: 1200, h: 640, spineY: 320, headX: 990, ribLen: 230, ribDx: 170 };
const RIB_X = [300, 600, 900];

export const fishbone: VisualDef = {
  id: "fishbone",
  phase: "A",
  name: "Fishbone diagram",
  short: "Suspected causes under the 6Ms, each with its test result.",
  hint: "Same data as Analyze › Fishbone diagram in the workbench. Red causes are confirmed; grey struck-through causes were ruled out.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M3,20 H30" stroke={color} strokeWidth={2} />
      <path d="M30,13 H37 V27 H30 Z" fill={color} />
      {[9, 18, 26].map((x) => <path key={x} d={`M${x},20 L${x - 6},8 M${x},20 L${x - 6},32`} stroke={color} />)}
    </svg>
  ),
  tables: [{
    key: "causes",
    label: "Causes",
    addLabel: "Add a cause",
    blank: () => ({ category: "Method", cause: "", subs: "", status: "Not tested", evidence: "" }),
    fields: [
      { key: "category", label: "Category", type: "select", options: SIX_M.map((c) => c.label) },
      { key: "cause", label: "Cause", type: "text", wide: true },
      { key: "subs", label: "Sub-causes (commas)", type: "text" },
      { key: "status", label: "Status", type: "select", options: Object.values(STATUS_TEXT) },
      { key: "evidence", label: "Test and result", type: "text" },
    ],
  }],
  params: [{ key: "problem", label: "Problem (the head of the fish)", type: "text" }],
  sample: () => fishboneFromForm({
    problem: "6.4% of units fail final inspection",
    Method: [{ id: rid(), text: "Retail uses a different checklist", evidence: "2 proportions: p = 0.359", status: "ruled-out", subs: "Old revision, No sign-off" }],
    Measurement: [{ id: rid(), text: "Inspectors judge borderline units differently", evidence: "", status: "open", subs: "No limit samples" }],
    Environment: [{ id: rid(), text: "Regions differ", evidence: "Two-way ANOVA: p = 0.74", status: "ruled-out" }],
    Material: [{ id: rid(), text: "Supplier lot quality varies", evidence: "Needs a Lot column", status: "open", subs: "Resin moisture, Lot mixing" }],
    People: [{ id: rid(), text: "New starters on night shift", evidence: "", status: "open", subs: "Short training" }],
    Machine: [{ id: rid(), text: "Mould temperature drifts", evidence: "Scatter: r = 0.71", status: "confirmed", subs: "Worn heater band" }],
  }),
  link: { formId: "fishbone", fromForm: fishboneFromForm, toForm: fishboneToForm },
  size: () => ({ w: FB.w, h: FB.h }),
  Render: ({ state: st, theme, tip }) => {
    const causes = rowsOf(st, "causes");
    const problem = s(st.params.problem);
    return (
      <g>
        <line x1={40} x2={FB.headX} y1={FB.spineY} y2={FB.spineY} stroke={INK} strokeWidth={4} />
        <path d={`M${FB.headX},${FB.spineY - 80} H${FB.w - 20} V${FB.spineY + 80} H${FB.headX} Z`} fill={theme.ink} />
        <Lines x={(FB.headX + FB.w - 20) / 2} y={FB.spineY} lines={wrap(problem || "State the problem", 18, 6)} fill="#fff" weight={700} size={17} />
        {SIX_M.map((cat, i) => {
          const top = i < 3;
          const sx = RIB_X[i % 3];
          const ox = sx - FB.ribDx;
          const oy = top ? FB.spineY - FB.ribLen : FB.spineY + FB.ribLen;
          const list = causes.filter((r) => s(r.category) === cat.label);
          const shown = list.slice(0, 5);
          return (
            <g key={cat.form}>
              <line x1={ox} y1={oy} x2={sx} y2={FB.spineY} stroke={INK} strokeWidth={2.4} />
              <rect x={ox - 110} y={top ? oy - 44 : oy + 6} width={220} height={38} rx={6} fill={theme.soft} stroke={theme.color} />
              <Label x={ox} y={top ? oy - 19 : oy + 31} anchor="middle" fill={INK} weight={700} size={16}>{cat.label}</Label>
              {shown.map((r, k) => {
                const t = (k + 1) / (shown.length + 1);
                const px = ox + (sx - ox) * t;
                const py = oy + (FB.spineY - oy) * t;
                const status = statusFromText(s(r.status));
                const color = status === "confirmed" ? STATUS.bad : status === "ruled-out" ? FAINT : INK;
                const subs = s(r.subs).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 2);
                const describeCause = () => `${cat.label}: ${s(r.cause)}. ${s(r.status) || "Not tested"}${s(r.evidence) ? `. ${s(r.evidence)}` : ""}${subs.length ? `. Sub-causes: ${subs.join(", ")}` : ""}`;
                return (
                  <g key={r.id} tabIndex={0} aria-label={describeCause()} {...tipHandlers(tip, describeCause)}>
                    <line x1={px - 190} x2={px} y1={py} y2={py} stroke={color === FAINT ? FAINT : MUTED} strokeWidth={1.4} />
                    {status === "confirmed" && <circle cx={px - 197} cy={py - 6} r={6} fill={STATUS.badFill} />}
                    <text x={px - 4} y={py - 6} textAnchor="end" fontFamily={FONT} fontSize={15} fill={color} fontWeight={status === "confirmed" ? 700 : 400} textDecoration={status === "ruled-out" ? "line-through" : undefined}>{wrap(s(r.cause) || "(unnamed)", 24, 1)[0]}</text>
                    {subs.map((sub, j) => <Label key={j} x={px - 10} y={py + 16 + j * 15} anchor="end" size={13} fill={MUTED}>{`– ${wrap(sub, 26, 1)[0]}`}</Label>)}
                  </g>
                );
              })}
              {list.length > shown.length && <Label x={ox + 10} y={top ? oy + 16 : oy - 8} size={11} fill={MUTED}>{`+${list.length - shown.length} more`}</Label>}
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const causes = rowsOf(st, "causes");
    const confirmed = causes.filter((r) => s(r.status) === "Confirmed");
    const open = causes.filter((r) => s(r.status) !== "Confirmed" && s(r.status) !== "Ruled out");
    return [
      { label: "Causes", value: String(causes.length) },
      { label: "Confirmed", value: confirmed.length ? confirmed.map((r) => s(r.cause)).join(", ") : "None yet", tone: confirmed.length ? "bad" : undefined },
      { label: "Not tested yet", value: String(open.length), tone: open.length ? "warn" : "good" },
    ];
  },
};

// ---------- Pareto ----------

const PA = { w: 940, h: 430, l: 60, r: 64, t: 30, b: 70 };

function paretoItems(st: VisualState) {
  const totals = new Map<string, number>();
  rowsOf(st, "items").forEach((r) => {
    const c = n(r.count, 0);
    if (!s(r.category) || !(c > 0)) return;
    totals.set(s(r.category), (totals.get(s(r.category)) ?? 0) + c);
  });
  const items = [...totals.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  const total = items.reduce((a, b) => a + b.count, 0);
  const threshold = Math.min(100, Math.max(1, n(st.params.threshold, 80))) / 100;
  let cum = 0;
  return {
    total,
    threshold,
    items: items.map((it) => {
      const before = cum;
      cum += it.count;
      return { ...it, share: total ? it.count / total : 0, cum: total ? cum / total : 0, vital: total > 0 && before / total < threshold };
    }),
  };
}

export const pareto: VisualDef = {
  id: "pareto",
  phase: "A",
  name: "Pareto chart",
  short: "Categories ranked by count with the cumulative line, highlighting the vital few.",
  hint: "Coloured bars are the vital few that make up the first 80% (or your threshold).",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[4, 8], [11, 16], [18, 22], [25, 27], [32, 30]].map(([x, y], i) => <rect key={x} x={x} y={y} width={5} height={36 - y} fill={color} opacity={i < 2 ? 1 : 0.35} />)}
      <path d="M6,20 L13,11 L20,7 L27,5 L35,4" fill="none" stroke={INK} strokeWidth={1.4} />
    </svg>
  ),
  tables: [{ key: "items", label: "Categories", addLabel: "Add a category", blank: () => ({ category: "", count: 0 }),
    fields: [{ key: "category", label: "Category", type: "text", wide: true }, { key: "count", label: "Count", type: "number" }] }],
  params: [{ key: "measure", label: "What is counted", type: "text" }, { key: "threshold", label: "Vital-few threshold (%)", type: "number" }],
  sample: () => state({ items: [
    { category: "Short shot", count: 142 }, { category: "Flash", count: 96 }, { category: "Sink marks", count: 41 }, { category: "Warp", count: 27 },
    { category: "Burn marks", count: 18 }, { category: "Splay", count: 12 }, { category: "Contamination", count: 9 }, { category: "Other", count: 7 },
  ] }, { measure: "Defects, moulding line 2, last 4 weeks", threshold: 80 }),
  size: () => ({ w: PA.w, h: PA.h }),
  Extra: worksheetImport({ table: "items", valueField: "count", categoryField: "category", text: true, prompt: "Or total a worksheet column by category:" }),
  Render: ({ state: st, theme, tip }) => {
    const { items, total, threshold } = paretoItems(st);
    if (!items.length) return <Label x={PA.w / 2} y={PA.h / 2} anchor="middle" fill={STATUS.warn}>Add categories with counts above zero.</Label>;
    const band = (PA.w - PA.l - PA.r) / items.length;
    const yC = (c: number) => PA.h - PA.b - (c / total) * (PA.h - PA.t - PA.b);
    const yP = (p: number) => PA.h - PA.b - p * (PA.h - PA.t - PA.b);
    const rotate = items.length > 7;
    return (
      <g>
        {niceTicks(0, total, 5).map((t) => <g key={t}><line x1={PA.l} x2={PA.w - PA.r} y1={yC(t)} y2={yC(t)} stroke="#EEF1F4" /><Label x={PA.l - 8} y={yC(t) + 4} anchor="end">{int(t)}</Label></g>)}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((p) => <Label key={p} x={PA.w - PA.r + 8} y={yP(p) + 4}>{`${Math.round(p * 100)}%`}</Label>)}
        <line x1={PA.l} x2={PA.w - PA.r} y1={yP(threshold)} y2={yP(threshold)} stroke={STATUS.warnFill} strokeDasharray="6 4" strokeWidth={1.6} />
        <Label x={PA.w - PA.r - 4} y={yP(threshold) - 6} anchor="end" fill={STATUS.warn} weight={700}>{`${Math.round(threshold * 100)}%`}</Label>
        {items.map((it, i) => {
          const describeItem = () => `${it.label}: ${int(it.count)} (${pct(it.share, 1)}), cumulative ${pct(it.cum, 1)}${it.vital ? ". Vital few" : ""}`;
          const cx = PA.l + (i + 0.5) * band;
          return (
            <g key={it.label}>
              <rect x={PA.l + i * band + band * 0.12} y={yC(it.count)} width={band * 0.76} height={PA.h - PA.b - yC(it.count)} fill={it.vital ? theme.color : "#CBD3DC"} tabIndex={0} aria-label={describeItem()} {...tipHandlers(tip, describeItem)} />
              <text x={cx} y={PA.h - PA.b + 16} textAnchor={rotate ? "end" : "middle"} transform={rotate ? `rotate(-35 ${cx} ${PA.h - PA.b + 16})` : undefined} fontFamily={FONT} fontSize={12} fill={INK}>{wrap(it.label, 16, 1)[0]}</text>
            </g>
          );
        })}
        <path d={items.map((it, i) => `${i ? "L" : "M"}${PA.l + (i + 0.5) * band},${yP(it.cum)}`).join("")} fill="none" stroke={INK} strokeWidth={2} />
        {items.map((it, i) => <circle key={it.label} cx={PA.l + (i + 0.5) * band} cy={yP(it.cum)} r={3.5} fill={INK} />)}
        <Label x={PA.l} y={18} fill={INK} weight={700}>{s(st.params.measure) || "Count"}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const { items, total } = paretoItems(st);
    const vital = items.filter((i) => i.vital);
    return [
      { label: "Total", value: int(total) },
      { label: "Vital few", value: vital.map((v) => v.label).join(", ") || "—", tone: "warn" },
      { label: "Share of the vital few", value: total ? pct(vital.reduce((a, v) => a + v.count, 0) / total, 0) : "—" },
      { label: "Categories", value: String(items.length) },
    ];
  },
};

// ---------- Scatter diagram ----------

const SC = { w: 880, h: 480, l: 70, r: 30, t: 30, b: 60 };

function scatterPoints(st: VisualState) {
  return rowsOf(st, "points").map((r) => ({ x: n(r.x), y: n(r.y), label: s(r.label) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

function PairImport({ state: st, setState, project }: ExtraProps) {
  const ds = project.dataset;
  const cols = ds ? ds.columns.filter((c) => columnKind(c) === "numeric").map((c) => c.name) : [];
  const [xc, setX] = useState("");
  const [yc, setY] = useState("");
  if (!ds || cols.length < 2) return null;
  const x = cols.includes(xc) ? xc : cols[0];
  const y = cols.includes(yc) ? yc : cols[1];
  const apply = () => {
    const rows = completeRows(ds, [x, y]);
    const xs = numericCells(ds, x);
    const ys = numericCells(ds, y);
    setState({ ...setRows(st, "points", rows.map((i) => ({ id: rid(), x: xs[i], y: ys[i], label: `Row ${i + 1}` }))), params: { ...st.params, xName: x, yName: y } });
  };
  return (
    <div className="vextra">
      <span className="vextra__label">Or copy two worksheet columns:</span>
      <div className="vextra__row">
        <select className="input input--small" aria-label="X column" value={x} onChange={(e) => setX(e.target.value)}>{cols.map((c) => <option key={c} value={c}>X: {c}</option>)}</select>
        <select className="input input--small" aria-label="Y column" value={y} onChange={(e) => setY(e.target.value)}>{cols.map((c) => <option key={c} value={c}>Y: {c}</option>)}</select>
        <Button small onClick={apply}>Copy into the table</Button>
      </div>
    </div>
  );
}

export const scatter: VisualDef = {
  id: "scatter",
  phase: "A",
  name: "Scatter diagram",
  short: "Two measurements plotted together, with a trend line and correlation.",
  hint: "Hover a point for its values. Correlation shows association, not cause.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[6, 30], [10, 27], [14, 25], [17, 21], [22, 20], [25, 15], [30, 13], [33, 9], [12, 20], [27, 22]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={1.8} fill={color} />)}
      <path d="M4,32 L36,7" stroke={INK} strokeWidth={1.2} />
    </svg>
  ),
  tables: [{ key: "points", label: "Pairs", addLabel: "Add a pair", blank: () => ({ x: null, y: null, label: "" }),
    fields: [{ key: "x", label: "X", type: "number" }, { key: "y", label: "Y", type: "number" }, { key: "label", label: "Label", type: "text" }] }],
  params: [{ key: "xName", label: "X name", type: "text" }, { key: "yName", label: "Y name", type: "text" }, { key: "trend", label: "Show the trend line", type: "check" }],
  sample: () => {
    let seed = 5;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pts = Array.from({ length: 32 }, (_, i) => {
      const x = Math.round((182 + rand() * 46) * 10) / 10;
      const noise = Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
      return { x, y: Math.round((11.6 + 0.085 * (x - 180) + noise * 0.55) * 100) / 100, label: `Batch ${i + 1}` };
    });
    return state({ points: pts }, { xName: "Oven temperature (°C)", yName: "Coating thickness (µm)", trend: true });
  },
  size: () => ({ w: SC.w, h: SC.h }),
  Extra: PairImport,
  Render: ({ state: st, theme, tip }) => {
    const pts = scatterPoints(st);
    if (pts.length < 3) return <Label x={SC.w / 2} y={SC.h / 2} anchor="middle" fill={STATUS.warn}>Add at least three pairs.</Label>;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const pad = (a: number[]) => (Math.max(...a) - Math.min(...a) || 1) * 0.08;
    const x0 = Math.min(...xs) - pad(xs);
    const x1 = Math.max(...xs) + pad(xs);
    const y0 = Math.min(...ys) - pad(ys);
    const y1 = Math.max(...ys) + pad(ys);
    const X = (v: number) => SC.l + ((v - x0) / (x1 - x0)) * (SC.w - SC.l - SC.r);
    const Y = (v: number) => SC.h - SC.b - ((v - y0) / (y1 - y0)) * (SC.h - SC.t - SC.b);
    let fit: { slope: number; intercept: number } | null = null;
    try {
      fit = simpleFit(xs, ys);
    } catch {
      fit = null;
    }
    return (
      <g>
        {niceTicks(y0, y1, 5).map((t) => <g key={`y${t}`}><line x1={SC.l} x2={SC.w - SC.r} y1={Y(t)} y2={Y(t)} stroke="#EEF1F4" /><Label x={SC.l - 8} y={Y(t) + 4} anchor="end">{num(t, 4)}</Label></g>)}
        {niceTicks(x0, x1, 7).map((t) => <g key={`x${t}`}><line x1={X(t)} x2={X(t)} y1={SC.t} y2={SC.h - SC.b} stroke="#EEF1F4" /><Label x={X(t)} y={SC.h - SC.b + 18} anchor="middle">{num(t, 4)}</Label></g>)}
        {st.params.trend === true && fit && <line x1={X(x0)} x2={X(x1)} y1={Y(fit.intercept + fit.slope * x0)} y2={Y(fit.intercept + fit.slope * x1)} stroke={INK} strokeWidth={1.8} />}
        {pts.map((p, i) => {
          const describePoint = () => `${p.label || `Point ${i + 1}`}: ${s(st.params.xName) || "X"} ${num(p.x, 4)}, ${s(st.params.yName) || "Y"} ${num(p.y, 4)}`;
          return <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={5} fill={theme.color} fillOpacity={0.85} stroke="#fff" tabIndex={0} aria-label={describePoint()} {...tipHandlers(tip, describePoint)} />;
        })}
        <Label x={(SC.l + SC.w - SC.r) / 2} y={SC.h - 14} anchor="middle" fill={INK} weight={700}>{s(st.params.xName) || "X"}</Label>
        <text x={18} y={(SC.t + SC.h - SC.b) / 2} transform={`rotate(-90 18 ${(SC.t + SC.h - SC.b) / 2})`} textAnchor="middle" fontFamily={FONT} fontSize={12} fontWeight={700} fill={INK}>{s(st.params.yName) || "Y"}</text>
      </g>
    );
  },
  metrics: (st) => {
    const pts = scatterPoints(st);
    if (pts.length < 3) return [];
    try {
      const r = pearson(pts.map((p) => p.x), pts.map((p) => p.y));
      const fit = simpleFit(pts.map((p) => p.x), pts.map((p) => p.y));
      const strength = Math.abs(r.r) >= 0.7 ? "strong" : Math.abs(r.r) >= 0.4 ? "moderate" : "weak";
      return [
        { label: "Correlation r", value: `${fixed(r.r, 2)} (${strength})`, tone: r.p < 0.05 ? "warn" : undefined },
        { label: "R²", value: pct(fit.rSquared, 1) },
        { label: "Slope", value: num(fit.slope, 4) },
        { label: "Significance", value: pText(r.p), tone: r.p < 0.05 ? "warn" : "good" },
        { label: "Pairs", value: String(pts.length) },
      ];
    } catch (e) {
      return [{ label: "Correlation", value: e instanceof Error ? e.message : "Not available", tone: "warn" }];
    }
  },
};

// ---------- Box plot ----------

const BX = { w: 880, h: 460, l: 70, r: 30, t: 30, b: 60 };

function boxGroups(st: VisualState) {
  const order: string[] = [];
  const map = new Map<string, number[]>();
  rowsOf(st, "values").forEach((r) => {
    const g = s(r.group) || "All";
    const v = n(r.value);
    if (!Number.isFinite(v)) return;
    if (!map.has(g)) {
      map.set(g, []);
      order.push(g);
    }
    map.get(g)!.push(v);
  });
  return order.map((name) => ({ name, values: map.get(name)! }));
}

export const boxPlot: VisualDef = {
  id: "boxplot",
  phase: "A",
  name: "Box plot",
  short: "Median, quartiles, whiskers and outliers compared across groups.",
  hint: "Boxes span the middle half of the data; red circles are outliers beyond 1.5 × IQR. The diamond is the mean.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[8, 12, 22], [20, 8, 18], [32, 16, 26]].map(([x, a, b]) => (
        <g key={x}><line x1={x} x2={x} y1={a - 6} y2={b + 6} stroke={INK} /><rect x={x - 4} y={a} width={8} height={b - a} fill={color} opacity={0.5} stroke={color} /></g>
      ))}
    </svg>
  ),
  tables: [{ key: "values", label: "Values", addLabel: "Add a value", blank: (st) => ({ group: s(rowsOf(st, "values").at(-1)?.group), value: null }),
    fields: [{ key: "group", label: "Group", type: "text" }, { key: "value", label: "Value", type: "number" }] }],
  params: [{ key: "measure", label: "What is measured", type: "text" }, { key: "points", label: "Show individual points", type: "check" }],
  sample: () => {
    let seed = 21;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
    const rows: Record<string, number | string>[] = [];
    const spec: [string, number, number][] = [["Shift A", 41, 1.8], ["Shift B", 42.5, 2.2], ["Shift C", 45, 3.6]];
    spec.forEach(([group, m, sd]) => Array.from({ length: 20 }, () => rows.push({ group, value: Math.round((m + sd * norm()) * 10) / 10 })));
    rows.push({ group: "Shift C", value: 56.4 }, { group: "Shift A", value: 49.8 });
    return state({ values: rows }, { measure: "Changeover time (min)", points: true });
  },
  size: () => ({ w: BX.w, h: BX.h }),
  Render: ({ state: st, theme, tip }) => {
    const groups = boxGroups(st).filter((g) => g.values.length > 0);
    if (!groups.length) return <Label x={BX.w / 2} y={BX.h / 2} anchor="middle" fill={STATUS.warn}>Add values with a group name.</Label>;
    const all = groups.flatMap((g) => g.values);
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = (hi - lo || 1) * 0.08;
    const Y = (v: number) => BX.h - BX.b - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (BX.h - BX.t - BX.b);
    const band = (BX.w - BX.l - BX.r) / groups.length;
    return (
      <g>
        {niceTicks(lo - pad, hi + pad, 5).map((t) => <g key={t}><line x1={BX.l} x2={BX.w - BX.r} y1={Y(t)} y2={Y(t)} stroke="#EEF1F4" /><Label x={BX.l - 8} y={Y(t) + 4} anchor="end">{num(t, 4)}</Label></g>)}
        {groups.map((g, i) => {
          const b = boxStats(g.values);
          const cx = BX.l + (i + 0.5) * band;
          const bw = Math.min(90, band * 0.42);
          const describeBox = () => `${g.name}: n ${b.n}, median ${num(b.median, 4)}, Q1 ${num(b.q1, 4)}, Q3 ${num(b.q3, 4)}, mean ${num(b.mean, 4)}, ${b.outliers.length} outliers`;
          return (
            <g key={g.name}>
              {st.params.points === true && g.values.map((v, k) => <circle key={k} cx={cx + bw / 2 + 14 + ((k * 7919) % 17) - 8} cy={Y(v)} r={2.6} fill={theme.color} opacity={0.45} />)}
              <line x1={cx} x2={cx} y1={Y(b.whiskerHigh)} y2={Y(b.q3)} stroke={INK} strokeWidth={1.4} />
              <line x1={cx} x2={cx} y1={Y(b.q1)} y2={Y(b.whiskerLow)} stroke={INK} strokeWidth={1.4} />
              <line x1={cx - bw / 4} x2={cx + bw / 4} y1={Y(b.whiskerHigh)} y2={Y(b.whiskerHigh)} stroke={INK} strokeWidth={1.4} />
              <line x1={cx - bw / 4} x2={cx + bw / 4} y1={Y(b.whiskerLow)} y2={Y(b.whiskerLow)} stroke={INK} strokeWidth={1.4} />
              <rect x={cx - bw / 2} y={Y(b.q3)} width={bw} height={Math.max(1, Y(b.q1) - Y(b.q3))} fill={theme.soft} stroke={theme.color} strokeWidth={2} tabIndex={0} aria-label={describeBox()} {...tipHandlers(tip, describeBox)} />
              <line x1={cx - bw / 2} x2={cx + bw / 2} y1={Y(b.median)} y2={Y(b.median)} stroke={theme.ink} strokeWidth={3} />
              <path d={`M${cx - 5},${Y(b.mean)} l5,-5 l5,5 l-5,5 z`} fill={INK} />
              {b.outliers.map((o, k) => <circle key={k} cx={cx} cy={Y(o)} r={5} fill="none" stroke={COLORS.limit} strokeWidth={2} {...tipHandlers(tip, () => `${g.name} outlier: ${num(o, 4)}`)} />)}
              <Label x={cx} y={BX.h - BX.b + 20} anchor="middle" fill={INK} weight={700}>{wrap(g.name, 16, 1)[0]}</Label>
            </g>
          );
        })}
        <text x={18} y={(BX.t + BX.h - BX.b) / 2} transform={`rotate(-90 18 ${(BX.t + BX.h - BX.b) / 2})`} textAnchor="middle" fontFamily={FONT} fontSize={12} fontWeight={700} fill={INK}>{s(st.params.measure) || "Value"}</text>
      </g>
    );
  },
  metrics: (st) => {
    const groups = boxGroups(st).filter((g) => g.values.length > 0);
    if (!groups.length) return [];
    const stats = groups.map((g) => ({ name: g.name, b: boxStats(g.values) }));
    const top = [...stats].sort((a, b) => b.b.median - a.b.median)[0];
    const out: Metric[] = [
      { label: "Groups", value: String(groups.length) },
      { label: "Highest median", value: `${top.name} (${num(top.b.median, 4)})` },
      { label: "Outliers", value: String(stats.reduce((a, x) => a + x.b.outliers.length, 0)), tone: stats.some((x) => x.b.outliers.length) ? "warn" : "good" },
    ];
    if (groups.length >= 2 && groups.every((g) => g.values.length >= 2)) {
      try {
        const a = oneWayAnova(groups);
        out.push({ label: "Means differ (ANOVA)", value: pText(a.p), tone: a.p < 0.05 ? "warn" : "good" });
      } catch {
        // Not enough variation for ANOVA; the plot still stands on its own.
      }
    }
    return out;
  },
};

// ---------- Multi-vari chart ----------

const MV = { t: 70, b: 70, l: 70, h: 470, unitW: 46, gap: 40 };
const MARKERS = ["circle", "square", "triangle", "diamond"];

function mvData(st: VisualState) {
  const rows = rowsOf(st, "rows").map((r) => ({ time: s(r.time), unit: s(r.unit), position: s(r.position), value: n(r.value) }));
  return { rows, mv: multiVari(rows) };
}

function Marker({ kind, x, y, color }: { kind: string; x: number; y: number; color: string }) {
  if (kind === "square") return <rect x={x - 4} y={y - 4} width={8} height={8} fill={color} />;
  if (kind === "triangle") return <path d={`M${x},${y - 5} l5,9 h-10 z`} fill={color} />;
  if (kind === "diamond") return <path d={`M${x},${y - 5} l5,5 l-5,5 l-5,-5 z`} fill={color} />;
  return <circle cx={x} cy={y} r={4} fill={color} />;
}

export const multiVariChart: VisualDef = {
  id: "multivari",
  phase: "A",
  name: "Multi-vari chart",
  short: "Separates within-unit, unit-to-unit and over-time variation in one picture.",
  hint: "Vertical bars show spread within a unit; thin lines join unit averages; the thick line joins time averages. The biggest family is where to look for the cause.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[5, 10, 15, 23, 28, 33].map((x, i) => <line key={x} x1={x} x2={x} y1={10 + (i % 3) * 3 + (i > 2 ? 8 : 0)} y2={20 + (i % 3) * 3 + (i > 2 ? 8 : 0)} stroke={color} strokeWidth={2} />)}
      <path d="M10,17 L28,26" stroke={INK} strokeWidth={1.6} />
    </svg>
  ),
  tables: [{ key: "rows", label: "Measurements", addLabel: "Add a measurement", blank: (st) => {
    const last = rowsOf(st, "rows").at(-1);
    return { time: s(last?.time), unit: s(last?.unit), position: "", value: null };
  }, fields: [
    { key: "time", label: "Time", type: "text" }, { key: "unit", label: "Unit", type: "text" },
    { key: "position", label: "Position", type: "text" }, { key: "value", label: "Value", type: "number" },
  ] }],
  params: [{ key: "measure", label: "What is measured", type: "text" }],
  sample: () => {
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
    const times = ["08:00", "10:00", "12:00", "14:00", "16:00"];
    const drift = [0, 0.006, 0.011, 0.018, 0.024];
    const pos: [string, number][] = [["Left", -0.002], ["Centre", 0], ["Right", 0.003]];
    const rows: Record<string, string | number>[] = [];
    times.forEach((time, ti) => [1, 2, 3, 4].forEach((u) => {
      const unitShift = 0.003 * norm();
      pos.forEach(([position, pe]) => rows.push({ time, unit: `Part ${ti * 4 + u}`, position, value: Math.round((25 + drift[ti] + unitShift + pe + 0.0015 * norm()) * 10000) / 10000 }));
    }));
    return state({ rows }, { measure: "Diameter (mm)" });
  },
  size: (st) => {
    const { mv } = mvData(st);
    const units = mv ? mv.times.reduce((a, t) => a + t.units.length, 0) : 4;
    const times = mv ? mv.times.length : 1;
    return { w: Math.max(700, MV.l + units * MV.unitW + times * MV.gap + 260), h: MV.h };
  },
  Render: ({ state: st, theme, tip }) => {
    const { rows, mv } = mvData(st);
    if (!mv) return <Label x={350} y={MV.h / 2} anchor="middle" fill={STATUS.warn}>Add at least four measurements with a time and unit.</Label>;
    const positions: string[] = [];
    rows.forEach((r) => r.position && !positions.includes(r.position) && positions.push(r.position));
    const all = rows.filter((r) => Number.isFinite(r.value)).map((r) => r.value);
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = (hi - lo || 1) * 0.1;
    const Y = (v: number) => MV.h - MV.b - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (MV.h - MV.t - MV.b);
    let x = MV.l + 20;
    const timePts: [number, number][] = [];
    const groups = mv.times.map((t) => {
      const start = x;
      const unitPts = t.units.map((u) => {
        const ux = x + MV.unitW / 2;
        x += MV.unitW;
        return { u, ux };
      });
      const center = (start + x) / 2;
      timePts.push([center, Y(t.mean)]);
      x += MV.gap;
      return { t, start, end: x - MV.gap, unitPts };
    });
    const chartRight = x;
    const shares: [string, number, string][] = [["Within unit", mv.share.within, theme.color], ["Unit to unit", mv.share.between, STATUS.warnFill], ["Over time", mv.share.time, INK]];
    return (
      <g>
        {niceTicks(lo - pad, hi + pad, 5).map((tk) => <g key={tk}><line x1={MV.l} x2={chartRight} y1={Y(tk)} y2={Y(tk)} stroke="#EEF1F4" /><Label x={MV.l - 8} y={Y(tk) + 4} anchor="end">{num(tk, 5)}</Label></g>)}
        {groups.map(({ t, start, end, unitPts }) => (
          <g key={t.name}>
            <rect x={start - 8} y={MV.t - 10} width={end - start + 16} height={MV.h - MV.t - MV.b + 20} fill={theme.tint} opacity={0.6} rx={6} />
            <Label x={(start + end) / 2} y={MV.h - MV.b + 40} anchor="middle" fill={INK} weight={700}>{t.name}</Label>
            <path d={unitPts.map((p, i) => `${i ? "L" : "M"}${p.ux},${Y(p.u.mean)}`).join("")} fill="none" stroke={STATUS.warnFill} strokeWidth={1.4} />
            {unitPts.map(({ u, ux }) => {
              const describeUnit = () => `${t.name}, ${u.name}: mean ${num(u.mean, 5)}, range ${num(Math.max(...u.values) - Math.min(...u.values), 4)}`;
              return (
                <g key={u.name} tabIndex={0} aria-label={describeUnit()} {...tipHandlers(tip, describeUnit)}>
                  <line x1={ux} x2={ux} y1={Y(Math.max(...u.values))} y2={Y(Math.min(...u.values))} stroke={theme.color} strokeWidth={3} />
                  {rows.filter((r) => r.time === t.name && r.unit === u.name && Number.isFinite(r.value)).map((r, k) => (
                    <Marker key={k} kind={MARKERS[Math.max(0, positions.indexOf(r.position)) % MARKERS.length]} x={ux} y={Y(r.value)} color={theme.ink} />
                  ))}
                  <Label x={ux} y={MV.h - MV.b + 18} anchor="middle" size={10}>{u.name.replace(/^Part\s*/i, "#")}</Label>
                </g>
              );
            })}
          </g>
        ))}
        <path d={timePts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join("")} fill="none" stroke={INK} strokeWidth={3} />
        {timePts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={5} fill={INK} />)}
        <g transform={`translate(${chartRight + 20} ${MV.t})`}>
          <Label x={0} y={0} fill={INK} weight={700}>Share of total variation</Label>
          {shares.map(([label, v, color], i) => (
            <g key={label} transform={`translate(0 ${22 + i * 44})`}>
              <Label x={0} y={0} fill={INK}>{`${label} ${pct(v, 0)}`}</Label>
              <rect x={0} y={8} width={200} height={12} rx={6} fill="#EEF1F4" />
              <rect x={0} y={8} width={Math.max(2, 200 * v)} height={12} rx={6} fill={color} />
            </g>
          ))}
          {positions.length > 0 && <Label x={0} y={170} fill={INK} weight={700}>Positions</Label>}
          {positions.map((p, i) => (
            <g key={p} transform={`translate(0 ${190 + i * 20})`}>
              <Marker kind={MARKERS[i % MARKERS.length]} x={6} y={-4} color={theme.ink} />
              <Label x={18} y={0} fill={INK}>{p}</Label>
            </g>
          ))}
        </g>
        <Label x={MV.l} y={30} fill={INK} weight={700}>{s(st.params.measure) || "Value"}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const { mv } = mvData(st);
    if (!mv) return [];
    const names = { within: "Within unit", between: "Unit to unit", time: "Over time" };
    const advice = { within: "Look at things that vary across one part: fixtures, tool wear across the stroke.", between: "Look at part-to-part differences: material lots, cavities, setups.", time: "Look at what changes over the day: temperature, tool wear, shift changes." };
    return [
      { label: "Largest family", value: names[mv.largest], tone: "warn" },
      { label: "Within unit", value: pct(mv.share.within, 0) },
      { label: "Unit to unit", value: pct(mv.share.between, 0) },
      { label: "Over time", value: pct(mv.share.time, 0) },
      { label: "Where to look", value: advice[mv.largest] },
    ];
  },
};

// ---------- Fault tree ----------

const FT = { nodeW: 176, nodeH: 58, levelH: 150, leafGap: 196, top: 20 };

function faultRows(st: VisualState) {
  return rowsOf(st, "events").map((r) => ({ id: s(r.event) || r.id, label: s(r.label), parent: s(r.parent), gate: s(r.gate), p: n(r.p) }));
}

function faultLayout(st: VisualState) {
  const tree = buildFaultTree(faultRows(st));
  const pos = new Map<string, { x: number; y: number }>();
  let leaf = 0;
  const place = (nd: FaultNode): number => {
    let x: number;
    if (nd.children.length === 0) x = 40 + FT.leafGap / 2 + leaf++ * FT.leafGap;
    else {
      const xs = nd.children.map(place);
      x = (Math.min(...xs) + Math.max(...xs)) / 2;
    }
    pos.set(nd.id, { x, y: FT.top + nd.depth * FT.levelH + FT.nodeH / 2 });
    return x;
  };
  if (tree.top) place(tree.top);
  const depth = Math.max(0, ...tree.nodes.map((nd) => nd.depth));
  return { tree, pos, w: Math.max(700, 80 + leaf * FT.leafGap), h: FT.top + (depth + 1) * FT.levelH };
}

const prob = (p: number) => (!Number.isFinite(p) ? "?" : p === 0 ? "0" : p < 0.001 ? p.toExponential(1) : fixed(p, 4));

function GateSymbol({ gate, x, y, color }: { gate: string; x: number; y: number; color: string }) {
  if (gate === "AND") return <path d={`M${x - 16},${y + 30} V${y + 14} A16,16 0 0 1 ${x + 16},${y + 14} V${y + 30} Z`} fill="#fff" stroke={color} strokeWidth={2} />;
  return <path d={`M${x - 16},${y + 30} Q${x - 16},${y + 6} ${x},${y} Q${x + 16},${y + 6} ${x + 16},${y + 30} Q${x},${y + 22} ${x - 16},${y + 30} Z`} fill="#fff" stroke={color} strokeWidth={2} />;
}

export const faultTree: VisualDef = {
  id: "faulttree",
  phase: "A",
  name: "Fault tree analysis",
  short: "A top event broken down through AND and OR gates to basic causes.",
  hint: "OR gates (curved) fire when any input happens; AND gates (flat) need all inputs. The red basic event matters most to the top event.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={12} y={2} width={16} height={7} fill={color} />
      <path d="M14,20 Q14,13 20,11 Q26,13 26,20 Q20,17 14,20 Z" fill="none" stroke={color} />
      <path d="M20,9 V11 M20,18 V22 H8 V27 M20,22 H32 V27" stroke={color} fill="none" />
      <circle cx={8} cy={31} r={4} fill="none" stroke={color} /><circle cx={32} cy={31} r={4} fill="none" stroke={color} />
    </svg>
  ),
  tables: [{
    key: "events",
    label: "Events",
    addLabel: "Add an event",
    help: "Leave Parent empty for the top event. Gate applies to an event's inputs; basic events need a probability.",
    blank: (st) => ({ event: `E${rowsOf(st, "events").length + 1}`, label: "", parent: s(rowsOf(st, "events")[0]?.event), gate: "Basic", p: 0.01 }),
    fields: [
      { key: "event", label: "Id", type: "text" }, { key: "label", label: "Event", type: "text", wide: true },
      { key: "parent", label: "Parent id", type: "text" }, { key: "gate", label: "Gate", type: "select", options: ["OR", "AND", "Basic"] },
      { key: "p", label: "Probability", type: "number", step: 0.001 },
    ],
  }],
  params: [],
  sample: () => state({ events: [
    { event: "TOP", label: "Conveyor stops unplanned", parent: "", gate: "OR", p: null },
    { event: "M", label: "Motor failure", parent: "TOP", gate: "AND", p: null },
    { event: "M1", label: "Motor overheats", parent: "M", gate: "Basic", p: 0.05 },
    { event: "M2", label: "Thermal cut-out fails", parent: "M", gate: "Basic", p: 0.1 },
    { event: "C", label: "Control fault", parent: "TOP", gate: "OR", p: null },
    { event: "C1", label: "PLC fault", parent: "C", gate: "Basic", p: 0.002 },
    { event: "C2", label: "Photo-eye misread", parent: "C", gate: "Basic", p: 0.03 },
    { event: "J", label: "Product jam", parent: "TOP", gate: "OR", p: null },
    { event: "J1", label: "Oversized carton", parent: "J", gate: "Basic", p: 0.04 },
    { event: "J2", label: "Guide rail misaligned", parent: "J", gate: "Basic", p: 0.02 },
  ] }),
  size: (st) => {
    const { w, h } = faultLayout(st);
    return { w, h };
  },
  Render: ({ state: st, theme, tip }) => {
    const { tree, pos } = faultLayout(st);
    if (!tree.top) return <Label x={350} y={60} anchor="middle" fill={STATUS.warn}>Add a top event (an event with no parent).</Label>;
    const critical = tree.importance[0]?.id;
    return (
      <g>
        {tree.nodes.map((nd) => {
          const p = pos.get(nd.id)!;
          if (nd.children.length === 0) return null;
          const gy = p.y + FT.nodeH / 2 + 6;
          const busY = gy + 52;
          const xs = nd.children.map((c) => pos.get(c.id)!.x);
          return (
            <g key={`c${nd.id}`}>
              <line x1={p.x} x2={p.x} y1={p.y + FT.nodeH / 2} y2={gy} stroke={INK} strokeWidth={1.5} />
              <line x1={p.x} x2={p.x} y1={gy + 30} y2={busY} stroke={INK} strokeWidth={1.5} />
              <line x1={Math.min(...xs)} x2={Math.max(...xs)} y1={busY} y2={busY} stroke={INK} strokeWidth={1.5} />
              {nd.children.map((c) => <line key={c.id} x1={pos.get(c.id)!.x} x2={pos.get(c.id)!.x} y1={busY} y2={pos.get(c.id)!.y - FT.nodeH / 2} stroke={INK} strokeWidth={1.5} />)}
              <GateSymbol gate={nd.gate} x={p.x} y={gy} color={theme.ink} />
              <Label x={p.x + 22} y={gy + 24} size={11} weight={700} fill={theme.ink}>{nd.gate}</Label>
            </g>
          );
        })}
        {tree.nodes.map((nd) => {
          const p = pos.get(nd.id)!;
          const pv = faultProbability(nd);
          const isTop = nd === tree.top;
          const basic = nd.children.length === 0;
          const isCritical = basic && nd.id === critical;
          const describeEvent = () => `${nd.label} (${nd.id}): probability ${prob(pv)}${basic ? "" : `, ${nd.gate} gate`}${isCritical ? ". Most important basic event" : ""}`;
          return (
            <g key={nd.id} tabIndex={0} aria-label={describeEvent()} {...tipHandlers(tip, describeEvent)}>
              {basic ? (
                <ellipse cx={p.x} cy={p.y} rx={FT.nodeW / 2} ry={FT.nodeH / 2} fill="#fff" stroke={isCritical ? STATUS.badFill : theme.color} strokeWidth={isCritical ? 3 : 1.6} />
              ) : (
                <rect x={p.x - FT.nodeW / 2} y={p.y - FT.nodeH / 2} width={FT.nodeW} height={FT.nodeH} rx={6} fill={isTop ? theme.ink : theme.tint} stroke={theme.color} strokeWidth={1.6} />
              )}
              <Lines x={p.x} y={p.y - 7} lines={wrap(nd.label, 22, 2)} size={12} fill={isTop ? "#fff" : INK} weight={isTop ? 700 : 400} />
              <Label x={p.x} y={p.y + 21} anchor="middle" size={11} weight={700} fill={isTop ? "#fff" : isCritical ? STATUS.bad : MUTED}>{`p = ${prob(pv)}`}</Label>
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const { tree } = faultLayout(st);
    if (!tree.top) return [];
    const top = faultProbability(tree.top);
    const crit = tree.importance[0];
    return [
      { label: "Top event probability", value: prob(top), tone: top > 0.1 ? "bad" : top > 0.01 ? "warn" : "good" },
      { label: "Most important basic event", value: crit ? `${crit.label} (importance ${prob(crit.value)})` : "—", tone: "warn" },
      { label: "Basic events", value: String(tree.nodes.filter((nd) => nd.children.length === 0).length) },
    ];
  },
  problems: (st) => faultLayout(st).tree.problems,
};

// ---------- Interrelationship digraph ----------

const DG = { w: 900, h: 700, cx: 450, cy: 360, r: 260, nodeW: 168, nodeH: 58 };

function digraphData(st: VisualState) {
  const factors = rowsOf(st, "factors").map((r) => s(r.name)).filter(Boolean);
  const links = rowsOf(st, "links").map((r) => ({ id: r.id, from: s(r.from), to: s(r.to) })).filter((l) => l.from && l.to);
  return { factors, links, ...digraphCounts(factors, links) };
}

export const digraph: VisualDef = {
  id: "digraph",
  phase: "A",
  name: "Interrelationship digraph",
  short: "Cause-and-effect arrows between factors, showing the key drivers and outcomes.",
  hint: "Click one factor, then another, to add or remove an arrow between them. Most arrows out: key driver (green). Most arrows in: key outcome (red).",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[20, 6], [34, 18], [28, 33], [12, 33], [6, 18]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4} fill={i === 0 ? color : "none"} stroke={color} />)}
      <path d="M20,10 L32,16 M20,10 L13,30 M33,22 L29,29 M8,22 L11,29" stroke={INK} strokeWidth={1} />
    </svg>
  ),
  tables: [
    { key: "factors", label: "Factors", addLabel: "Add a factor", blank: () => ({ name: "" }), fields: [{ key: "name", label: "Factor", type: "text", wide: true }] },
    { key: "links", label: "Cause → effect arrows", addLabel: "Add an arrow", blank: (st) => ({ from: s(rowsOf(st, "factors")[0]?.name), to: s(rowsOf(st, "factors")[1]?.name) }),
      fields: [
        { key: "from", label: "Cause", type: "select", options: (st) => rowsOf(st, "factors").map((r) => s(r.name)).filter(Boolean) },
        { key: "to", label: "Effect", type: "select", options: (st) => rowsOf(st, "factors").map((r) => s(r.name)).filter(Boolean) },
      ] },
  ],
  params: [],
  sample: () => {
    const f = ["Unclear priorities", "Frequent schedule changes", "Machine breakdowns", "Material shortages", "Long setups", "Overtime fatigue", "Late deliveries"];
    const links: [number, number][] = [[0, 1], [0, 3], [1, 4], [1, 3], [1, 6], [2, 5], [2, 6], [3, 6], [4, 6], [4, 5], [5, 2]];
    return state({ factors: f.map((name) => ({ name })), links: links.map(([a, b]) => ({ from: f[a], to: f[b] })) });
  },
  size: () => ({ w: DG.w, h: DG.h }),
  Render: ({ state: st, setState, theme, tip }) => {
    const [source, setSource] = useState<string | null>(null);
    const { factors, links, counts, drivers, outcomes } = digraphData(st);
    const pos = new Map(factors.map((f, i) => {
      const a = (Math.PI * 2 * i) / Math.max(1, factors.length) - Math.PI / 2;
      return [f, { x: DG.cx + DG.r * Math.cos(a), y: DG.cy + DG.r * 0.82 * Math.sin(a) }];
    }));
    const toggle = (target: string) => {
      if (!source) return setSource(target);
      if (source === target) return setSource(null);
      const existing = rowsOf(st, "links").find((l) => s(l.from) === source && s(l.to) === target);
      setState(setRows(st, "links", existing ? rowsOf(st, "links").filter((l) => l.id !== existing.id) : [...rowsOf(st, "links"), { id: rid(), from: source, to: target }]));
      setSource(null);
    };
    const edgePoint = (from: { x: number; y: number }, to: { x: number; y: number }) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const k = Math.min(Math.abs((DG.nodeW / 2 + 6) / (dx || 1e-9)), Math.abs((DG.nodeH / 2 + 6) / (dy || 1e-9)));
      return { x: from.x + dx * k, y: from.y + dy * k };
    };
    return (
      <g>
        <defs><ArrowDef id="dg-arrow" color={MUTED} /></defs>
        {links.map((l) => {
          const a = pos.get(l.from);
          const b = pos.get(l.to);
          if (!a || !b || l.from === l.to) return null;
          const both = links.some((o) => o.from === l.to && o.to === l.from);
          const p1 = edgePoint(a, b);
          const p2 = edgePoint(b, a);
          const mx = (p1.x + p2.x) / 2 + (both ? (p2.y - p1.y) * 0.12 : 0);
          const my = (p1.y + p2.y) / 2 - (both ? (p2.x - p1.x) * 0.12 : 0);
          return <path key={l.id} d={`M${p1.x},${p1.y} Q${mx},${my} ${p2.x},${p2.y}`} fill="none" stroke={MUTED} strokeWidth={1.5} markerEnd="url(#dg-arrow)" />;
        })}
        {factors.map((f) => {
          const p = pos.get(f)!;
          const c = counts.find((x) => x.name === f)!;
          const isDriver = drivers.includes(f);
          const isOutcome = outcomes.includes(f);
          const selected = source === f;
          const describeFactor = () => `${f}: ${c.out} arrows out, ${c.in} in${isDriver ? ". Key driver" : ""}${isOutcome ? ". Key outcome" : ""}`;
          const onKey = (e: KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggle(f);
            } else if (e.key === "Escape") setSource(null);
          };
          return (
            <g key={f} className="vclick" tabIndex={0} role="button" aria-pressed={selected} aria-label={`${describeFactor()}. ${source && source !== f ? `Press Enter to toggle an arrow from ${source}.` : "Press Enter to start an arrow from here."}`}
              onClick={() => toggle(f)} onKeyDown={onKey} {...tipHandlers(tip, describeFactor)}>
              <rect x={p.x - DG.nodeW / 2} y={p.y - DG.nodeH / 2} width={DG.nodeW} height={DG.nodeH} rx={10}
                fill={selected ? theme.soft : "#fff"} stroke={isDriver ? STATUS.goodFill : isOutcome ? STATUS.badFill : theme.color} strokeWidth={isDriver || isOutcome || selected ? 3 : 1.6} />
              <Lines x={p.x} y={p.y - 7} lines={wrap(f, 22, 2)} size={12} weight={700} />
              <Label x={p.x} y={p.y + 20} anchor="middle" size={11}>{`In ${c.in}, out ${c.out}`}</Label>
              {(isDriver || isOutcome) && <Label x={p.x} y={p.y - DG.nodeH / 2 - 8} anchor="middle" size={11} weight={700} fill={isDriver ? STATUS.good : STATUS.bad}>{isDriver ? "Key driver" : "Key outcome"}</Label>}
            </g>
          );
        })}
        {source && <Label x={20} y={DG.h - 16} fill={theme.ink} weight={700}>{`Arrow from "${source}": click the effect, or the same factor to cancel.`}</Label>}
      </g>
    );
  },
  metrics: (st) => {
    const { drivers, outcomes, links, counts } = digraphData(st);
    const top = (name: string) => counts.find((c) => c.name === name);
    return [
      { label: "Key driver", value: drivers.length ? drivers.map((d) => `${d} (out ${top(d)?.out})`).join(", ") : "—", tone: "good" },
      { label: "Key outcome", value: outcomes.length ? outcomes.map((d) => `${d} (in ${top(d)?.in})`).join(", ") : "—", tone: "bad" },
      { label: "Arrows", value: String(links.length) },
    ];
  },
  problems: (st) => {
    const { factors } = digraphData(st);
    return rowsOf(st, "links").filter((l) => !factors.includes(s(l.from)) || !factors.includes(s(l.to))).map((l) => `The arrow from "${s(l.from)}" to "${s(l.to)}" names a factor that is not in the list.`);
  },
};

export const ANALYZE_VISUALS = [fishbone, pareto, scatter, boxPlot, multiVariChart, faultTree, digraph];


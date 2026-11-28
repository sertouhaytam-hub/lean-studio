/** Control phase visuals: SPC charts, Kanban board, Andon board, 5S audit. */
import { KeyboardEvent, PointerEvent, useEffect, useRef, useState } from "react";
import { STATUS } from "../../theme/phases";
import { tipHandlers } from "../../components/charts/scale";
import { ControlPlot, CONTROL_HEIGHT } from "../../components/charts/Charts";
import { cChart, ControlChartResult, individualsChart, npChart, pChart, RULE_TEXT, uChart, xbarChart } from "../../stats/spc";
import { StatsError } from "../../stats/errors";
import { mean } from "../../stats/descriptive";
import { fixed, int, num, pct } from "../../lib/format";
import { DISPLAY_FONT } from "../../components/charts/scale";
import { FONT, INK, Label, LINE, Lines, MUTED, n, param, rng, rowsOf, s, setRows, state, todayIso, addDays, updateRow, wrap } from "../kit";
import type { ExtraProps, Metric, VisualDef, VisualState } from "../types";

// ---------- SPC charts ----------

export const SPC_TYPES = ["I-MR", "X̄-R", "X̄-S", "P", "NP", "C", "U"] as const;
const SUBS = ["x1", "x2", "x3", "x4", "x5"];
const chartOf = (st: VisualState) => (SPC_TYPES as readonly string[]).includes(s(st.params.chart)) ? s(st.params.chart) : "I-MR";
const isType = (...types: string[]) => (st: VisualState) => types.includes(chartOf(st));

export interface SpcOutcome {
  result: ControlChartResult | null;
  error: string | null;
  percent: boolean;
  title: string;
}

/** Computes the chosen control chart from the tool's table with the project's run rules. */
export function spcOutcome(st: VisualState, rules: boolean[]): SpcOutcome {
  const rows = rowsOf(st, "samples");
  const chart = chartOf(st);
  const measure = s(st.params.measure) || "the measurement";
  const col = (k: string) => rows.map((r) => (Number.isFinite(n(r[k])) ? n(r[k]) : null));
  try {
    switch (chart) {
      case "I-MR":
        return { result: individualsChart(col("value"), rules), error: null, percent: false, title: `I chart of ${measure}` };
      case "X̄-R":
      case "X̄-S": {
        const groups = rows.map((r) => SUBS.map((k) => n(r[k])).filter(Number.isFinite));
        return { result: xbarChart(groups, chart === "X̄-S", rules), error: null, percent: false, title: `X̄ chart of ${measure}` };
      }
      case "P":
        return { result: pChart(col("defectives"), col("size"), rules), error: null, percent: true, title: "P chart: proportion defective" };
      case "NP":
        return { result: npChart(col("defectives"), col("size"), rules), error: null, percent: false, title: "NP chart: number defective" };
      case "C":
        return { result: cChart(col("defects"), rules), error: null, percent: false, title: "C chart: defects per sample" };
      default:
        return { result: uChart(col("defects"), col("units"), rules), error: null, percent: false, title: "U chart: defects per unit" };
    }
  } catch (e) {
    return { result: null, error: e instanceof StatsError ? e.message : "The chart could not be calculated from this data.", percent: false, title: "" };
  }
}

export function spcSignals(o: SpcOutcome): { index: number; rules: number[]; series: string }[] {
  return o.result ? o.result.series.flatMap((ser) => ser.flags.map((f) => ({ ...f, series: ser.label }))) : [];
}

export const spc: VisualDef = {
  id: "spc",
  phase: "C",
  name: "SPC control charts",
  short: "I-MR, X̄-R, X̄-S, P, NP, C and U charts with out-of-control points flagged in red.",
  hint: "Pick the chart type in the settings. Red squares break a run rule; the numbers above them are the rules broken. Rules come from Control › Control chart rules.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <line x1={2} x2={38} y1={8} y2={8} stroke={STATUS.badFill} strokeDasharray="3 2" /><line x1={2} x2={38} y1={32} y2={32} stroke={STATUS.badFill} strokeDasharray="3 2" />
      <line x1={2} x2={38} y1={20} y2={20} stroke={STATUS.goodFill} />
      <path d="M3,22 L9,16 L15,24 L21,18 L27,21 L33,6" fill="none" stroke={color} strokeWidth={1.6} />
      <rect x={31} y={4} width={4} height={4} fill={STATUS.badFill} />
    </svg>
  ),
  tables: [{
    key: "samples",
    label: "Samples in time order",
    addLabel: "Add a sample",
    blank: (st) => ({ label: String(rowsOf(st, "samples").length + 1), value: null, x1: null, x2: null, x3: null, x4: null, x5: null, defectives: null, size: param(st, "size", 200), defects: null, units: 10 }),
    fields: [
      { key: "label", label: "Sample", type: "text" },
      { key: "value", label: "Value", type: "number", showWhen: isType("I-MR") },
      ...SUBS.map((k, i) => ({ key: k, label: `x${i + 1}`, type: "number" as const, showWhen: isType("X̄-R", "X̄-S") })),
      { key: "defectives", label: "Defectives", type: "number", showWhen: isType("P", "NP") },
      { key: "size", label: "Sample size", type: "number", showWhen: isType("P", "NP") },
      { key: "defects", label: "Defects", type: "number", showWhen: isType("C", "U") },
      { key: "units", label: "Units", type: "number", showWhen: isType("U") },
    ],
  }],
  params: [
    { key: "chart", label: "Chart type", type: "select", options: [...SPC_TYPES] },
    { key: "measure", label: "What is measured", type: "text" },
  ],
  sample: () => {
    const r = rng(17);
    const rows = Array.from({ length: 30 }, (_, i) => {
      const shift = i >= 24 ? 1 : 0;
      return {
        label: String(i + 1),
        value: Math.round((500 + 1.2 * r.normal() + shift * 3.4) * 10) / 10,
        ...Object.fromEntries(SUBS.map((k) => [k, Math.round((12 + 0.05 * r.normal() + shift * 0.07) * 1000) / 1000])),
        defectives: i === 21 ? 19 : Math.max(0, Math.round(8 + 2.6 * r.normal())),
        size: 200,
        defects: i === 17 ? 14 : Math.max(0, Math.round(4 + 2 * r.normal())),
        units: 8 + Math.floor(r.next() * 5),
      };
    });
    return state({ samples: rows }, { chart: "I-MR", measure: "fill weight (g)" });
  },
  size: (st) => ({ w: 940, h: 30 + (chartOf(st).startsWith("X̄") || chartOf(st) === "I-MR" ? 2 : 1) * (CONTROL_HEIGHT + 30) }),
  Render: ({ state: st, tip, rules }) => {
    const o = spcOutcome(st, rules);
    if (!o.result) return <Lines x={470} y={120} lines={wrap(o.error ?? "No data.", 70, 4)} fill={STATUS.bad} />;
    return (
      <g>
        {o.result.series.map((ser, i) => (
          <g key={ser.label}>
            <Label x={58} y={20 + i * (CONTROL_HEIGHT + 30)} fill={INK} weight={700}>{i === 0 ? o.title : ser.label}</Label>
            <ControlPlot spec={{ kind: "control", title: i === 0 ? o.title : ser.label, series: ser, percent: i === 0 && o.percent }} width={940} tip={tip} top={26 + i * (CONTROL_HEIGHT + 30)} />
          </g>
        ))}
      </g>
    );
  },
  metrics: (st, ctx) => {
    const o = spcOutcome(st, ctx.rules);
    if (!o.result) return [];
    const signals = spcSignals(o);
    const primary = o.result.series[0];
    const last = primary.values.length - 1;
    const fmt = (v: number) => (o.percent ? pct(v, 2) : num(v, 4));
    const broken = [...new Set(signals.flatMap((x) => x.rules))].sort((a, b) => a - b);
    return [
      { label: "Process status", value: signals.length ? "Out of control" : "In control", tone: signals.length ? "bad" : "good" },
      { label: "Points flagged", value: signals.length ? signals.map((x) => x.index + 1).filter((v, i, a) => a.indexOf(v) === i).join(", ") : "None" },
      { label: "Rules broken", value: broken.length ? broken.map((r) => `${r}: ${RULE_TEXT[r - 1]}`).join("; ") : "None", tone: broken.length ? "bad" : undefined },
      { label: "Centre line", value: fmt(primary.center[last]) },
      { label: "Limits (last point)", value: `${fmt(primary.lcl[last])} to ${fmt(primary.ucl[last])}` },
    ] as Metric[];
  },
  problems: (st, ctx) => {
    const o = spcOutcome(st, ctx.rules);
    return o.error ? [o.error] : [];
  },
};

// ---------- Kanban board ----------

const COLUMNS = ["Backlog", "To do", "In progress", "Done"];
const PRIORITY: Record<string, string> = { High: STATUS.badFill, Medium: STATUS.warnFill, Low: STATUS.goodFill };
const KB = { colW: 232, gap: 16, top: 76, cardH: 66 };

export function wipLimit(st: VisualState, column: string): number | null {
  const key = column === "To do" ? "wipTodo" : column === "In progress" ? "wipDoing" : null;
  if (!key) return null;
  const v = param(st, key);
  return v > 0 ? v : null;
}

export const kanban: VisualDef = {
  id: "kanban",
  phase: "C",
  name: "Kanban board",
  short: "Pull-system board with work-in-process limits that turn red when exceeded.",
  hint: "Drag a card to another column, or focus it and use the left and right arrows. Kaizen loops opened by the Control copilot land in To do.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[2, 15, 28].map((x, i) => <g key={x}><rect x={x} y={3} width={10} height={4} fill={color} />{Array.from({ length: 3 - i }, (_, k) => <rect key={k} x={x} y={10 + k * 8} width={10} height={6} rx={1} fill="none" stroke={color} />)}</g>)}
    </svg>
  ),
  tables: [{ key: "cards", label: "Cards", addLabel: "Add a card", blank: () => ({ card: "", column: "To do", owner: "", priority: "Medium" }),
    fields: [
      { key: "card", label: "Card", type: "text", wide: true }, { key: "column", label: "Column", type: "select", options: COLUMNS },
      { key: "owner", label: "Owner", type: "text" }, { key: "priority", label: "Priority", type: "select", options: Object.keys(PRIORITY) },
    ] }],
  params: [{ key: "wipTodo", label: "WIP limit, To do", type: "number" }, { key: "wipDoing", label: "WIP limit, In progress", type: "number" }],
  sample: () => state({ cards: [
    { card: "Build the poka-yoke fixture", column: "In progress", owner: "Sam", priority: "High" },
    { card: "Pilot the fixture on line 2", column: "In progress", owner: "Lee", priority: "High" },
    { card: "Review supplier PPAP", column: "In progress", owner: "Ari", priority: "Medium" },
    { card: "Update work instruction WI-204", column: "To do", owner: "Dana", priority: "Medium" },
    { card: "Train the night shift", column: "To do", owner: "Lee", priority: "Medium" },
    { card: "Order limit samples", column: "Backlog", owner: "", priority: "Low" },
    { card: "Draft the control plan", column: "Backlog", owner: "Sam", priority: "Medium" },
    { card: "Gauge R&R on the new gauge", column: "Done", owner: "Ari", priority: "High" },
    { card: "Baseline P chart signed off", column: "Done", owner: "Sam", priority: "Low" },
  ] }, { wipTodo: 4, wipDoing: 3 }),
  size: (st) => {
    const most = Math.max(1, ...COLUMNS.map((c) => rowsOf(st, "cards").filter((r) => (s(r.column) || "Backlog") === c).length));
    return { w: 16 + COLUMNS.length * (KB.colW + KB.gap), h: KB.top + most * (KB.cardH + 10) + 20 };
  },
  Render: ({ state: st, setState, toPoint, theme, tip }) => {
    const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
    const cards = rowsOf(st, "cards");
    const colX = (i: number) => 16 + i * (KB.colW + KB.gap);
    return (
      <g>
        {COLUMNS.map((c, i) => {
          const list = cards.filter((r) => (COLUMNS.includes(s(r.column)) ? s(r.column) : "Backlog") === c);
          const limit = wipLimit(st, c);
          const over = limit !== null && list.length > limit;
          const full = limit !== null && list.length === limit;
          return (
            <g key={c}>
              {/* Navy headers, so red only ever means over the WIP limit. */}
              <rect x={colX(i)} y={10} width={KB.colW} height={56} rx={8} fill={over ? STATUS.badFill : c === "Done" ? STATUS.good : INK} />
              <Label x={colX(i) + 12} y={34} fill="#fff" weight={700} size={14}>{c}</Label>
              <Label x={colX(i) + 12} y={54} fill="#fff" size={12}>{limit !== null ? `${list.length} of ${limit}${over ? ": over the WIP limit" : full ? ": at the limit" : ""}` : `${list.length} cards`}</Label>
              {list.map((r, j) => {
                const dragging = drag?.id === r.id;
                const cx = dragging ? drag.x - drag.dx : colX(i) + 8;
                const cy = dragging ? drag.y - drag.dy : KB.top + j * (KB.cardH + 10);
                const title = s(r.card) || "Untitled card";
                const move = (d: number) => {
                  const target = COLUMNS[Math.min(COLUMNS.length - 1, Math.max(0, i + d))];
                  if (target !== c) setState(updateRow(st, "cards", r.id, { column: target }));
                };
                const onKey = (e: KeyboardEvent) => {
                  if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
                  if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
                };
                return (
                  <g key={r.id} className="vdrag" tabIndex={0} role="button" aria-label={`${title}, ${c}, ${s(r.priority) || "Medium"} priority${s(r.owner) ? `, owner ${s(r.owner)}` : ""}. Use left and right arrows to move.`} onKeyDown={onKey}
                    style={dragging ? { pointerEvents: "none" } : undefined}
                    onPointerDown={(e: PointerEvent) => {
                      e.stopPropagation();
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                      const p = toPoint(e.clientX, e.clientY);
                      setDrag({ id: r.id, x: p.x, y: p.y, dx: p.x - cx, dy: p.y - cy });
                    }}
                    onPointerMove={(e: PointerEvent) => { if (drag?.id === r.id) setDrag({ ...drag, ...toPoint(e.clientX, e.clientY) }); }}
                    onPointerUp={() => {
                      if (drag?.id === r.id) {
                        const col = Math.floor((drag.x - 16) / (KB.colW + KB.gap));
                        if (col >= 0 && col < COLUMNS.length && COLUMNS[col] !== c) setState(updateRow(st, "cards", r.id, { column: COLUMNS[col] }));
                      }
                      setDrag(null);
                    }}
                    {...(dragging ? {} : tipHandlers(tip, () => `${title} (${s(r.priority) || "Medium"} priority${s(r.owner) ? `, ${s(r.owner)}` : ""})`))}>
                    <rect x={cx} y={cy} width={KB.colW - 16} height={KB.cardH} rx={6} fill="#fff" stroke={dragging ? theme.color : LINE} strokeWidth={dragging ? 2 : 1} />
                    <rect x={cx} y={cy} width={6} height={KB.cardH} rx={3} fill={PRIORITY[s(r.priority)] ?? PRIORITY.Medium} />
                    <Lines x={cx + 16} y={cy + 24} lines={wrap(title, 25, 2)} size={13} anchor="start" />
                    <Label x={cx + 16} y={cy + KB.cardH - 9} size={11}>{s(r.owner) || "Unassigned"}</Label>
                  </g>
                );
              })}
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const cards = rowsOf(st, "cards");
    const count = (c: string) => cards.filter((r) => s(r.column) === c).length;
    const over = COLUMNS.filter((c) => {
      const l = wipLimit(st, c);
      return l !== null && count(c) > l;
    });
    return [
      { label: "In progress", value: `${count("In progress")}${wipLimit(st, "In progress") ? ` of ${wipLimit(st, "In progress")}` : ""}` },
      { label: "Done", value: cards.length ? `${count("Done")} of ${cards.length} (${pct(count("Done") / cards.length, 0)})` : "—" },
      { label: "Over the WIP limit", value: over.length ? over.join(", ") : "None", tone: over.length ? "bad" : "good" },
    ];
  },
};

// ---------- Andon board ----------

const STATUSES = ["Running", "Warning", "Stopped"];
const LIGHT: Record<string, string> = { Stopped: "#EF4444", Warning: "#F59E0B", Running: "#22C55E" };

function andonKpis(st: VisualState) {
  const rows = rowsOf(st, "stations").filter((r) => s(r.station));
  const output = rows.reduce((a, r) => a + n(r.output, 0), 0);
  const target = rows.reduce((a, r) => a + n(r.target, 0), 0);
  const stopped = rows.filter((r) => s(r.status) === "Stopped");
  const warning = rows.filter((r) => s(r.status) === "Warning");
  const availability = rows.length ? 1 - stopped.length / rows.length : 0;
  const performance = target > 0 ? Math.min(1, output / target) : 0;
  const quality = Math.min(100, Math.max(0, param(st, "quality", 100))) / 100;
  return { rows, output, target, stopped, warning, availability, performance, quality, oee: availability * performance * quality };
}

function LiveFeed({ state: st, setState }: ExtraProps) {
  const latest = useRef(st);
  latest.current = st;
  const live = st.params.live === true;
  useEffect(() => {
    if (!live) return;
    const r = rng(Date.now() % 100000);
    const timer = window.setInterval(() => {
      const cur = latest.current;
      const rows = rowsOf(cur, "stations").map((row) => {
        let status = s(row.status) || "Running";
        const roll = r.next();
        if (status === "Stopped" && roll < 0.25) status = "Running";
        else if (status === "Running" && roll < 0.03) status = "Stopped";
        else if (status === "Running" && roll < 0.08) status = "Warning";
        else if (status === "Warning" && roll < 0.3) status = "Running";
        const add = status === "Running" ? Math.round(r.next() * 3) : status === "Warning" ? Math.round(r.next()) : 0;
        return { ...row, status, output: n(row.output, 0) + add, issue: status === "Stopped" && !s(row.issue) ? "Stopped: awaiting response" : status === "Running" ? "" : s(row.issue) };
      });
      setState(setRows(cur, "stations", rows));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [live, setState]);
  return (
    <p className="muted small vextra">{live ? "Demo feed is on: outputs and statuses change every 2 seconds with made-up data. Turn it off in the settings below." : "Turn on Demo feed in the settings to see the board update live with made-up data."}</p>
  );
}

export const andon: VisualDef = {
  id: "andon",
  phase: "C",
  name: "Andon board",
  short: "Shop-floor status lights, KPI scorecards and alert banners.",
  hint: "Click a station's lights to change its status. The alert banner and KPIs update immediately.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={4} y={4} width={32} height={26} rx={3} fill={INK} />
      {[["#EF4444", 12], ["#F59E0B", 20], ["#22C55E", 28]].map(([c, x]) => <circle key={String(x)} cx={Number(x)} cy={17} r={3} fill={String(c)} />)}
      <rect x={18} y={30} width={4} height={6} fill={color} />
    </svg>
  ),
  tables: [{ key: "stations", label: "Stations", addLabel: "Add a station", blank: () => ({ station: "", status: "Running", output: 0, target: 100, issue: "" }),
    fields: [
      { key: "station", label: "Station", type: "text" }, { key: "status", label: "Status", type: "select", options: STATUSES },
      { key: "output", label: "Output", type: "number" }, { key: "target", label: "Target", type: "number" }, { key: "issue", label: "Issue", type: "text", wide: true },
    ] }],
  params: [
    { key: "line", label: "Line name", type: "text" }, { key: "shift", label: "Shift", type: "text" },
    { key: "quality", label: "First-pass quality (%)", type: "number" }, { key: "live", label: "Demo feed (made-up live updates)", type: "check" },
  ],
  sample: () => state({ stations: [
    { station: "Cutting", status: "Running", output: 412, target: 440, issue: "" },
    { station: "Pressing", status: "Running", output: 398, target: 440, issue: "" },
    { station: "Welding", status: "Warning", output: 351, target: 440, issue: "Wire feed slipping" },
    { station: "Painting", status: "Running", output: 405, target: 440, issue: "" },
    { station: "Assembly", status: "Stopped", output: 322, target: 440, issue: "Missing clips, waiting on stores" },
    { station: "Packing", status: "Running", output: 318, target: 440, issue: "" },
  ] }, { line: "Line 3", shift: "Day shift", quality: 98.4, live: false }),
  size: (st) => ({ w: 1000, h: 300 + Math.ceil(Math.max(1, rowsOf(st, "stations").length) / 3) * 170 }),
  Extra: LiveFeed,
  Render: ({ state: st, setState, tip }) => {
    const k = andonKpis(st);
    const W = 1000;
    const H = 300 + Math.ceil(Math.max(1, k.rows.length) / 3) * 170;
    const banner = k.stopped.length
      ? { fill: "#B91C1C", text: `Stopped: ${k.stopped.map((r) => `${s(r.station)}${s(r.issue) ? ` (${s(r.issue)})` : ""}`).join("; ")}` }
      : k.warning.length
        ? { fill: "#B45309", text: `Warning: ${k.warning.map((r) => `${s(r.station)}${s(r.issue) ? ` (${s(r.issue)})` : ""}`).join("; ")}` }
        : { fill: "#15803D", text: "All stations running" };
    const tile = (label: string, value: string, ratio: number) => ({ label, value, color: ratio >= 0.85 ? "#22C55E" : ratio >= 0.7 ? "#F59E0B" : "#EF4444" });
    const tiles = [
      tile("Output against target", k.target ? pct(k.output / k.target, 0) : "—", k.target ? k.output / k.target : 0),
      tile("Stations running", `${k.rows.length - k.stopped.length} of ${k.rows.length}`, k.availability),
      tile("OEE estimate", pct(k.oee, 0), k.oee / 0.85),
      tile("First-pass quality", pct(k.quality, 1), k.quality >= 0.98 ? 1 : k.quality >= 0.95 ? 0.8 : 0.5),
    ];
    const cycle = (id: string, current: string) => setState(updateRow(st, "stations", id, { status: STATUSES[(STATUSES.indexOf(current) + 1) % STATUSES.length] }));
    return (
      <g>
        <rect x={0} y={0} width={W} height={H} rx={18} fill={INK} />
        <text x={28} y={44} fontFamily={DISPLAY_FONT} fontWeight={600} fontSize={26} fill="#fff">{s(st.params.line) || "Line"}</text>
        <text x={28} y={68} fontFamily={FONT} fontSize={14} fill="#C9D6EA">{s(st.params.shift) || ""}</text>
        {st.params.live === true && <g><rect x={W - 140} y={24} width={112} height={28} rx={14} fill="#334155" /><text x={W - 84} y={43} textAnchor="middle" fontFamily={FONT} fontSize={13} fill="#fff">Demo feed</text></g>}
        <rect x={20} y={86} width={W - 40} height={44} rx={10} fill={banner.fill} />
        <text x={40} y={114} fontFamily={FONT} fontSize={16} fontWeight={700} fill="#fff">{wrap(banner.text, 100, 1)[0]}</text>
        {tiles.map((t, i) => (
          <g key={t.label} transform={`translate(${20 + i * ((W - 40) / 4)} 146)`}>
            <rect x={0} y={0} width={(W - 40) / 4 - 12} height={96} rx={10} fill="#1E2E4F" />
            <rect x={0} y={0} width={6} height={96} rx={3} fill={t.color} />
            <text x={20} y={30} fontFamily={FONT} fontSize={13} fill="#C9D6EA">{t.label}</text>
            <text x={20} y={74} fontFamily={DISPLAY_FONT} fontWeight={600} fontSize={34} fill={t.color}>{t.value}</text>
          </g>
        ))}
        {k.rows.map((r, i) => {
          const x = 20 + (i % 3) * ((W - 40) / 3);
          const y = 262 + Math.floor(i / 3) * 170;
          const status = STATUSES.includes(s(r.status)) ? s(r.status) : "Running";
          const ratio = n(r.target, 0) > 0 ? n(r.output, 0) / n(r.target, 0) : 0;
          const describeStation = () => `${s(r.station)}: ${status}. ${int(n(r.output, 0))} of ${int(n(r.target, 0))}${s(r.issue) ? `. ${s(r.issue)}` : ""}`;
          const onKey = (e: KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              cycle(r.id, status);
            }
          };
          return (
            <g key={r.id}>
              <rect x={x} y={y} width={(W - 40) / 3 - 14} height={152} rx={12} fill="#1E2E4F" stroke={status === "Stopped" ? "#EF4444" : status === "Warning" ? "#F59E0B" : "#2C3E63"} strokeWidth={status === "Running" ? 1 : 3} />
              <g className="vclick" tabIndex={0} role="button" aria-label={`${describeStation()}. Press Enter to change the status.`} onClick={() => cycle(r.id, status)} onKeyDown={onKey} {...tipHandlers(tip, describeStation)}>
                <rect x={x + 16} y={y + 14} width={34} height={104} rx={17} fill="#0B1222" />
                {(["Stopped", "Warning", "Running"] as const).map((lamp, li) => (
                  <circle key={lamp} cx={x + 33} cy={y + 34 + li * 32} r={12} fill={LIGHT[lamp]} opacity={lamp === status ? 1 : 0.18} />
                ))}
              </g>
              <text x={x + 64} y={y + 34} fontFamily={FONT} fontSize={17} fontWeight={700} fill="#fff">{wrap(s(r.station), 18, 1)[0]}</text>
              <text x={x + 64} y={y + 56} fontFamily={FONT} fontSize={13} fill={LIGHT[status]}>{status}</text>
              <text x={x + 64} y={y + 84} fontFamily={FONT} fontSize={13} fill="#C9D6EA">{`${int(n(r.output, 0))} of ${int(n(r.target, 0))}`}</text>
              <rect x={x + 64} y={y + 92} width={(W - 40) / 3 - 96} height={8} rx={4} fill="#0B1222" />
              <rect x={x + 64} y={y + 92} width={((W - 40) / 3 - 96) * Math.min(1, ratio)} height={8} rx={4} fill={ratio >= 0.85 ? "#22C55E" : ratio >= 0.7 ? "#F59E0B" : "#EF4444"} />
              {s(r.issue) && <text x={x + 64} y={y + 126} fontFamily={FONT} fontSize={12} fill="#FDE68A">{wrap(s(r.issue), 26, 1)[0]}</text>}
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const k = andonKpis(st);
    return [
      { label: "Stopped", value: k.stopped.length ? k.stopped.map((r) => s(r.station)).join(", ") : "None", tone: k.stopped.length ? "bad" : "good" },
      { label: "Warnings", value: k.warning.length ? k.warning.map((r) => s(r.station)).join(", ") : "None", tone: k.warning.length ? "warn" : "good" },
      { label: "Output against target", value: k.target ? pct(k.output / k.target, 0) : "—" },
      { label: "OEE estimate", value: pct(k.oee, 0), tone: k.oee >= 0.85 ? "good" : k.oee >= 0.65 ? "warn" : "bad" },
    ];
  },
};

// ---------- 5S audit ----------

export const PILLARS = ["Sort", "Set in order", "Shine", "Standardize", "Sustain"];
const HIST_KEYS = ["sort", "set", "shine", "standardize", "sustain"];

export function pillarScores(st: VisualState): number[] {
  return PILLARS.map((p) => {
    const vals = rowsOf(st, "items").filter((r) => s(r.pillar) === p).map((r) => n(r.score)).filter(Number.isFinite);
    return vals.length ? mean(vals) : 0;
  });
}

const scoreColor = (v: number, target: number) => (v >= target ? STATUS.goodFill : v >= target - 1.5 ? STATUS.warnFill : STATUS.badFill);

export const fiveS: VisualDef = {
  id: "fives",
  phase: "C",
  name: "5S audit",
  short: "Sort, Set in order, Shine, Standardize and Sustain scores with a radar and trend.",
  hint: "Score each checklist item from 0 to 5. The radar compares this audit (filled) with the last one (dashed) and the target (green).",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20,3 L37,15 L30,36 L10,36 L3,15 Z" fill="none" stroke={INK} strokeWidth={0.8} />
      <path d="M20,9 L31,17 L26,30 L13,31 L9,17 Z" fill={color} opacity={0.55} stroke={color} />
    </svg>
  ),
  tables: [
    { key: "items", label: "Checklist", addLabel: "Add a checklist item", blank: () => ({ pillar: "Sort", item: "", score: 3 }),
      fields: [{ key: "pillar", label: "Pillar", type: "select", options: PILLARS }, { key: "item", label: "Item", type: "text", wide: true }, { key: "score", label: "Score (0–5)", type: "number" }] },
    { key: "history", label: "Earlier audits", addLabel: "Add an audit", blank: (st) => ({ date: addDays(s(rowsOf(st, "history").at(-1)?.date) || todayIso(), 30), sort: 3, set: 3, shine: 3, standardize: 3, sustain: 3 }),
      fields: [{ key: "date", label: "Date", type: "date" }, ...PILLARS.map((p, i) => ({ key: HIST_KEYS[i], label: p, type: "number" as const }))] },
  ],
  params: [{ key: "area", label: "Area", type: "text" }, { key: "auditor", label: "Auditor", type: "text" }, { key: "target", label: "Target score (0–5)", type: "number" }],
  sample: () => {
    const items: [string, string, number][] = [
      ["Sort", "Only needed tools at the workstation", 4], ["Sort", "No unused material on the floor", 3], ["Sort", "Red-tag area reviewed weekly", 4],
      ["Set in order", "Shadow boards complete", 4], ["Set in order", "Floor markings intact", 3], ["Set in order", "Labels on every rack location", 4],
      ["Shine", "Machines clean, no leaks", 3], ["Shine", "Cleaning schedule followed", 2], ["Shine", "Inspection during cleaning recorded", 2],
      ["Standardize", "Standard work posted and current", 3], ["Standardize", "Visual controls show normal and abnormal", 3],
      ["Sustain", "Audit done on schedule", 4], ["Sustain", "Actions from the last audit closed", 2], ["Sustain", "Team trained on 5S", 3],
    ];
    const start = addDays(todayIso(), -120);
    const history = [[2.5, 2.2, 1.8, 2.0, 1.6], [3.0, 2.8, 2.2, 2.4, 2.1], [3.4, 3.2, 2.4, 2.8, 2.6], [3.6, 3.5, 2.5, 3.0, 2.9]].map((v, i) => ({ date: addDays(start, i * 30), ...Object.fromEntries(HIST_KEYS.map((k, j) => [k, v[j]])) }));
    return state({ items: items.map(([pillar, item, score]) => ({ pillar, item, score })), history }, { area: "Weld cell 2", auditor: "Sam Patel", target: 4 });
  },
  size: () => ({ w: 1000, h: 600 }),
  Render: ({ state: st, theme, tip }) => {
    const scores = pillarScores(st);
    const target = Math.min(5, Math.max(0, param(st, "target", 4)));
    const hist = rowsOf(st, "history");
    const prev = hist.at(-1);
    const prevScores = prev ? HIST_KEYS.map((k) => n(prev[k], 0)) : null;
    const C = { x: 270, y: 310, r: 200 };
    const pt = (i: number, v: number) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      return [C.x + Math.cos(a) * (C.r * v) / 5, C.y + Math.sin(a) * (C.r * v) / 5] as const;
    };
    const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
    const overall = scores.reduce((a, b) => a + b, 0) / 5;
    const trend = [...hist.map((h) => HIST_KEYS.reduce((a, k) => a + n(h[k], 0), 0) / 5), overall];
    return (
      <g>
        <Label x={20} y={32} fill={INK} weight={700} size={16}>{`${s(st.params.area) || "Area"}: 5S audit`}</Label>
        {[1, 2, 3, 4, 5].map((ring) => <polygon key={ring} points={poly(Array(5).fill(ring))} fill="none" stroke={LINE} />)}
        {PILLARS.map((p, i) => {
          const [x, y] = pt(i, 5.6);
          const [ax, ay] = pt(i, 5);
          return <g key={p}><line x1={C.x} y1={C.y} x2={ax} y2={ay} stroke={LINE} /><Label x={x} y={y + 4} anchor="middle" fill={INK} weight={700}>{p}</Label></g>;
        })}
        <polygon points={poly(Array(5).fill(target))} fill="none" stroke={STATUS.goodFill} strokeWidth={2} strokeDasharray="6 4" />
        {prevScores && <polygon points={poly(prevScores)} fill="none" stroke={MUTED} strokeWidth={1.5} strokeDasharray="3 3" />}
        <polygon points={poly(scores)} fill={theme.color} fillOpacity={0.22} stroke={theme.color} strokeWidth={2.5} />
        {scores.map((v, i) => {
          const [x, y] = pt(i, v);
          return <circle key={i} cx={x} cy={y} r={5} fill={theme.ink} {...tipHandlers(tip, () => `${PILLARS[i]}: ${fixed(v, 1)} of 5${prevScores ? ` (last audit ${fixed(prevScores[i], 1)})` : ""}`)} />;
        })}
        <g transform="translate(560 70)">
          <Label x={0} y={0} fill={INK} weight={700}>Overall</Label>
          <text x={0} y={56} fontFamily={DISPLAY_FONT} fontWeight={600} fontSize={48} fill={scoreColor(overall, target)}>{pct(overall / 5, 0)}</text>
          <Label x={150} y={50} fill={MUTED}>{`${fixed(overall, 1)} of 5, target ${fixed(target, 1)}`}</Label>
          {PILLARS.map((p, i) => (
            <g key={p} transform={`translate(0 ${100 + i * 42})`} tabIndex={0} aria-label={`${p}: ${fixed(scores[i], 1)} of 5`}>
              <Label x={0} y={0} fill={INK}>{p}</Label>
              <rect x={0} y={8} width={300} height={14} rx={7} fill="#EEF1F4" />
              <rect x={0} y={8} width={(300 * scores[i]) / 5} height={14} rx={7} fill={scoreColor(scores[i], target)} />
              <line x1={(300 * target) / 5} x2={(300 * target) / 5} y1={4} y2={26} stroke={INK} strokeWidth={1.5} />
              <Label x={310} y={20} fill={INK} weight={700}>{fixed(scores[i], 1)}</Label>
            </g>
          ))}
          <Label x={0} y={330} fill={INK} weight={700}>Trend of the overall score</Label>
          {trend.length > 1 && (() => {
            const xs = (i: number) => (i / (trend.length - 1)) * 300;
            const ys = (v: number) => 420 - (v / 5) * 70;
            return (
              <g>
                <line x1={0} x2={300} y1={ys(target)} y2={ys(target)} stroke={STATUS.goodFill} strokeDasharray="4 3" />
                <path d={trend.map((v, i) => `${i ? "L" : "M"}${xs(i)},${ys(v)}`).join("")} fill="none" stroke={theme.color} strokeWidth={2.5} />
                {trend.map((v, i) => <circle key={i} cx={xs(i)} cy={ys(v)} r={4} fill={i === trend.length - 1 ? theme.ink : MUTED} {...tipHandlers(tip, () => `${i === trend.length - 1 ? "This audit" : s(hist[i]?.date)}: ${fixed(v, 2)}`)} />)}
              </g>
            );
          })()}
        </g>
      </g>
    );
  },
  metrics: (st) => {
    const scores = pillarScores(st);
    const overall = scores.reduce((a, b) => a + b, 0) / 5;
    const weakest = scores.indexOf(Math.min(...scores));
    const prev = rowsOf(st, "history").at(-1);
    const prevOverall = prev ? HIST_KEYS.reduce((a, k) => a + n(prev[k], 0), 0) / 5 : null;
    const target = param(st, "target", 4);
    return [
      { label: "Overall score", value: `${fixed(overall, 1)} of 5 (${pct(overall / 5, 0)})`, tone: overall >= target ? "good" : "warn" },
      { label: "Weakest pillar", value: `${PILLARS[weakest]} (${fixed(scores[weakest], 1)})`, tone: scores[weakest] < target - 1.5 ? "bad" : "warn" },
      { label: "Change since the last audit", value: prevOverall === null ? "—" : `${overall - prevOverall >= 0 ? "+" : ""}${fixed(overall - prevOverall, 2)}`, tone: prevOverall !== null && overall < prevOverall ? "bad" : "good" },
    ];
  },
};

export const CONTROL_VISUALS = [spc, kanban, andon, fiveS];

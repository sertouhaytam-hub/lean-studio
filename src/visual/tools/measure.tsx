/** Measure phase visuals: flowchart, swimlane, value stream map, spaghetti diagram, check sheet, run chart, histogram. */
import { KeyboardEvent, PointerEvent, useState } from "react";
import { STATUS } from "../../theme/phases";
import { tipHandlers, ticks as niceTicks } from "../../components/charts/scale";
import { describe, histogramBins } from "../../stats/descriptive";
import { normalPdf } from "../../stats/distributions";
import { int, num, pct } from "../../lib/format";
import { layoutFlow, type FlowLayout, type FlowNode } from "../flow";
import { runSignals } from "../models";
import { vsmMetrics } from "../vsm";
import { ArrowDef, FAINT, FONT, INK, Label, LINE, Lines, MUTED, n, param, rid, rowsOf, s, setRows, state, updateRow, wrap } from "../kit";
import type { Metric, Row, VisualDef, VisualState } from "../types";
import { worksheetImport } from "./shared";
import type { PhaseTheme } from "../../theme/phases";

// ---------- Flow shapes ----------

const FLOW_TYPES = ["Start", "Process", "Decision", "Document", "End"];

function shapeSize(type: string) {
  return type === "Decision" ? { w: 176, h: 84 } : { w: 172, h: 54 };
}

function FlowShape({ node, x, y, theme, tip }: { node: FlowNode; x: number; y: number; theme: PhaseTheme; tip: Parameters<typeof tipHandlers>[0] }) {
  const { w, h } = shapeSize(node.type);
  const describeNode = () => `Step ${node.id}, ${node.type}: ${node.label}${node.lane ? ` (${node.lane})` : ""}`;
  let shape;
  let fill = INK;
  switch (node.type) {
    case "Start":
    case "End":
      shape = <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={h / 2} fill={theme.ink} />;
      fill = "#fff";
      break;
    case "Decision":
      shape = <path d={`M${x},${y - h / 2} L${x + w / 2},${y} L${x},${y + h / 2} L${x - w / 2},${y} Z`} fill={STATUS.warnTint} stroke={STATUS.warnFill} strokeWidth={1.8} />;
      break;
    case "Document":
      shape = <path d={`M${x - w / 2},${y - h / 2} H${x + w / 2} V${y + h / 2 - 8} Q${x + w / 4},${y + h / 2 + 6} ${x},${y + h / 2 - 6} T${x - w / 2},${y + h / 2 - 6} Z`} fill="#fff" stroke={theme.color} strokeWidth={1.6} />;
      break;
    default:
      shape = <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={6} fill={theme.tint} stroke={theme.color} strokeWidth={1.6} />;
  }
  return (
    <g tabIndex={0} aria-label={describeNode()} {...tipHandlers(tip, describeNode)}>
      {shape}
      <Lines x={x} y={y} lines={wrap(node.label, node.type === "Decision" ? 16 : 22, 2)} size={13} fill={fill} weight={node.type === "Start" || node.type === "End" ? 700 : 400} />
    </g>
  );
}

const FC = { colW: 230, rowH: 120, top: 30, side: 60 };

function flowchartGeometry(layout: FlowLayout) {
  const slots = [...layout.slot.values()];
  const minSlot = slots.length ? Math.min(...slots) : 0;
  const maxSlot = slots.length ? Math.max(...slots) : 0;
  const backCount = layout.edges.filter((e) => e.back).length;
  const coreW = (maxSlot - minSlot + 1) * FC.colW;
  const w = Math.max(560, FC.side * 2 + coreW + (backCount ? 40 + backCount * 16 : 0));
  const pos = new Map<string, { x: number; y: number }>();
  layout.nodes.forEach((nd) => pos.set(nd.id, { x: FC.side + (layout.slot.get(nd.id)! - minSlot + 0.5) * FC.colW, y: FC.top + layout.rank.get(nd.id)! * FC.rowH + 42 }));
  return { w, h: FC.top + Math.max(1, layout.rankCount) * FC.rowH + 10, pos, loopX: FC.side + coreW + 24 };
}

const flowTable = (withLane: boolean) => ({
  key: "steps",
  label: "Steps",
  addLabel: "Add a step",
  help: "Next: the step id(s) that follow, separated by commas. For a decision, Next is the Yes path and If no is the No path.",
  blank: (st: VisualState) => {
    const rows = rowsOf(st, "steps");
    const ids = rows.map((r) => Number(s(r.step))).filter(Number.isFinite);
    return { step: String((ids.length ? Math.max(...ids) : 0) + 1), ...(withLane ? { lane: s(rows.at(-1)?.lane) } : {}), label: "", type: "Process", next: "", no: "" };
  },
  fields: [
    { key: "step", label: "Id", type: "text" as const },
    ...(withLane ? [{ key: "lane", label: "Lane (role)", type: "text" as const }] : []),
    { key: "label", label: "Step", type: "text" as const, wide: true },
    { key: "type", label: "Shape", type: "select" as const, options: FLOW_TYPES },
    { key: "next", label: "Next", type: "text" as const, placeholder: "e.g. 4" },
    { key: "no", label: "If no", type: "text" as const },
  ],
});

function flowMetrics(layout: FlowLayout): Metric[] {
  const loops = layout.edges.filter((e) => e.back).length;
  return [
    { label: "Steps", value: String(layout.nodes.length) },
    { label: "Decisions", value: String(layout.nodes.filter((nd) => nd.type === "Decision").length) },
    { label: "Rework loops", value: String(loops), tone: loops ? "warn" : "good" },
  ];
}

export const flowchart: VisualDef = {
  id: "flowchart",
  phase: "M",
  name: "Process flowchart",
  short: "Steps, decisions and rework loops as a standard flowchart.",
  hint: "Ovals start and end the process, rectangles are steps, diamonds are decisions. Loops back up are rework.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={13} y={2} width={14} height={7} rx={3.5} fill={color} />
      <rect x={12} y={14} width={16} height={7} rx={1} fill="none" stroke={color} />
      <path d="M20,25 l7,5 l-7,5 l-7,-5 z" fill="none" stroke={color} />
      <path d="M20,9 V14 M20,21 V25" stroke={color} />
    </svg>
  ),
  tables: [flowTable(false)],
  params: [],
  sample: () => state({ steps: [
    { step: "1", label: "Order received", type: "Start", next: "2", no: "" },
    { step: "2", label: "Check stock", type: "Process", next: "3", no: "" },
    { step: "3", label: "In stock?", type: "Decision", next: "4", no: "9" },
    { step: "4", label: "Pick items", type: "Process", next: "5", no: "" },
    { step: "5", label: "Inspect units", type: "Process", next: "6", no: "" },
    { step: "6", label: "Pass inspection?", type: "Decision", next: "7", no: "8" },
    { step: "7", label: "Pack and ship", type: "Process", next: "10", no: "" },
    { step: "8", label: "Rework", type: "Process", next: "5", no: "" },
    { step: "9", label: "Raise backorder", type: "Document", next: "10", no: "" },
    { step: "10", label: "Order closed", type: "End", next: "", no: "" },
  ] }),
  size: (st) => {
    const g = flowchartGeometry(layoutFlow(rowsOf(st, "steps")));
    return { w: g.w, h: g.h };
  },
  Render: ({ state: st, theme, tip }) => {
    const layout = layoutFlow(rowsOf(st, "steps"));
    const { pos, loopX } = flowchartGeometry(layout);
    const byId = new Map(layout.nodes.map((nd) => [nd.id, nd]));
    let loopIndex = 0;
    return (
      <g>
        <defs><ArrowDef id="fc-arrow" color={MUTED} /><ArrowDef id="fc-arrow-warn" color={STATUS.warnFill} /></defs>
        {layout.edges.map((e, i) => {
          const a = pos.get(e.from)!;
          const b = pos.get(e.to)!;
          const sa = shapeSize(byId.get(e.from)!.type);
          const sb = shapeSize(byId.get(e.to)!.type);
          let d: string;
          let lx: number;
          let ly: number;
          if (e.back) {
            const x = loopX + loopIndex++ * 16;
            d = `M${a.x + sa.w / 2},${a.y} H${x} V${b.y} H${b.x + sb.w / 2 + 2}`;
            lx = a.x + sa.w / 2 + 8;
            ly = a.y - 6;
          } else if (e.label === "No") {
            const right = a.x + sa.w / 2;
            d = b.x >= right + 24 ? `M${right},${a.y} H${b.x} V${b.y - sb.h / 2 - 2}` : `M${right},${a.y} H${right + 24} V${b.y - sb.h / 2 - 20} H${b.x} V${b.y - sb.h / 2 - 2}`;
            lx = right + 6;
            ly = a.y - 6;
          } else {
            const y1 = a.y + sa.h / 2;
            const y2 = b.y - sb.h / 2;
            d = a.x === b.x ? `M${a.x},${y1} V${y2 - 2}` : `M${a.x},${y1} V${y2 - 20} H${b.x} V${y2 - 2}`;
            lx = a.x + 6;
            ly = y1 + 14;
          }
          const warn = e.back;
          return (
            <g key={i}>
              <path d={d} fill="none" stroke={warn ? STATUS.warnFill : MUTED} strokeWidth={warn ? 2 : 1.5} strokeDasharray={warn ? "6 4" : undefined} markerEnd={`url(#${warn ? "fc-arrow-warn" : "fc-arrow"})`} />
              {e.label && <Label x={lx} y={ly} size={11} weight={700} fill={e.label === "No" ? STATUS.warn : STATUS.good}>{e.label}</Label>}
            </g>
          );
        })}
        {layout.nodes.map((nd) => <FlowShape key={nd.id} node={nd} x={pos.get(nd.id)!.x} y={pos.get(nd.id)!.y} theme={theme} tip={tip} />)}
      </g>
    );
  },
  metrics: (st) => flowMetrics(layoutFlow(rowsOf(st, "steps"))),
  problems: (st) => layoutFlow(rowsOf(st, "steps")).problems,
};

// ---------- Swimlane ----------

const SL = { label: 150, colW: 200, laneH: 120, top: 10 };

function swimlaneGeometry(layout: FlowLayout) {
  const lanes: string[] = [];
  layout.nodes.forEach((nd) => !lanes.includes(nd.lane || "Unassigned") && lanes.push(nd.lane || "Unassigned"));
  const backCount = layout.edges.filter((e) => e.back).length;
  const pos = new Map<string, { x: number; y: number }>();
  // Two steps in the same lane and rank sit side by side within the column.
  const crowd = new Map<string, number>();
  layout.nodes.forEach((nd) => {
    const r = layout.rank.get(nd.id)!;
    const lane = lanes.indexOf(nd.lane || "Unassigned");
    const k = `${r}|${lane}`;
    const c = crowd.get(k) ?? 0;
    crowd.set(k, c + 1);
    pos.set(nd.id, { x: SL.label + 20 + r * SL.colW + SL.colW / 2, y: SL.top + lane * SL.laneH + SL.laneH / 2 + c * 26 });
  });
  const lanesBottom = SL.top + lanes.length * SL.laneH;
  return { lanes, pos, w: SL.label + 40 + Math.max(1, layout.rankCount) * SL.colW, h: lanesBottom + (backCount ? 20 + backCount * 14 : 10), lanesBottom };
}

export const swimlane: VisualDef = {
  id: "swimlane",
  phase: "M",
  name: "Swimlane diagram",
  short: "A cross-functional flowchart with one lane per role, showing every handoff.",
  hint: "Amber arrows are handoffs between roles, where work usually waits. Dashed returns are rework.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[3, 15, 27].map((y, i) => <rect key={y} x={2} y={y} width={36} height={10} fill={color} opacity={0.12 + i * 0.08} />)}
      <rect x={6} y={5} width={8} height={6} rx={1} fill={color} /><rect x={17} y={17} width={8} height={6} rx={1} fill={color} /><rect x={28} y={29} width={8} height={6} rx={1} fill={color} />
      <path d="M14,8 H20 V17 M25,20 H31 V29" stroke={color} fill="none" />
    </svg>
  ),
  tables: [flowTable(true)],
  params: [],
  sample: () => state({ steps: [
    { step: "1", lane: "Requester", label: "Need identified", type: "Start", next: "2", no: "" },
    { step: "2", lane: "Requester", label: "Fill in requisition", type: "Process", next: "3", no: "" },
    { step: "3", lane: "Manager", label: "Approve?", type: "Decision", next: "4", no: "2" },
    { step: "4", lane: "Purchasing", label: "Get three quotes", type: "Process", next: "5", no: "" },
    { step: "5", lane: "Purchasing", label: "Issue purchase order", type: "Process", next: "6", no: "" },
    { step: "6", lane: "Supplier", label: "Ship goods", type: "Process", next: "7", no: "" },
    { step: "7", lane: "Receiving", label: "Receive and inspect", type: "Process", next: "8", no: "" },
    { step: "8", lane: "Receiving", label: "Goods OK?", type: "Decision", next: "9", no: "6" },
    { step: "9", lane: "Purchasing", label: "Close the order", type: "End", next: "", no: "" },
  ] }),
  size: (st) => {
    const g = swimlaneGeometry(layoutFlow(rowsOf(st, "steps")));
    return { w: g.w, h: g.h };
  },
  Render: ({ state: st, theme, tip }) => {
    const layout = layoutFlow(rowsOf(st, "steps"));
    const { lanes, pos, w, lanesBottom } = swimlaneGeometry(layout);
    const byId = new Map(layout.nodes.map((nd) => [nd.id, nd]));
    let backIndex = 0;
    return (
      <g>
        <defs><ArrowDef id="sl-arrow" color={MUTED} /><ArrowDef id="sl-arrow-warn" color={STATUS.warnFill} /></defs>
        {lanes.map((lane, i) => (
          <g key={lane}>
            <rect x={0} y={SL.top + i * SL.laneH} width={w} height={SL.laneH} fill={i % 2 ? "#fff" : theme.tint} stroke={LINE} />
            <rect x={0} y={SL.top + i * SL.laneH} width={SL.label} height={SL.laneH} fill={theme.soft} stroke={LINE} />
            <Lines x={SL.label / 2} y={SL.top + i * SL.laneH + SL.laneH / 2} lines={wrap(lane, 16, 3)} weight={700} size={14} fill={theme.ink} />
          </g>
        ))}
        {layout.edges.map((e, i) => {
          const a = pos.get(e.from)!;
          const b = pos.get(e.to)!;
          const sa = shapeSize(byId.get(e.from)!.type);
          const sb = shapeSize(byId.get(e.to)!.type);
          const handoff = (byId.get(e.from)!.lane || "Unassigned") !== (byId.get(e.to)!.lane || "Unassigned");
          let d: string;
          if (e.back) {
            const y = lanesBottom + 14 + backIndex++ * 14;
            d = `M${a.x},${a.y + sa.h / 2} V${y} H${b.x} V${b.y + sb.h / 2 + 2}`;
          } else {
            const x1 = a.x + sa.w / 2;
            const x2 = b.x - sb.w / 2 - 2;
            const xm = Math.max(x1 + 10, (x1 + x2) / 2);
            d = a.y === b.y ? `M${x1},${a.y} H${x2}` : `M${x1},${a.y} H${xm} V${b.y} H${x2}`;
          }
          const color = handoff || e.back ? STATUS.warnFill : MUTED;
          return (
            <g key={i}>
              <path d={d} fill="none" stroke={color} strokeWidth={handoff ? 2.2 : 1.5} strokeDasharray={e.back ? "6 4" : undefined} markerEnd={`url(#${handoff || e.back ? "sl-arrow-warn" : "sl-arrow"})`} />
              {e.label && <Label x={a.x + (e.back ? 6 : sa.w / 2 + 4)} y={a.y + (e.back ? sa.h / 2 + 14 : -6)} size={11} weight={700} fill={e.label === "No" ? STATUS.warn : STATUS.good}>{e.label}</Label>}
            </g>
          );
        })}
        {layout.nodes.map((nd) => <FlowShape key={nd.id} node={nd} x={pos.get(nd.id)!.x} y={pos.get(nd.id)!.y} theme={theme} tip={tip} />)}
      </g>
    );
  },
  metrics: (st) => {
    const layout = layoutFlow(rowsOf(st, "steps"));
    const byId = new Map(layout.nodes.map((nd) => [nd.id, nd]));
    const handoffs = layout.edges.filter((e) => !e.back && (byId.get(e.from)!.lane || "") !== (byId.get(e.to)!.lane || "")).length;
    const lanes = new Set(layout.nodes.map((nd) => nd.lane || "Unassigned")).size;
    return [...flowMetrics(layout), { label: "Lanes", value: String(lanes) }, { label: "Handoffs", value: String(handoffs), tone: handoffs > lanes ? "warn" : undefined }];
  },
  problems: (st) => layoutFlow(rowsOf(st, "steps")).problems,
};

// ---------- Value stream map ----------

export function vsmSteps(st: VisualState) {
  return rowsOf(st, "steps").filter((r) => s(r.process)).map((r) => ({
    name: s(r.process), ct: n(r.ct, 0), co: n(r.co, 0), uptime: n(r.uptime, 100), operators: n(r.operators, 1), inventory: n(r.inventory, 0), kaizen: s(r.kaizen),
  }));
}

export function vsmOf(st: VisualState) {
  return vsmMetrics(vsmSteps(st), param(st, "demand", 0), param(st, "available", 0), param(st, "fg", 0));
}

export const VSM_FIELDS = [
  { key: "process", label: "Process", type: "text" as const },
  { key: "ct", label: "C/T (s)", type: "number" as const },
  { key: "co", label: "C/O (min)", type: "number" as const },
  { key: "uptime", label: "Uptime (%)", type: "number" as const },
  { key: "operators", label: "Operators", type: "number" as const },
  { key: "inventory", label: "Inventory before (units)", type: "number" as const },
];

export const VSM_PARAMS = [
  { key: "supplier", label: "Supplier", type: "text" as const },
  { key: "customer", label: "Customer", type: "text" as const },
  { key: "demand", label: "Customer demand (units/day)", type: "number" as const },
  { key: "available", label: "Available time (s/day)", type: "number" as const, help: "Working seconds per day, after breaks." },
  { key: "fg", label: "Finished goods (units)", type: "number" as const },
];

const VSM_W = 1120;

export function VsmDrawing({ st, theme, tip, kaizen = false }: { st: VisualState; theme: PhaseTheme; tip: Parameters<typeof tipHandlers>[0]; kaizen?: boolean }) {
  const steps = vsmSteps(st);
  const m = vsmOf(st);
  const k = Math.max(1, steps.length);
  const step = (VSM_W - 320) / k;
  const boxW = Math.min(140, step - 34);
  const bx = (i: number) => 170 + i * step + (step - boxW) / 2;
  const PY = 230;
  const TL = 500;
  const factory = (x: number, y: number, label: string) => (
    <g>
      <path d={`M${x},${y + 70} V${y + 22} l26,-16 v16 l26,-16 v16 l26,-16 v16 l26,-16 V${y + 70} Z`} fill="#fff" stroke={INK} strokeWidth={1.6} />
      <Lines x={x + 52} y={y + 50} lines={wrap(label, 14, 2)} size={12} weight={700} />
    </g>
  );
  const takt = m.takt;
  return (
    <g>
      <defs><ArrowDef id={kaizen ? "vsmf-arrow" : "vsm-arrow"} color={INK} /></defs>
      {factory(20, 20, s(st.params.supplier) || "Supplier")}
      {factory(VSM_W - 124, 20, s(st.params.customer) || "Customer")}
      <rect x={VSM_W - 140} y={100} width={136} height={58} rx={4} fill="#fff" stroke={LINE} />
      <Label x={VSM_W - 132} y={120} fill={INK}>{`${int(param(st, "demand", 0))} units/day`}</Label>
      <Label x={VSM_W - 132} y={140} fill={INK} weight={700}>{takt ? `Takt ${num(takt, 3)} s` : "Set demand and time"}</Label>
      <rect x={VSM_W / 2 - 110} y={28} width={220} height={56} rx={4} fill={theme.tint} stroke={theme.color} strokeWidth={1.6} />
      <Lines x={VSM_W / 2} y={56} lines={["Production control"]} weight={700} size={14} />
      <path d={`M${VSM_W / 2 - 110},50 H${300} l-10,10 l10,10 H140`} fill="none" stroke={theme.color} strokeWidth={1.6} markerEnd={`url(#${kaizen ? "vsmf-arrow" : "vsm-arrow"})`} />
      <path d={`M${VSM_W - 124},50 H${VSM_W - 240} l10,10 l-10,10 H${VSM_W / 2 + 112}`} fill="none" stroke={theme.color} strokeWidth={1.6} markerEnd={`url(#${kaizen ? "vsmf-arrow" : "vsm-arrow"})`} />
      <Label x={196} y={44} size={11}>Forecast and orders</Label>
      <Label x={VSM_W - 300} y={44} size={11}>Customer orders</Label>
      {steps.map((_, i) => (
        <line key={`sched${i}`} x1={VSM_W / 2} y1={84} x2={bx(i) + boxW / 2} y2={PY} stroke={FAINT} strokeDasharray="3 4" />
      ))}
      {steps.map((p, i) => {
        const over = takt !== null && p.ct > takt;
        const x = bx(i);
        const invX = i === 0 ? 120 : (bx(i - 1) + boxW + x) / 2;
        const describeStep = () => `${p.name}: cycle time ${num(p.ct)} s${over ? " (slower than takt)" : ""}, changeover ${num(p.co)} min, uptime ${num(p.uptime)}%, ${num(p.operators)} operators`;
        return (
          <g key={`p${i}`}>
            <g tabIndex={0} aria-label={`${p.inventory} units waiting before ${p.name}, ${num(m.invDays[i], 3)} days`} {...tipHandlers(tip, () => `${int(p.inventory)} units waiting before ${p.name}: ${num(m.invDays[i], 3)} days of demand`)}>
              <path d={`M${invX},${PY + 4} l17,30 h-34 z`} fill={STATUS.warnTint} stroke={STATUS.warnFill} strokeWidth={1.6} />
              <text x={invX} y={PY + 29} textAnchor="middle" fontFamily={FONT} fontSize={13} fontWeight={700} fill={STATUS.warn}>I</text>
              <Label x={invX} y={PY + 52} anchor="middle" fill={INK} size={12}>{int(p.inventory)}</Label>
              <Label x={invX} y={PY + 67} anchor="middle" size={11}>{`${num(m.invDays[i], 2)} d`}</Label>
            </g>
            {i > 0 && <path d={`M${bx(i - 1) + boxW + 4},${PY + 92} H${x - 8}`} stroke={INK} strokeWidth={3} strokeDasharray="7 4" markerEnd={`url(#${kaizen ? "vsmf-arrow" : "vsm-arrow"})`} />}
            <g tabIndex={0} aria-label={describeStep()} {...tipHandlers(tip, describeStep)}>
              <rect x={x} y={PY + 70} width={boxW} height={48} rx={3} fill="#fff" stroke={over ? STATUS.badFill : INK} strokeWidth={over ? 2.4 : 1.6} />
              <rect x={x} y={PY + 70} width={boxW} height={20} fill={over ? STATUS.badFill : theme.ink} />
              <Label x={x + boxW / 2} y={PY + 85} anchor="middle" fill="#fff" weight={700} size={12}>{wrap(p.name, 18, 1)[0]}</Label>
              <circle cx={x + 16} cy={PY + 104} r={6} fill="none" stroke={INK} />
              <Label x={x + 28} y={PY + 108} fill={INK} size={12}>{`× ${num(p.operators)}`}</Label>
              <rect x={x} y={PY + 124} width={boxW} height={74} fill="#fff" stroke={LINE} />
              <Label x={x + 8} y={PY + 142} fill={over ? STATUS.bad : INK} weight={over ? 700 : 400} size={12}>{`C/T ${num(p.ct)} s`}</Label>
              <Label x={x + 8} y={PY + 159} fill={INK} size={12}>{`C/O ${num(p.co)} min`}</Label>
              <Label x={x + 8} y={PY + 176} fill={INK} size={12}>{`Uptime ${num(p.uptime)}%`}</Label>
              <Label x={x + 8} y={PY + 193} size={11}>{m.bottleneck === i ? "Bottleneck" : ""}</Label>
            </g>
            {kaizen && p.kaizen && (
              <g tabIndex={0} aria-label={`Kaizen at ${p.name}: ${p.kaizen}`} {...tipHandlers(tip, () => `Kaizen: ${p.kaizen}`)}>
                <path d={burst(x + boxW - 6, PY + 64, 22, 13)} fill="#FDE047" stroke={STATUS.badFill} strokeWidth={1.6} />
                <Label x={x + boxW - 6} y={PY + 68} anchor="middle" size={10} weight={700} fill={STATUS.bad}>Kaizen</Label>
              </g>
            )}
          </g>
        );
      })}
      {steps.length > 0 && (
        <g>
          <path d={`M${bx(k - 1) + boxW + 4},${PY + 92} H${VSM_W - 190}`} stroke={INK} strokeWidth={3} strokeDasharray="7 4" markerEnd={`url(#${kaizen ? "vsmf-arrow" : "vsm-arrow"})`} />
          <path d={`M${VSM_W - 160},${PY + 4} l17,30 h-34 z`} fill={STATUS.warnTint} stroke={STATUS.warnFill} strokeWidth={1.6} />
          <text x={VSM_W - 160} y={PY + 29} textAnchor="middle" fontFamily={FONT} fontSize={13} fontWeight={700} fill={STATUS.warn}>I</text>
          <Label x={VSM_W - 160} y={PY + 52} anchor="middle" fill={INK} size={12}>{`FG ${int(param(st, "fg", 0))}`}</Label>
          <Label x={VSM_W - 160} y={PY + 67} anchor="middle" size={11}>{`${num(m.fgDays, 2)} d`}</Label>
          <path d={`M${VSM_W - 150},${PY + 92} H${VSM_W - 72} V172`} fill="none" stroke={INK} strokeWidth={1.6} markerEnd={`url(#${kaizen ? "vsmf-arrow" : "vsm-arrow"})`} />
        </g>
      )}
      {/* Timeline ladder: waiting days up, processing seconds down. */}
      {steps.map((p, i) => {
        const x = bx(i);
        const invX0 = i === 0 ? 80 : bx(i - 1) + boxW;
        return (
          <g key={`t${i}`}>
            <path d={`M${invX0},${TL} H${x} V${TL + 34} H${x + boxW} V${TL}`} fill="none" stroke={INK} strokeWidth={1.6} />
            <Label x={(invX0 + x) / 2} y={TL - 8} anchor="middle" fill={INK} size={12}>{`${num(m.invDays[i], 2)} d`}</Label>
            <Label x={x + boxW / 2} y={TL + 52} anchor="middle" fill={theme.ink} weight={700} size={12}>{`${num(p.ct)} s`}</Label>
          </g>
        );
      })}
      {steps.length > 0 && <path d={`M${bx(k - 1) + boxW},${TL} H${VSM_W - 200}`} fill="none" stroke={INK} strokeWidth={1.6} />}
      <rect x={VSM_W - 196} y={TL - 22} width={190} height={92} rx={4} fill={theme.tint} stroke={theme.color} />
      <Label x={VSM_W - 186} y={TL - 2} fill={INK} weight={700}>{`Lead time ${num(m.leadDays, 3)} days`}</Label>
      <Label x={VSM_W - 186} y={TL + 20} fill={INK}>{`Value-added ${num(m.vaSec, 4)} s`}</Label>
      <Label x={VSM_W - 186} y={TL + 42} fill={INK}>{`PCE ${m.pce === null ? "—" : pct(m.pce, 3)}`}</Label>
      <Label x={VSM_W - 186} y={TL + 60} size={11}>{`Inventory ${int(m.totalInventory)} units`}</Label>
    </g>
  );
}

/** Star-shaped kaizen burst. */
function burst(cx: number, cy: number, r: number, inner: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (Math.PI * 2 * i) / 18 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : inner;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr * 0.75).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

export function vsmMetricsList(st: VisualState): Metric[] {
  const m = vsmOf(st);
  const steps = vsmSteps(st);
  return [
    { label: "Takt time", value: m.takt ? `${num(m.takt, 3)} s` : "Set demand" },
    { label: "Lead time", value: `${num(m.leadDays, 3)} days` },
    { label: "Value-added time", value: `${num(m.vaSec, 4)} s` },
    { label: "Process cycle efficiency", value: m.pce === null ? "—" : pct(m.pce, 3), tone: m.pce !== null && m.pce < 0.01 ? "warn" : undefined },
    { label: "Slower than takt", value: m.overTakt.length ? m.overTakt.map((i) => steps[i].name).join(", ") : "None", tone: m.overTakt.length ? "bad" : "good" },
  ];
}

export const SAMPLE_VSM_STEPS = [
  { process: "Cut", ct: 39, co: 60, uptime: 90, operators: 1, inventory: 2300 },
  { process: "Press", ct: 46, co: 45, uptime: 85, operators: 1, inventory: 1600 },
  { process: "Weld", ct: 62, co: 10, uptime: 80, operators: 2, inventory: 1100 },
  { process: "Paint", ct: 40, co: 30, uptime: 95, operators: 1, inventory: 1400 },
  { process: "Assemble", ct: 52, co: 0, uptime: 100, operators: 2, inventory: 900 },
];

export const SAMPLE_VSM_PARAMS = { supplier: "Steel supplier", customer: "Assembly plant", demand: 460, available: 27600, fg: 1200 };

export const vsm: VisualDef = {
  id: "vsm",
  phase: "M",
  name: "Value stream map",
  short: "Material and information flow with a lead-time ladder and process cycle efficiency.",
  hint: "Triangles are inventory waiting; the ladder below adds waiting days and processing seconds. Red steps are slower than takt.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M2,16 V8 l5,-3 v3 l5,-3 V16 Z" fill="none" stroke={color} />
      <rect x={14} y={8} width={10} height={8} fill={color} /><rect x={27} y={8} width={10} height={8} fill={color} opacity={0.6} />
      <path d="M26,22 l3,5 h-6 z" fill="none" stroke={color} />
      <path d="M2,32 H10 V36 H18 V32 H26 V36 H34 V32" stroke={color} fill="none" />
    </svg>
  ),
  tables: [{ key: "steps", label: "Process steps", addLabel: "Add a process step", fields: VSM_FIELDS, blank: () => ({ process: "", ct: 0, co: 0, uptime: 100, operators: 1, inventory: 0 }) }],
  params: VSM_PARAMS,
  sample: () => state({ steps: SAMPLE_VSM_STEPS }, SAMPLE_VSM_PARAMS),
  size: () => ({ w: VSM_W, h: 590 }),
  Render: ({ state: st, theme, tip }) => <VsmDrawing st={st} theme={theme} tip={tip} />,
  metrics: vsmMetricsList,
  problems: (st) => (param(st, "demand", 0) > 0 && param(st, "available", 0) > 0 ? [] : ["Enter customer demand and available time to get takt time and inventory days."]),
};

// ---------- Spaghetti diagram ----------

const SP = { cell: 44, pad: 40, cols: 20, rows: 14 };
const spX = (x: number) => SP.pad + x * SP.cell;
const spY = (y: number) => SP.pad + y * SP.cell;

export function spaghettiRoutes(st: VisualState) {
  const stations = rowsOf(st, "stations");
  const byName = new Map(stations.map((r) => [s(r.name), r]));
  const scale = param(st, "meters", 1.5);
  return rowsOf(st, "moves").map((m) => {
    const a = byName.get(s(m.from));
    const b = byName.get(s(m.to));
    const trips = Math.max(0, n(m.trips, 0));
    if (!a || !b) return { row: m, a, b, trips, meters: 0, ok: false };
    const d = Math.hypot(n(a.x, 0) - n(b.x, 0), n(a.y, 0) - n(b.y, 0)) * scale;
    return { row: m, a, b, trips, meters: d * trips, ok: true };
  });
}

export const spaghetti: VisualDef = {
  id: "spaghetti",
  phase: "M",
  name: "Spaghetti diagram",
  short: "Walking paths on the floor plan, with distance per shift.",
  hint: "Drag a workstation to try a new layout; distances update as you move it. Red paths are the longest walks.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={2} y={2} width={36} height={36} fill="none" stroke={color} opacity={0.4} />
      <path d="M6,30 C14,4 20,36 26,10 S34,30 34,8" fill="none" stroke={color} strokeWidth={1.4} />
      <path d="M6,10 C16,30 24,2 34,28" fill="none" stroke={color} strokeWidth={1.4} opacity={0.6} />
    </svg>
  ),
  tables: [
    { key: "stations", label: "Workstations", addLabel: "Add a workstation", help: "Position on a 20 × 14 grid.", blank: () => ({ name: "", x: 10, y: 7 }),
      fields: [{ key: "name", label: "Name", type: "text" }, { key: "x", label: "Across (0–20)", type: "number" }, { key: "y", label: "Down (0–14)", type: "number" }] },
    { key: "moves", label: "Movements", addLabel: "Add a movement", help: "Trips per shift between two workstations.", blank: (st) => ({ from: s(rowsOf(st, "stations")[0]?.name), to: s(rowsOf(st, "stations")[1]?.name), trips: 1 }),
      fields: [
        { key: "from", label: "From", type: "select", options: (st) => rowsOf(st, "stations").map((r) => s(r.name)).filter(Boolean) },
        { key: "to", label: "To", type: "select", options: (st) => rowsOf(st, "stations").map((r) => s(r.name)).filter(Boolean) },
        { key: "trips", label: "Trips per shift", type: "number" },
      ] },
  ],
  params: [
    { key: "meters", label: "Metres per grid square", type: "number" },
    { key: "shifts", label: "Shifts per year", type: "number", help: "For the yearly total, e.g. 480 for two shifts on 240 days." },
  ],
  sample: () => state({
    stations: [
      { name: "Raw stock", x: 1, y: 2 }, { name: "Saw", x: 4, y: 2 }, { name: "Lathe", x: 9, y: 3 }, { name: "Mill", x: 15, y: 3 },
      { name: "Deburr", x: 17, y: 9 }, { name: "Inspect", x: 10, y: 11 }, { name: "QC desk", x: 3, y: 11 }, { name: "Pack", x: 18, y: 13 }, { name: "Tool crib", x: 6, y: 7 },
    ],
    moves: [
      { from: "Raw stock", to: "Saw", trips: 12 }, { from: "Saw", to: "Lathe", trips: 12 }, { from: "Lathe", to: "Mill", trips: 12 },
      { from: "Mill", to: "Deburr", trips: 12 }, { from: "Deburr", to: "Inspect", trips: 12 }, { from: "Inspect", to: "QC desk", trips: 6 },
      { from: "QC desk", to: "Inspect", trips: 6 }, { from: "Inspect", to: "Pack", trips: 12 }, { from: "Lathe", to: "Tool crib", trips: 4 },
      { from: "Mill", to: "Tool crib", trips: 4 },
    ],
  }, { meters: 1.5, shifts: 480 }),
  size: () => ({ w: SP.pad * 2 + SP.cols * SP.cell, h: SP.pad * 2 + SP.rows * SP.cell + 10 }),
  Render: ({ state: st, setState, theme, toPoint, tip }) => {
    const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
    const stations = rowsOf(st, "stations");
    const routes = spaghettiRoutes(st);
    const ok = routes.filter((r) => r.ok && r.trips > 0);
    const sorted = [...ok].map((r) => r.meters).sort((a, b) => a - b);
    const q75 = sorted[Math.floor(sorted.length * 0.75)] ?? 0;
    const q40 = sorted[Math.floor(sorted.length * 0.4)] ?? 0;
    const posOf = (r: Row) => (drag?.id === r.id ? { x: drag.x, y: drag.y } : { x: n(r.x, 0), y: n(r.y, 0) });
    const pairCount = new Map<string, number>();
    return (
      <g>
        <defs><ArrowDef id="sp-arrow" color={MUTED} size={6} /></defs>
        <rect x={SP.pad} y={SP.pad} width={SP.cols * SP.cell} height={SP.rows * SP.cell} fill="#FAFBFC" stroke={INK} strokeWidth={2} />
        {Array.from({ length: SP.cols - 1 }, (_, i) => <line key={`v${i}`} x1={spX(i + 1)} x2={spX(i + 1)} y1={SP.pad} y2={spY(SP.rows)} stroke={LINE} strokeWidth={0.6} />)}
        {Array.from({ length: SP.rows - 1 }, (_, i) => <line key={`h${i}`} x1={SP.pad} x2={spX(SP.cols)} y1={spY(i + 1)} y2={spY(i + 1)} stroke={LINE} strokeWidth={0.6} />)}
        {routes.map((r, i) => {
          if (!r.ok || !r.a || !r.b || r.trips <= 0) return null;
          const a = posOf(r.a);
          const b = posOf(r.b);
          const key = [s(r.a.name), s(r.b.name)].sort().join("|");
          const k = pairCount.get(key) ?? 0;
          pairCount.set(key, k + 1);
          const x1 = spX(a.x);
          const y1 = spY(a.y);
          const x2 = spX(b.x);
          const y2 = spY(b.y);
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          const off = (k % 2 ? -1 : 1) * (18 + 10 * Math.floor(k / 2));
          const cx = (x1 + x2) / 2 + (-(y2 - y1) / len) * off;
          const cy = (y1 + y2) / 2 + ((x2 - x1) / len) * off;
          const color = r.meters >= q75 && q75 > 0 ? STATUS.badFill : r.meters >= q40 ? STATUS.warnFill : STATUS.goodFill;
          const describeRoute = () => `${s(r.a!.name)} to ${s(r.b!.name)}: ${num(r.trips)} trips, ${num(r.meters, 3)} m per shift`;
          return (
            <path key={i} d={`M${x1},${y1} Q${cx},${cy} ${x2},${y2}`} fill="none" stroke={color} strokeWidth={1.2 + Math.min(6, r.trips / 3)} strokeOpacity={0.8} markerEnd="url(#sp-arrow)"
              tabIndex={0} aria-label={describeRoute()} {...tipHandlers(tip, describeRoute)} />
          );
        })}
        {stations.map((r) => {
          const p = posOf(r);
          const name = s(r.name) || "Station";
          const onKey = (e: KeyboardEvent) => {
            const d: Record<string, [number, number]> = { ArrowUp: [0, -0.5], ArrowDown: [0, 0.5], ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0] };
            const mv = d[e.key];
            if (!mv) return;
            e.preventDefault();
            setState(updateRow(st, "stations", r.id, { x: Math.min(SP.cols, Math.max(0, n(r.x, 0) + mv[0])), y: Math.min(SP.rows, Math.max(0, n(r.y, 0) + mv[1])) }));
          };
          return (
            <g key={r.id} className="vdrag" tabIndex={0} role="button" aria-label={`${name}. Use arrow keys to move.`} onKeyDown={onKey}
              onPointerDown={(e: PointerEvent) => {
                e.stopPropagation();
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                setDrag({ id: r.id, x: n(r.x, 0), y: n(r.y, 0) });
              }}
              onPointerMove={(e: PointerEvent) => {
                if (drag?.id !== r.id) return;
                const q = toPoint(e.clientX, e.clientY);
                setDrag({ id: r.id, x: Math.min(SP.cols, Math.max(0, Math.round(((q.x - SP.pad) / SP.cell) * 2) / 2)), y: Math.min(SP.rows, Math.max(0, Math.round(((q.y - SP.pad) / SP.cell) * 2) / 2)) });
              }}
              onPointerUp={() => {
                if (drag?.id === r.id) setState(updateRow(st, "stations", r.id, { x: drag.x, y: drag.y }));
                setDrag(null);
              }}>
              <rect x={spX(p.x) - 18} y={spY(p.y) - 18} width={36} height={36} rx={6} fill={theme.color} stroke="#fff" strokeWidth={2} />
              <text x={spX(p.x)} y={spY(p.y) + 5} textAnchor="middle" fontFamily={FONT} fontSize={12} fontWeight={700} fill="#fff">{name.slice(0, 2).toUpperCase()}</text>
              <rect x={spX(p.x) - 46} y={spY(p.y) + 21} width={92} height={18} rx={4} fill="#fff" opacity={0.92} />
              <Label x={spX(p.x)} y={spY(p.y) + 34} anchor="middle" fill={INK} size={12}>{wrap(name, 13, 1)[0]}</Label>
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const routes = spaghettiRoutes(st).filter((r) => r.ok);
    const perShift = routes.reduce((a, r) => a + r.meters, 0);
    const longest = [...routes].sort((a, b) => b.meters - a.meters)[0];
    const perYear = (perShift * param(st, "shifts", 0)) / 1000;
    return [
      { label: "Walking per shift", value: `${int(perShift)} m` },
      { label: "Walking per year", value: perYear > 0 ? `${num(perYear, 3)} km` : "Set shifts per year" },
      { label: "Longest route", value: longest ? `${s(longest.a?.name)} to ${s(longest.b?.name)}, ${int(longest.meters)} m` : "—", tone: "warn" },
    ];
  },
  problems: (st) => spaghettiRoutes(st).filter((r) => !r.ok).map((r) => `The movement from "${s(r.row.from)}" to "${s(r.row.to)}" names a workstation that is not in the list.`),
};

// ---------- Check sheet and defect concentration ----------

const TYPE_COLORS: Record<string, string> = { Blue: "#2563EB", Amber: "#D97706", Violet: "#7C3AED", Green: "#059669", Rose: "#E11D48", Cyan: "#0891B2" };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CS = { left: 150, cellW: 62, cellH: 44, top: 46, mapX: 640, mapY: 46, mapW: 420, mapH: 300 };

function csDays(st: VisualState): string[] {
  return DAYS.slice(0, Math.min(7, Math.max(1, Math.round(param(st, "days", 5)))));
}

function tallyCount(st: VisualState, day: string, type: string): number {
  return rowsOf(st, "tally").filter((r) => s(r.day) === day && s(r.type) === type).reduce((a, r) => a + n(r.count, 0), 0);
}

function addTally(st: VisualState, day: string, type: string, delta: number): VisualState {
  const rows = rowsOf(st, "tally");
  const existing = rows.find((r) => s(r.day) === day && s(r.type) === type);
  if (existing) return setRows(st, "tally", rows.map((r) => (r.id === existing.id ? { ...r, count: Math.max(0, n(r.count, 0) + delta) } : r)));
  return delta > 0 ? setRows(st, "tally", [...rows, { id: rid(), day, type, count: delta }]) : st;
}

function TallyMarks({ x, y, count, color }: { x: number; y: number; count: number; color: string }) {
  const groups = Math.floor(Math.min(count, 20) / 5);
  const rest = Math.min(count, 20) % 5;
  const out = [];
  for (let g = 0; g < groups; g++) {
    const gx = x + g * 14;
    out.push(<g key={g}>{[0, 1, 2, 3].map((k) => <line key={k} x1={gx + k * 3} x2={gx + k * 3} y1={y - 8} y2={y + 8} stroke={color} strokeWidth={1.4} />)}<line x1={gx - 2} x2={gx + 11} y1={y + 6} y2={y - 6} stroke={color} strokeWidth={1.4} /></g>);
  }
  for (let k = 0; k < rest; k++) out.push(<line key={`r${k}`} x1={x + groups * 14 + k * 3} x2={x + groups * 14 + k * 3} y1={y - 8} y2={y + 8} stroke={color} strokeWidth={1.4} />);
  return <g aria-hidden="true">{out}</g>;
}

export const checkSheet: VisualDef = {
  id: "checksheet",
  phase: "M",
  name: "Check sheet and defect map",
  short: "Tally defects by type and day, and mark where they occur on the part.",
  hint: "Click a tally cell to add one (Shift-click removes one). Click the part to mark where a defect is, using the selected defect type.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={2} y={4} width={20} height={30} fill="none" stroke={color} />
      {[10, 16, 22, 28].map((y) => <line key={y} x1={2} x2={22} y1={y} y2={y} stroke={color} opacity={0.5} />)}
      <path d="M5,7 v3 M7,7 v3 M9,7 v3 M5,13 v3" stroke={color} />
      <rect x={25} y={8} width={13} height={22} rx={2} fill="none" stroke={color} />
      <circle cx={30} cy={14} r={1.6} fill={color} /><circle cx={33} cy={22} r={1.6} fill={color} /><circle cx={29} cy={24} r={1.6} fill={color} />
    </svg>
  ),
  tables: [
    { key: "types", label: "Defect types", addLabel: "Add a defect type", blank: () => ({ name: "", color: "Cyan" }),
      fields: [{ key: "name", label: "Defect type", type: "text" }, { key: "color", label: "Colour", type: "select", options: Object.keys(TYPE_COLORS) }] },
    { key: "tally", label: "Tally", hidden: true, addLabel: "", blank: () => ({}), fields: [] },
    { key: "marks", label: "Marks", hidden: true, addLabel: "", blank: () => ({}), fields: [] },
  ],
  params: [
    { key: "active", label: "Log defects as", type: "select", options: (st) => rowsOf(st, "types").map((r) => s(r.name)).filter(Boolean) },
    { key: "today", label: "Logging day", type: "select", options: (st) => csDays(st) },
    { key: "days", label: "Days on the sheet", type: "number" },
  ],
  sample: () => {
    const types = [["Scratch", "Blue"], ["Dent", "Amber"], ["Paint run", "Violet"], ["Missing clip", "Rose"]];
    const counts = [[4, 6, 3, 5, 7], [2, 1, 3, 2, 1], [1, 0, 2, 1, 3], [0, 1, 0, 2, 0]];
    const tally = types.flatMap(([t], i) => DAYS.slice(0, 5).map((d, j) => ({ day: d, type: t, count: counts[i][j] })));
    const r = { v: 7 };
    const rand = () => ((r.v = (r.v * 16807) % 2147483647) / 2147483647);
    const marks = [
      ...Array.from({ length: 16 }, () => ({ x: 0.08 + rand() * 0.22, y: 0.62 + rand() * 0.3, type: "Scratch" })),
      ...Array.from({ length: 9 }, () => ({ x: 0.1 + rand() * 0.8, y: 0.1 + rand() * 0.8, type: "Scratch" })),
      ...Array.from({ length: 9 }, () => ({ x: 0.72 + rand() * 0.2, y: 0.08 + rand() * 0.25, type: "Dent" })),
      ...Array.from({ length: 7 }, () => ({ x: 0.4 + rand() * 0.2, y: 0.05 + rand() * 0.15, type: "Paint run" })),
      ...Array.from({ length: 3 }, () => ({ x: 0.5 + rand() * 0.4, y: 0.7 + rand() * 0.2, type: "Missing clip" })),
    ];
    return state({ types: types.map(([name, color]) => ({ name, color })), tally, marks }, { active: "Scratch", today: "Fri", days: 5 });
  },
  size: (st) => ({ w: 1090, h: Math.max(CS.mapY + CS.mapH + 70, CS.top + (rowsOf(st, "types").length + 1) * CS.cellH + 70) }),
  Render: ({ state: st, setState, toPoint, theme, tip }) => {
    const types = rowsOf(st, "types").filter((r) => s(r.name));
    const days = csDays(st);
    const active = s(st.params.active) || s(types[0]?.name);
    const today = days.includes(s(st.params.today)) ? s(st.params.today) : days[days.length - 1];
    const colorOf = (t: string) => TYPE_COLORS[s(types.find((r) => s(r.name) === t)?.color)] ?? MUTED;
    const marks = rowsOf(st, "marks");
    const heat = Array.from({ length: 12 }, () => 0);
    marks.forEach((m) => {
      const cx = Math.min(3, Math.max(0, Math.floor(n(m.x, 0) * 4)));
      const cy = Math.min(2, Math.max(0, Math.floor(n(m.y, 0) * 3)));
      heat[cy * 4 + cx]++;
    });
    const maxHeat = Math.max(1, ...heat);
    const totals = days.map((d) => types.reduce((a, t) => a + tallyCount(st, d, s(t.name)), 0));
    const logMark = (e: { clientX: number; clientY: number }) => {
      if (!active) return;
      const p = toPoint(e.clientX, e.clientY);
      const x = (p.x - CS.mapX) / CS.mapW;
      const y = (p.y - CS.mapY) / CS.mapH;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const withMark = setRows(st, "marks", [...marks, { id: rid(), x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, type: active }]);
      setState(addTally(withMark, today, active, 1));
    };
    return (
      <g>
        <Label x={16} y={30} fill={INK} weight={700} size={14}>Check sheet</Label>
        {days.map((d, j) => <Label key={d} x={CS.left + j * CS.cellW + CS.cellW / 2} y={CS.top - 8} anchor="middle" fill={d === today ? theme.ink : INK} weight={d === today ? 700 : 400}>{d}</Label>)}
        <Label x={CS.left + days.length * CS.cellW + 30} y={CS.top - 8} anchor="middle" fill={INK} weight={700}>Total</Label>
        {types.map((t, i) => {
          const y = CS.top + i * CS.cellH;
          const name = s(t.name);
          const total = days.reduce((a, d) => a + tallyCount(st, d, name), 0);
          return (
            <g key={t.id}>
              <circle cx={22} cy={y + CS.cellH / 2} r={6} fill={colorOf(name)} />
              <Label x={34} y={y + CS.cellH / 2 + 4} fill={INK} weight={name === active ? 700 : 400}>{wrap(name, 14, 1)[0]}</Label>
              {days.map((d, j) => {
                const c = tallyCount(st, d, name);
                const change = (delta: number) => setState(addTally(st, d, name, delta));
                return (
                  <g key={d} className="vclick" tabIndex={0} role="button" aria-label={`${name}, ${d}: ${c}. Press Enter to add one, minus to remove one.`}
                    onClick={(e) => change(e.shiftKey ? -1 : 1)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); change(1); } if (e.key === "-") change(-1); }}>
                    <rect x={CS.left + j * CS.cellW} y={y} width={CS.cellW} height={CS.cellH} fill={d === today ? theme.tint : "#fff"} stroke={LINE} />
                    <TallyMarks x={CS.left + j * CS.cellW + 8} y={y + CS.cellH / 2} count={c} color={colorOf(name)} />
                    <Label x={CS.left + (j + 1) * CS.cellW - 6} y={y + CS.cellH - 6} anchor="end" size={11}>{c || ""}</Label>
                  </g>
                );
              })}
              <rect x={CS.left + days.length * CS.cellW} y={y} width={60} height={CS.cellH} fill={theme.soft} stroke={LINE} />
              <Label x={CS.left + days.length * CS.cellW + 30} y={y + CS.cellH / 2 + 5} anchor="middle" fill={INK} weight={700}>{total}</Label>
            </g>
          );
        })}
        <Label x={34} y={CS.top + types.length * CS.cellH + CS.cellH / 2 + 4} fill={INK} weight={700}>All defects</Label>
        {totals.map((t, j) => <Label key={j} x={CS.left + j * CS.cellW + CS.cellW / 2} y={CS.top + types.length * CS.cellH + CS.cellH / 2 + 4} anchor="middle" fill={INK} weight={700}>{t}</Label>)}
        <Label x={CS.left + days.length * CS.cellW + 30} y={CS.top + types.length * CS.cellH + CS.cellH / 2 + 4} anchor="middle" fill={INK} weight={700}>{totals.reduce((a, b) => a + b, 0)}</Label>

        <Label x={CS.mapX} y={30} fill={INK} weight={700} size={14}>Where defects occur (front panel)</Label>
        <g className="vclick" onClick={logMark} aria-label={`Part outline. Click to mark a ${active} defect.`}>
          <rect x={CS.mapX} y={CS.mapY} width={CS.mapW} height={CS.mapH} rx={18} fill="#F7F9FB" stroke={INK} strokeWidth={2} />
          {heat.map((h, i) => (h ? <rect key={i} x={CS.mapX + (i % 4) * (CS.mapW / 4)} y={CS.mapY + Math.floor(i / 4) * (CS.mapH / 3)} width={CS.mapW / 4} height={CS.mapH / 3} fill={STATUS.badFill} opacity={0.05 + 0.3 * (h / maxHeat)} /> : null))}
          <rect x={CS.mapX + 120} y={CS.mapY + 70} width={180} height={110} rx={8} fill="#fff" stroke={FAINT} strokeWidth={1.5} />
          <Label x={CS.mapX + 210} y={CS.mapY + 130} anchor="middle" size={11}>Display window</Label>
          {[[30, 30], [CS.mapW - 30, 30], [30, CS.mapH - 30], [CS.mapW - 30, CS.mapH - 30]].map(([hx, hy], i) => <circle key={i} cx={CS.mapX + hx} cy={CS.mapY + hy} r={9} fill="#fff" stroke={FAINT} strokeWidth={1.5} />)}
        </g>
        {marks.map((m) => {
          const describeMark = () => `${s(m.type)} at ${Math.round(n(m.x, 0) * 100)}% across, ${Math.round(n(m.y, 0) * 100)}% down`;
          return <circle key={m.id} cx={CS.mapX + n(m.x, 0) * CS.mapW} cy={CS.mapY + n(m.y, 0) * CS.mapH} r={5.5} fill={colorOf(s(m.type))} stroke="#fff" strokeWidth={1.2} {...tipHandlers(tip, describeMark)} />;
        })}
        <Label x={CS.mapX} y={CS.mapY + CS.mapH + 26} size={12}>{`Clicking the part logs a ${active || "defect"} on ${today}. Red shading marks the densest areas.`}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const types = rowsOf(st, "types").map((r) => s(r.name)).filter(Boolean);
    const days = csDays(st);
    const byType = types.map((t) => ({ t, c: days.reduce((a, d) => a + tallyCount(st, d, t), 0) })).sort((a, b) => b.c - a.c);
    const total = byType.reduce((a, b) => a + b.c, 0);
    return [
      { label: "Defects tallied", value: String(total) },
      { label: "Most frequent", value: byType[0] && total ? `${byType[0].t} (${pct(byType[0].c / total, 0)})` : "—", tone: "warn" },
      { label: "Locations marked", value: String(rowsOf(st, "marks").length) },
    ];
  },
};

// ---------- Run chart ----------

const RC = { w: 920, h: 380, l: 64, r: 30, t: 30, b: 50 };

export const runChart: VisualDef = {
  id: "runchart",
  phase: "M",
  name: "Run chart",
  short: "The metric over time with its median, flagging shifts and trends.",
  hint: "Amber squares are shifts (6 or more points on one side of the median). Amber triangles are trends (5 or more points going the same way).",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M3,28 L9,20 L14,24 L20,12 L26,18 L31,8 L37,14" fill="none" stroke={color} strokeWidth={1.8} />
      <line x1={3} x2={37} y1={18} y2={18} stroke={color} strokeDasharray="3 2" opacity={0.6} />
    </svg>
  ),
  tables: [{ key: "points", label: "Data in time order", addLabel: "Add a point", blank: (st) => ({ label: String(rowsOf(st, "points").length + 1), value: null }),
    fields: [{ key: "label", label: "Period", type: "text" }, { key: "value", label: "Value", type: "number" }] }],
  params: [
    { key: "measure", label: "What is measured", type: "text" },
    { key: "goal", label: "Goal (optional)", type: "number" },
  ],
  sample: () => {
    const vals = [91.2, 92.5, 90.8, 93.1, 91.7, 92.2, 90.4, 92.9, 91.5, 92.0, 91.1, 93.4, 92.3, 91.0, 92.6, 94.1, 94.8, 95.3, 94.6, 95.9, 96.2, 95.4, 96.8, 96.1];
    return state({ points: vals.map((value, i) => ({ label: `W${i + 1}`, value })) }, { measure: "First-pass yield (%)", goal: 96 });
  },
  size: () => ({ w: RC.w, h: RC.h }),
  Extra: worksheetImport({ table: "points", valueField: "value", labelField: "label", prompt: "Or copy a worksheet column, in row order:" }),
  Render: ({ state: st, theme, tip }) => {
    const pts = rowsOf(st, "points").map((r) => ({ label: s(r.label), v: n(r.value) })).filter((p) => Number.isFinite(p.v));
    if (pts.length < 2) return <Label x={RC.w / 2} y={RC.h / 2} anchor="middle" fill={STATUS.warn}>Add at least two values to draw the run chart.</Label>;
    const values = pts.map((p) => p.v);
    const sig = runSignals(values);
    const goal = param(st, "goal");
    const all = [...values, sig.median, ...(Number.isFinite(goal) ? [goal] : [])];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const pad = (hi - lo || 1) * 0.1;
    const y = (v: number) => RC.t + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (RC.h - RC.t - RC.b);
    const x = (i: number) => RC.l + (i + 0.5) * ((RC.w - RC.l - RC.r) / pts.length);
    const every = Math.max(1, Math.ceil(pts.length / 14));
    return (
      <g>
        {niceTicks(lo - pad, hi + pad, 5).map((t) => <g key={t}><line x1={RC.l} x2={RC.w - RC.r} y1={y(t)} y2={y(t)} stroke="#EEF1F4" /><Label x={RC.l - 8} y={y(t) + 4} anchor="end">{num(t, 4)}</Label></g>)}
        <line x1={RC.l} x2={RC.w - RC.r} y1={y(sig.median)} y2={y(sig.median)} stroke={INK} strokeDasharray="6 4" strokeWidth={1.4} />
        <Label x={RC.w - RC.r} y={y(sig.median) - 6} anchor="end" fill={INK}>{`Median ${num(sig.median, 4)}`}</Label>
        {Number.isFinite(goal) && <g><line x1={RC.l} x2={RC.w - RC.r} y1={y(goal)} y2={y(goal)} stroke={STATUS.goodFill} strokeWidth={1.6} /><Label x={RC.l + 4} y={y(goal) - 6} fill={STATUS.good} weight={700}>{`Goal ${num(goal, 4)}`}</Label></g>}
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.v)}`).join("")} fill="none" stroke={theme.color} strokeWidth={2.2} />
        {pts.map((p, i) => {
          const inShift = sig.shift.has(i);
          const inTrend = sig.trend.has(i);
          const describePoint = () => `${p.label}: ${num(p.v, 4)}${inShift ? ". Part of a shift" : ""}${inTrend ? ". Part of a trend" : ""}`;
          const props = { tabIndex: 0, "aria-label": describePoint(), ...tipHandlers(tip, describePoint) };
          if (inTrend) return <path key={i} d={`M${x(i)},${y(p.v) - 7} l7,12 h-14 z`} fill={STATUS.warnFill} stroke="#fff" {...props} />;
          if (inShift) return <rect key={i} x={x(i) - 5.5} y={y(p.v) - 5.5} width={11} height={11} fill={STATUS.warnFill} stroke="#fff" {...props} />;
          return <circle key={i} cx={x(i)} cy={y(p.v)} r={4} fill={theme.color} {...props} />;
        })}
        {pts.map((p, i) => (i % every === 0 ? <Label key={`x${i}`} x={x(i)} y={RC.h - RC.b + 18} anchor="middle">{p.label}</Label> : null))}
        <Label x={RC.l} y={18} fill={INK} weight={700}>{s(st.params.measure) || "Value"}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const values = rowsOf(st, "points").map((r) => n(r.value)).filter(Number.isFinite);
    if (values.length < 2) return [];
    const sig = runSignals(values);
    return [
      { label: "Points", value: String(values.length) },
      { label: "Median", value: num(sig.median, 4) },
      { label: "Runs", value: String(sig.runs) },
      { label: "Shift signal", value: sig.shift.size ? `${sig.shift.size} points` : "None", tone: sig.shift.size ? "warn" : "good" },
      { label: "Trend signal", value: sig.trend.size ? `${sig.trend.size} points` : "None", tone: sig.trend.size ? "warn" : "good" },
    ];
  },
};

// ---------- Histogram ----------

const HG = { w: 920, h: 400, l: 56, r: 30, t: 40, b: 50 };

function histData(st: VisualState) {
  const values = rowsOf(st, "values").map((r) => n(r.value)).filter(Number.isFinite);
  const width = param(st, "bin");
  let bins = histogramBins(values);
  if (values.length && width > 0) {
    const lo = Math.floor(Math.min(...values) / width) * width;
    const count = Math.min(200, Math.ceil((Math.max(...values) - lo) / width) + 1);
    bins = Array.from({ length: count }, (_, i) => ({ x0: lo + i * width, x1: lo + (i + 1) * width, count: 0 }));
    values.forEach((v) => bins[Math.min(count - 1, Math.floor((v - lo) / width))].count++);
  }
  return { values, bins };
}

export const histogram: VisualDef = {
  id: "histogram",
  phase: "M",
  name: "Histogram",
  short: "Distribution of a measurement with mean, median, spec limits and a normal curve.",
  hint: "Red bars fall outside the spec limits. Set a bin width to change the grouping.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[4, 26], [10, 16], [16, 6], [22, 10], [28, 20], [34, 28]].map(([x, y]) => <rect key={x} x={x} y={y} width={5} height={36 - y} fill={color} />)}
    </svg>
  ),
  tables: [{ key: "values", label: "Measurements", addLabel: "Add a value", blank: () => ({ value: null }), fields: [{ key: "value", label: "Value", type: "number" }] }],
  params: [
    { key: "measure", label: "What is measured", type: "text" },
    { key: "bin", label: "Bin width (blank = automatic)", type: "number" },
    { key: "lsl", label: "Lower spec limit", type: "number" },
    { key: "usl", label: "Upper spec limit", type: "number" },
    { key: "normal", label: "Show the normal curve", type: "check" },
  ],
  sample: () => {
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const values = Array.from({ length: 120 }, () => {
      const u = Math.max(1e-9, rand());
      return Math.round((25.004 + 0.011 * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())) * 10000) / 10000;
    });
    return state({ values: values.map((value) => ({ value })) }, { measure: "Shaft diameter (mm)", bin: null, lsl: 24.975, usl: 25.025, normal: true });
  },
  size: () => ({ w: HG.w, h: HG.h }),
  Extra: worksheetImport({ table: "values", valueField: "value", prompt: "Or copy a worksheet column:" }),
  Render: ({ state: st, theme, tip }) => {
    const { values, bins } = histData(st);
    if (values.length < 2) return <Label x={HG.w / 2} y={HG.h / 2} anchor="middle" fill={STATUS.warn}>Add at least two values to draw the histogram.</Label>;
    const d = describe(values);
    const lsl = param(st, "lsl");
    const usl = param(st, "usl");
    const specs = [lsl, usl].filter(Number.isFinite);
    const lo = Math.min(bins[0].x0, ...specs, d.mean - 3.2 * d.sd);
    const hi = Math.max(bins[bins.length - 1].x1, ...specs, d.mean + 3.2 * d.sd);
    const x = (v: number) => HG.l + ((v - lo) / (hi - lo || 1)) * (HG.w - HG.l - HG.r);
    const bw = bins[0].x1 - bins[0].x0;
    const curvePeak = (normalPdf(0) / d.sd) * values.length * bw;
    const maxY = Math.max(...bins.map((b) => b.count), st.params.normal === true ? curvePeak : 0) * 1.1;
    const y = (c: number) => HG.h - HG.b - (c / maxY) * (HG.h - HG.t - HG.b);
    const outside = (b: { x0: number; x1: number }) => (Number.isFinite(lsl) && b.x1 <= lsl) || (Number.isFinite(usl) && b.x0 >= usl);
    const marker = (v: number, label: string, color: string, dash?: string, row = 0) => (
      <g key={label}>
        <line x1={x(v)} x2={x(v)} y1={HG.t - 6 + row * 14} y2={HG.h - HG.b} stroke={color} strokeWidth={1.8} strokeDasharray={dash} />
        <Label x={x(v) + 4} y={HG.t + 4 + row * 14} fill={color} weight={700} size={11}>{label}</Label>
      </g>
    );
    return (
      <g>
        <line x1={HG.l} x2={HG.w - HG.r} y1={HG.h - HG.b} y2={HG.h - HG.b} stroke={FAINT} />
        {bins.map((b, i) => {
          const describeBin = () => `${num(b.x0, 5)} to ${num(b.x1, 5)}: ${b.count} values (${pct(b.count / values.length, 1)})${outside(b) ? ", outside spec" : ""}`;
          return <rect key={i} x={x(b.x0) + 1} y={y(b.count)} width={Math.max(1, x(b.x1) - x(b.x0) - 2)} height={HG.h - HG.b - y(b.count)} fill={outside(b) ? STATUS.badFill : theme.color} tabIndex={0} aria-label={describeBin()} {...tipHandlers(tip, describeBin)} />;
        })}
        {st.params.normal === true && (
          <path fill="none" stroke={INK} strokeWidth={1.6} d={Array.from({ length: 121 }, (_, k) => {
            const v = lo + ((hi - lo) * k) / 120;
            return `${k ? "L" : "M"}${x(v).toFixed(1)},${y((normalPdf((v - d.mean) / d.sd) / d.sd) * values.length * bw).toFixed(1)}`;
          }).join("")} />
        )}
        {marker(d.mean, `Mean ${num(d.mean, 5)}`, INK, undefined, 0)}
        {marker(d.median, `Median ${num(d.median, 5)}`, MUTED, "4 3", 1)}
        {Number.isFinite(lsl) && marker(lsl, `LSL ${num(lsl, 5)}`, STATUS.badFill, "6 4", 2)}
        {Number.isFinite(usl) && marker(usl, `USL ${num(usl, 5)}`, STATUS.badFill, "6 4", 2)}
        {niceTicks(lo, hi, 7).map((t) => <Label key={t} x={x(t)} y={HG.h - HG.b + 18} anchor="middle">{num(t, 5)}</Label>)}
        <Label x={(HG.l + HG.w - HG.r) / 2} y={HG.h - 8} anchor="middle" fill={INK} weight={700}>{s(st.params.measure) || "Value"}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const { values } = histData(st);
    if (values.length < 2) return [];
    const d = describe(values);
    const lsl = param(st, "lsl");
    const usl = param(st, "usl");
    const out = values.filter((v) => (Number.isFinite(lsl) && v < lsl) || (Number.isFinite(usl) && v > usl)).length;
    return [
      { label: "N", value: String(values.length) },
      { label: "Mean", value: num(d.mean, 5) },
      { label: "StDev", value: num(d.sd, 4) },
      { label: "Median", value: num(d.median, 5) },
      { label: "Outside spec", value: `${out} (${pct(out / values.length, 1)})`, tone: out ? "bad" : "good" },
    ];
  },
};

export const MEASURE_VISUALS = [flowchart, swimlane, vsm, spaghetti, checkSheet, runChart, histogram];

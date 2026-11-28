/** Define phase visuals: SIPOC, CTQ tree, stakeholder matrix, Gantt chart, affinity diagram. */
import { KeyboardEvent, PointerEvent, useState } from "react";
import type { Sipoc } from "../../forms/DefineForms";
import { PHASE_THEME, STATUS } from "../../theme/phases";
import { PHASES } from "../../tools/catalog";
import { PHASE_ORDER, type PhaseKey } from "../../tools/types";
import { DISPLAY_FONT, tipHandlers } from "../../components/charts/scale";
import {
  addDays, daysBetween, FAINT, FONT, INK, initials, isoDay, Label, LINE, Lines, MUTED, n, parseDate, rowsOf, s, state, todayIso, updateRow, wrap,
} from "../kit";
import type { Metric, Row, VisualDef, VisualState } from "../types";

// ---------- SIPOC ----------

const SIPOC_COLS = [
  { key: "supplier", form: "suppliers", letter: "S", word: "Suppliers" },
  { key: "input", form: "inputs", letter: "I", word: "Inputs" },
  { key: "process", form: "process", letter: "P", word: "Process" },
  { key: "output", form: "outputs", letter: "O", word: "Outputs" },
  { key: "customer", form: "customers", letter: "C", word: "Customers" },
] as const;

const lines = (t: string | undefined) => (t ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

function sipocFromForm(value: unknown): VisualState {
  const f = (value ?? {}) as Partial<Sipoc>;
  const cols = SIPOC_COLS.map((c) => lines(f[c.form]));
  const depth = Math.max(1, ...cols.map((c) => c.length));
  return state({ rows: Array.from({ length: depth }, (_, i) => Object.fromEntries(SIPOC_COLS.map((c, j) => [c.key, cols[j][i] ?? ""]))) });
}

function sipocToForm(st: VisualState): Sipoc {
  const out = {} as Sipoc;
  SIPOC_COLS.forEach((c) => {
    out[c.form] = rowsOf(st, "rows").map((r) => s(r[c.key])).filter(Boolean).join("\n");
  });
  return out;
}

function sipocColumns(st: VisualState): string[][] {
  return SIPOC_COLS.map((c) => rowsOf(st, "rows").map((r) => s(r[c.key])).filter(Boolean));
}

const SIPOC_COL_W = 176;
const SIPOC_GAP = 24;

export const sipoc: VisualDef = {
  id: "sipoc",
  phase: "D",
  name: "SIPOC diagram",
  short: "Suppliers, inputs, process steps, outputs and customers on one page.",
  hint: "Edit the rows on the left. This is the same SIPOC as the Define form in the workbench.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={2 + i * 7.4} y={8} width={6.4} height={6} rx={1} fill={i === 2 ? color : "none"} stroke={color} />)}
      {[0, 1, 2, 3, 4].map((i) => <rect key={`b${i}`} x={2 + i * 7.4} y={17} width={6.4} height={4} rx={1} fill={color} opacity={0.35} />)}
      {[0, 1, 2, 3, 4].map((i) => <rect key={`c${i}`} x={2 + i * 7.4} y={24} width={6.4} height={4} rx={1} fill={color} opacity={0.2} />)}
    </svg>
  ),
  tables: [{
    key: "rows",
    label: "SIPOC rows",
    help: "One item per cell. Columns are independent lists; list process steps in order.",
    addLabel: "Add a row",
    blank: () => ({ supplier: "", input: "", process: "", output: "", customer: "" }),
    fields: SIPOC_COLS.map((c) => ({ key: c.key, label: c.word, type: "text" as const })),
  }],
  params: [],
  sample: () => sipocFromForm({
    suppliers: "Production line\nPackaging vendor",
    inputs: "Finished units\nInspection checklist\nSampling plan",
    process: "Receive batch\nDraw sample\nInspect units\nRecord defects\nRelease or hold batch",
    outputs: "Inspection record\nReleased batch\nHold notice",
    customers: "Online orders\nRetail stores\nQuality engineer",
  }),
  link: { formId: "sipoc", fromForm: sipocFromForm, toForm: sipocToForm },
  size: (st) => ({ w: 5 * SIPOC_COL_W + 4 * SIPOC_GAP + 24, h: 140 + Math.max(1, ...sipocColumns(st).map((c) => c.length)) * 60 + 20 }),
  Render: ({ state: st, theme, tip }) => {
    const cols = sipocColumns(st);
    return (
      <g>
        {SIPOC_COLS.map((c, j) => {
          const x = 12 + j * (SIPOC_COL_W + SIPOC_GAP);
          const isProcess = c.key === "process";
          const fill = isProcess ? theme.ink : theme.color;
          return (
            <g key={c.key}>
              <path d={`M${x},16 h${SIPOC_COL_W - 14} l14,40 l-14,40 h-${SIPOC_COL_W - 14} ${j === 0 ? "z" : "l14,-40 z"}`} fill={fill} />
              <text x={x + SIPOC_COL_W / 2} y={52} textAnchor="middle" fontFamily={DISPLAY_FONT} fontWeight={600} fontSize={34} fill="#fff">{c.letter}</text>
              <text x={x + SIPOC_COL_W / 2} y={80} textAnchor="middle" fontFamily={FONT} fontSize={14} fill="#fff" fontWeight={700}>{c.word}</text>
              {cols[j].map((item, i) => {
                const y = 120 + i * 60;
                return (
                  <g key={i} tabIndex={0} aria-label={`${c.word}: ${item}`} {...tipHandlers(tip, () => `${c.word}: ${item}`)}>
                    <rect x={x} y={y} width={SIPOC_COL_W} height={46} rx={8} fill={isProcess ? theme.soft : theme.tint} stroke={isProcess ? theme.color : LINE} />
                    {isProcess && <text x={x + 12} y={y + 27} fontFamily={FONT} fontSize={13} fontWeight={700} fill={theme.ink}>{i + 1}</text>}
                    <Lines x={x + (isProcess ? 26 : 0) + (SIPOC_COL_W - (isProcess ? 26 : 0)) / 2} y={y + 23} lines={wrap(item, isProcess ? 18 : 21, 2)} size={13} />
                    {isProcess && i < cols[j].length - 1 && <path d={`M${x + SIPOC_COL_W / 2 - 5},${y + 50} l5,7 l5,-7`} stroke={theme.color} strokeWidth={2} fill="none" />}
                  </g>
                );
              })}
              {cols[j].length === 0 && (
                <g>
                  <rect x={x} y={120} width={SIPOC_COL_W} height={46} rx={8} fill="none" stroke={STATUS.warnFill} strokeDasharray="5 4" />
                  <Label x={x + SIPOC_COL_W / 2} y={147} anchor="middle" fill={STATUS.warn}>Add {c.word.toLowerCase()}</Label>
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const cols = sipocColumns(st);
    const steps = cols[2].length;
    const out: Metric[] = [
      { label: "Process steps", value: String(steps), tone: steps >= 4 && steps <= 7 ? "good" : "warn" },
      { label: "Suppliers", value: String(cols[0].length) },
      { label: "Customers", value: String(cols[4].length) },
    ];
    const empty = SIPOC_COLS.filter((_, j) => cols[j].length === 0).map((c) => c.word);
    if (empty.length) out.push({ label: "Empty columns", value: empty.join(", "), tone: "bad" });
    return out;
  },
};

// ---------- CTQ tree ----------

interface CtqLayout {
  leaves: { row: Row; y: number }[];
  drivers: { key: string; label: string; need: string; y: number; first: number; last: number }[];
  needs: { label: string; y: number; first: number; last: number }[];
}

function ctqLayout(st: VisualState): CtqLayout {
  const rows = rowsOf(st, "rows").filter((r) => s(r.need) || s(r.driver) || s(r.ctq));
  const needOrder: string[] = [];
  rows.forEach((r) => !needOrder.includes(s(r.need)) && needOrder.push(s(r.need)));
  const leaves: CtqLayout["leaves"] = [];
  const drivers: CtqLayout["drivers"] = [];
  const needs: CtqLayout["needs"] = [];
  let i = 0;
  for (const need of needOrder) {
    const inNeed = rows.filter((r) => s(r.need) === need);
    const driverOrder: string[] = [];
    inNeed.forEach((r) => !driverOrder.includes(s(r.driver)) && driverOrder.push(s(r.driver)));
    const firstNeed = i;
    for (const driver of driverOrder) {
      const firstDriver = i;
      inNeed.filter((r) => s(r.driver) === driver).forEach((row) => {
        leaves.push({ row, y: 70 + i * 64 });
        i++;
      });
      drivers.push({ key: `${need}|${driver}`, label: driver, need, y: 70 + ((firstDriver + i - 1) / 2) * 64, first: firstDriver, last: i - 1 });
    }
    needs.push({ label: need, y: 70 + ((firstNeed + i - 1) / 2) * 64, first: firstNeed, last: i - 1 });
  }
  return { leaves, drivers, needs };
}

const elbow = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} H${(x1 + x2) / 2} V${y2} H${x2}`;

export const ctqTree: VisualDef = {
  id: "ctq",
  phase: "D",
  name: "CTQ tree",
  short: "Turns the voice of the customer into measurable requirements.",
  hint: "Each row is one measurable requirement. Rows that share a need and driver are grouped.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={2} y={16} width={10} height={8} rx={1.5} fill={color} />
      {[6, 18, 30].map((y) => <rect key={y} x={26} y={y - 3} width={12} height={6} rx={1.5} fill="none" stroke={color} />)}
      <rect x={14} y={9} width={9} height={6} rx={1.5} fill={color} opacity={0.5} />
      <rect x={14} y={25} width={9} height={6} rx={1.5} fill={color} opacity={0.5} />
      <path d="M12,20 H13 M23,12 H26 M23,28 H26 M23,12 V6 H26 M23,28 V30 H26" stroke={color} fill="none" />
    </svg>
  ),
  tables: [{
    key: "rows",
    label: "Requirements",
    addLabel: "Add a requirement",
    help: "Need: what the customer says. Driver: what that need depends on. CTQ: a measurable requirement with its spec.",
    blank: (st) => ({ need: s(rowsOf(st, "rows").at(-1)?.need), driver: "", ctq: "", spec: "" }),
    fields: [
      { key: "need", label: "Customer need", type: "text", wide: true },
      { key: "driver", label: "Driver", type: "text" },
      { key: "ctq", label: "CTQ (measure)", type: "text" },
      { key: "spec", label: "Spec or target", type: "text", placeholder: "e.g. ≤ 0.5%" },
    ],
  }],
  params: [],
  sample: () => state({ rows: [
    { need: "My order arrives undamaged", driver: "Packaging protects the part", ctq: "Damaged on arrival", spec: "≤ 0.5% of orders" },
    { need: "My order arrives undamaged", driver: "Units leave inspection defect-free", ctq: "Proportion defective at release", spec: "≤ 3.0%" },
    { need: "My order arrives undamaged", driver: "Units leave inspection defect-free", ctq: "Inspection escape rate", spec: "≤ 1 per 1,000" },
    { need: "My order is complete and on time", driver: "Picking is accurate", ctq: "Lines picked correctly", spec: "≥ 99.8%" },
    { need: "My order is complete and on time", driver: "Release is not delayed", ctq: "Batch hold time", spec: "≤ 4 h" },
    { need: "My order is complete and on time", driver: "Release is not delayed", ctq: "Orders shipped by promise date", spec: "" },
  ] }),
  size: (st) => ({ w: 980, h: 70 + Math.max(1, ctqLayout(st).leaves.length) * 64 }),
  Render: ({ state: st, theme, tip }) => {
    const { leaves, drivers, needs } = ctqLayout(st);
    const NX = 16;
    const DX = 330;
    const CX = 646;
    return (
      <g>
        <Label x={NX} y={28} weight={700} fill={INK}>Customer need</Label>
        <Label x={DX} y={28} weight={700} fill={INK}>Driver</Label>
        <Label x={CX} y={28} weight={700} fill={INK}>Measurable CTQ and spec</Label>
        {needs.map((nd) => drivers.filter((d) => d.need === nd.label).map((d) => <path key={`e${d.key}`} d={elbow(NX + 250, nd.y, DX, d.y)} fill="none" stroke={theme.color} strokeWidth={1.6} />))}
        {drivers.map((d) => leaves.slice(d.first, d.last + 1).map((l) => <path key={`l${l.row.id}`} d={elbow(DX + 250, d.y, CX, l.y)} fill="none" stroke={theme.color} strokeWidth={1.4} />))}
        {needs.map((nd) => (
          <g key={nd.label}>
            <rect x={NX} y={nd.y - 26} width={250} height={52} rx={8} fill={theme.ink} />
            <Lines x={NX + 125} y={nd.y} lines={wrap(nd.label || "(no need)", 30, 2)} fill="#fff" weight={700} size={13} />
          </g>
        ))}
        {drivers.map((d) => (
          <g key={d.key}>
            <rect x={DX} y={d.y - 22} width={250} height={44} rx={8} fill={theme.soft} />
            <Lines x={DX + 125} y={d.y} lines={wrap(d.label || "(no driver)", 32, 2)} size={13} />
          </g>
        ))}
        {leaves.map(({ row, y }) => {
          const spec = s(row.spec);
          return (
            <g key={row.id} tabIndex={0} aria-label={`${s(row.ctq)}, spec ${spec || "missing"}`} {...tipHandlers(tip, () => `${s(row.ctq)}: ${spec || "no spec yet"}`)}>
              <rect x={CX} y={y - 26} width={318} height={52} rx={8} fill="#fff" stroke={spec ? theme.color : STATUS.warnFill} strokeWidth={1.6} strokeDasharray={spec ? undefined : "5 4"} />
              <Label x={CX + 12} y={y - 4} fill={INK} weight={700} size={13}>{wrap(s(row.ctq) || "(unnamed)", 40, 1)[0]}</Label>
              <Label x={CX + 12} y={y + 15} fill={spec ? MUTED : STATUS.warn} size={12}>{spec || "Add a spec or target"}</Label>
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const { leaves, drivers, needs } = ctqLayout(st);
    const missing = leaves.filter((l) => !s(l.row.spec)).length;
    return [
      { label: "Customer needs", value: String(needs.length) },
      { label: "Drivers", value: String(drivers.length) },
      { label: "CTQs", value: String(leaves.length) },
      { label: "CTQs without a spec", value: String(missing), tone: missing ? "warn" : "good" },
    ];
  },
};

// ---------- Stakeholder matrix ----------

const ATTITUDE_COLOR: Record<string, string> = { Supportive: STATUS.goodFill, Neutral: "#64748B", Resistant: STATUS.badFill };
const SM = { x0: 90, x1: 730, y0: 40, y1: 520 };
const toX = (interest: number) => SM.x0 + (Math.min(10, Math.max(0, interest)) / 10) * (SM.x1 - SM.x0);
const toY = (power: number) => SM.y1 - (Math.min(10, Math.max(0, power)) / 10) * (SM.y1 - SM.y0);
const half = (v: number) => Math.round(v * 2) / 2;

function quadrant(power: number, interest: number): string {
  if (power >= 5) return interest >= 5 ? "Manage closely" : "Keep satisfied";
  return interest >= 5 ? "Keep informed" : "Monitor";
}

export const stakeholderMatrix: VisualDef = {
  id: "stakeholder",
  phase: "D",
  name: "Stakeholder matrix",
  short: "Power against interest, so you know who to manage closely.",
  hint: "Drag a badge, or focus it and use the arrow keys, to move a stakeholder.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={4} y={4} width={15} height={15} fill={color} opacity={0.25} /><rect x={21} y={4} width={15} height={15} fill={color} />
      <rect x={4} y={21} width={15} height={15} fill={color} opacity={0.12} /><rect x={21} y={21} width={15} height={15} fill={color} opacity={0.4} />
    </svg>
  ),
  tables: [{
    key: "people",
    label: "Stakeholders",
    addLabel: "Add a stakeholder",
    blank: () => ({ name: "", role: "", power: 5, interest: 5, attitude: "Neutral" }),
    fields: [
      { key: "name", label: "Name", type: "text" },
      { key: "role", label: "Role", type: "text" },
      { key: "power", label: "Power (0–10)", type: "number", min: 0, max: 10 },
      { key: "interest", label: "Interest (0–10)", type: "number", min: 0, max: 10 },
      { key: "attitude", label: "Attitude", type: "select", options: ["Supportive", "Neutral", "Resistant"] },
    ],
  }],
  params: [],
  sample: () => state({ people: [
    { name: "Dana Ortiz", role: "Plant manager (sponsor)", power: 9.5, interest: 8, attitude: "Supportive" },
    { name: "Sam Patel", role: "Quality manager", power: 7, interest: 9, attitude: "Supportive" },
    { name: "Lee Moreau", role: "Production supervisor", power: 6.5, interest: 4, attitude: "Resistant" },
    { name: "Inspection team", role: "Inspectors, 3 shifts", power: 3, interest: 8.5, attitude: "Neutral" },
    { name: "Ari Novak", role: "Finance controller", power: 7.5, interest: 2.5, attitude: "Neutral" },
    { name: "Packaging vendor", role: "Supplier", power: 2, interest: 3, attitude: "Neutral" },
    { name: "Customer service", role: "Handles complaints", power: 2.5, interest: 7, attitude: "Supportive" },
  ] }),
  size: () => ({ w: 760, h: 600 }),
  Render: ({ state: st, setState, toPoint, tip }) => {
    const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
    const people = rowsOf(st, "people");
    const commit = (id: string, x: number, y: number) =>
      setState(updateRow(st, "people", id, { interest: half(((x - SM.x0) / (SM.x1 - SM.x0)) * 10), power: half(((SM.y1 - y) / (SM.y1 - SM.y0)) * 10) }));
    const mx = (SM.x0 + SM.x1) / 2;
    const my = (SM.y0 + SM.y1) / 2;
    const quads: [number, number, string, string][] = [[SM.x0, SM.y0, "Keep satisfied", "#F1F4F6"], [mx, SM.y0, "Manage closely", "#E8EEF8"], [SM.x0, my, "Monitor", "#FAFBFC"], [mx, my, "Keep informed", "#F1F4F6"]];
    return (
      <g>
        {quads.map(([x, y, label, fill]) => (
          <g key={label}>
            <rect x={x} y={y} width={(SM.x1 - SM.x0) / 2} height={(SM.y1 - SM.y0) / 2} fill={fill} stroke={LINE} />
            <Label x={x + 12} y={y + 22} weight={700} fill={INK} size={14}>{label}</Label>
          </g>
        ))}
        <Label x={(SM.x0 + SM.x1) / 2} y={SM.y1 + 34} anchor="middle" fill={INK} weight={700}>Interest in the project →</Label>
        <text x={36} y={(SM.y0 + SM.y1) / 2} transform={`rotate(-90 36 ${(SM.y0 + SM.y1) / 2})`} textAnchor="middle" fontFamily={FONT} fontSize={12} fontWeight={700} fill={INK}>Power and influence →</text>
        {[0, 5, 10].map((v) => <Label key={`x${v}`} x={toX(v)} y={SM.y1 + 16} anchor="middle">{v}</Label>)}
        {[0, 5, 10].map((v) => <Label key={`y${v}`} x={SM.x0 - 8} y={toY(v) + 4} anchor="end">{v}</Label>)}
        {people.map((p) => {
          const at = drag?.id === p.id ? drag : { x: toX(n(p.interest, 5)), y: toY(n(p.power, 5)) };
          const color = ATTITUDE_COLOR[s(p.attitude)] ?? ATTITUDE_COLOR.Neutral;
          const name = s(p.name) || "Unnamed";
          const describe = () => `${name} (${s(p.role) || "no role"}): power ${n(p.power, 5)}, interest ${n(p.interest, 5)}, ${s(p.attitude) || "Neutral"}. ${quadrant(n(p.power, 5), n(p.interest, 5))}.`;
          const onKey = (e: KeyboardEvent) => {
            const step: Record<string, [number, number]> = { ArrowUp: [0.5, 0], ArrowDown: [-0.5, 0], ArrowRight: [0, 0.5], ArrowLeft: [0, -0.5] };
            const d = step[e.key];
            if (!d) return;
            e.preventDefault();
            setState(updateRow(st, "people", p.id, { power: Math.min(10, Math.max(0, n(p.power, 5) + d[0])), interest: Math.min(10, Math.max(0, n(p.interest, 5) + d[1])) }));
          };
          return (
            <g key={p.id} className="vdrag" tabIndex={0} role="button" aria-label={`${describe()} Use arrow keys to move.`} onKeyDown={onKey}
              onPointerDown={(e: PointerEvent) => { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); setDrag({ id: p.id, ...toPoint(e.clientX, e.clientY) }); }}
              onPointerMove={(e: PointerEvent) => { if (drag?.id === p.id) setDrag({ id: p.id, ...toPoint(e.clientX, e.clientY) }); }}
              onPointerUp={() => { if (drag?.id === p.id) commit(p.id, drag.x, drag.y); setDrag(null); }}
              onPointerEnter={(e) => tip.show(e, describe())} onPointerLeave={() => tip.hide()}>
              <circle cx={at.x} cy={at.y} r={21} fill={color} stroke="#fff" strokeWidth={2.5} />
              <text x={at.x} y={at.y + 5} textAnchor="middle" fontFamily={FONT} fontSize={13} fontWeight={700} fill="#fff">{initials(name)}</text>
              <Label x={at.x} y={at.y + 36} anchor="middle" fill={INK} size={12}>{wrap(name, 18, 1)[0]}</Label>
            </g>
          );
        })}
        <g transform={`translate(${SM.x0} ${SM.y1 + 52})`}>
          {Object.entries(ATTITUDE_COLOR).map(([label, color], i) => (
            <g key={label} transform={`translate(${i * 130} 0)`}>
              <circle cx={7} cy={-4} r={7} fill={color} />
              <Label x={20} y={0} fill={INK}>{label}</Label>
            </g>
          ))}
        </g>
      </g>
    );
  },
  metrics: (st) => {
    const people = rowsOf(st, "people");
    const key = people.filter((p) => quadrant(n(p.power, 5), n(p.interest, 5)) === "Manage closely");
    const resistantKey = people.filter((p) => n(p.power, 5) >= 5 && s(p.attitude) === "Resistant");
    return [
      { label: "Stakeholders", value: String(people.length) },
      { label: "Manage closely", value: String(key.length) },
      { label: "Resistant with high power", value: resistantKey.length ? resistantKey.map((p) => s(p.name)).join(", ") : "None", tone: resistantKey.length ? "bad" : "good" },
    ];
  },
};

// ---------- Gantt chart ----------

const PHASE_NAMES = PHASE_ORDER.map((k) => PHASES[k].name);
const phaseKeyOf = (name: string): PhaseKey => PHASE_ORDER.find((k) => PHASES[k].name === name) ?? "D";
const GANTT = { left: 230, right: 950, top: 56, row: 30 };

function ganttRange(st: VisualState) {
  const rows = rowsOf(st, "tasks");
  const starts = rows.map((r) => parseDate(r.start)).filter((x): x is number => x !== null);
  const ends = rows.map((r) => parseDate(r.end)).filter((x): x is number => x !== null);
  const today = parseDate(st.params.today) ?? parseDate(todayIso())!;
  if (starts.length === 0) return { lo: today - 7 * 86_400_000, hi: today + 28 * 86_400_000, today };
  return { lo: Math.min(...starts), hi: Math.max(...ends, ...starts) + 86_400_000, today };
}

function lateTasks(st: VisualState): Row[] {
  const { today } = ganttRange(st);
  return rowsOf(st, "tasks").filter((r) => {
    const end = parseDate(r.end);
    return end !== null && end < today && n(r.progress, 0) < 100;
  });
}

export const gantt: VisualDef = {
  id: "gantt",
  phase: "D",
  name: "Gantt chart",
  short: "Project tasks and tollgates on a timeline, coloured by phase.",
  hint: "Bars show planned dates; the darker part is progress. Diamonds are milestones. Red outlines are late tasks.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[3, 14], [9, 16], [16, 12], [22, 14]].map(([x, w], i) => <rect key={i} x={x} y={6 + i * 8} width={w} height={5} rx={1} fill={color} opacity={1 - i * 0.18} />)}
      <path d="M33,30 l3,3 l-3,3 l-3,-3 z" fill={color} />
    </svg>
  ),
  tables: [{
    key: "tasks",
    label: "Tasks",
    addLabel: "Add a task",
    blank: (st) => {
      const last = rowsOf(st, "tasks").at(-1);
      const start = s(last?.end) || todayIso();
      return { task: "", phase: s(last?.phase) || "Define", start, end: addDays(start, 7), progress: 0, milestone: false };
    },
    fields: [
      { key: "task", label: "Task", type: "text", wide: true },
      { key: "phase", label: "Phase", type: "select", options: PHASE_NAMES },
      { key: "start", label: "Start", type: "date" },
      { key: "end", label: "End", type: "date" },
      { key: "progress", label: "Done (%)", type: "number", min: 0, max: 100 },
      { key: "milestone", label: "Milestone", type: "check" },
    ],
  }],
  params: [{ key: "today", label: "Status date", type: "date", help: "Tasks that should have finished by this date are flagged." }],
  sample: () => {
    const t0 = addDays(todayIso(), -38);
    const plan: [string, string, number, number, number, boolean][] = [
      ["Charter and SIPOC", "Define", 0, 9, 100, false], ["Define tollgate", "Define", 9, 9, 100, true],
      ["Data collection plan", "Measure", 10, 16, 100, false], ["Baseline P chart and sigma level", "Measure", 14, 25, 100, false],
      ["Measure tollgate", "Measure", 25, 25, 100, true], ["Test suspected causes", "Analyze", 26, 40, 60, false],
      ["Root-cause review", "Analyze", 38, 44, 0, false], ["Analyze tollgate", "Analyze", 45, 45, 0, true],
      ["Pilot the countermeasure", "Improve", 46, 62, 0, false], ["Improve tollgate", "Improve", 63, 63, 0, true],
      ["Control plan and handover", "Control", 64, 76, 0, false], ["Project close", "Control", 77, 77, 0, true],
    ];
    return state({ tasks: plan.map(([task, phase, a, b, progress, milestone]) => ({ task, phase, start: addDays(t0, a), end: addDays(t0, b), progress, milestone })) }, { today: todayIso() });
  },
  size: (st) => ({ w: 980, h: GANTT.top + Math.max(1, rowsOf(st, "tasks").length) * GANTT.row + 30 }),
  Render: ({ state: st, tip }) => {
    const rows = rowsOf(st, "tasks");
    const { lo, hi, today } = ganttRange(st);
    const x = (ms: number) => GANTT.left + ((ms - lo) / Math.max(1, hi - lo)) * (GANTT.right - GANTT.left);
    const late = new Set(lateTasks(st).map((r) => r.id));
    const totalDays = Math.max(1, daysBetween(lo, hi));
    const stepDays = totalDays > 120 ? 28 : totalDays > 50 ? 14 : 7;
    const ticks: number[] = [];
    for (let t = lo; t <= hi; t += stepDays * 86_400_000) ticks.push(t);
    const fmt = (ms: number) => new Date(ms).toLocaleDateString("en-US", { day: "numeric", month: "short", timeZone: "UTC" });
    const bottom = GANTT.top + rows.length * GANTT.row;
    return (
      <g>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={GANTT.top - 8} y2={bottom} stroke={LINE} />
            <Label x={x(t) + 3} y={GANTT.top - 14}>{fmt(t)}</Label>
          </g>
        ))}
        <Label x={16} y={GANTT.top - 14} weight={700} fill={INK}>Task</Label>
        {rows.map((r, i) => {
          const y = GANTT.top + i * GANTT.row;
          const a = parseDate(r.start);
          const b = parseDate(r.end);
          const k = phaseKeyOf(s(r.phase));
          const t = PHASE_THEME[k];
          const done = Math.min(100, Math.max(0, n(r.progress, 0)));
          const label = s(r.task) || "Unnamed task";
          const bad = a === null || b === null || b < a;
          const describe = () => bad ? `${label}: check the dates` : `${label} (${s(r.phase)}): ${fmt(a!)} to ${fmt(b!)}, ${done}% done${late.has(r.id) ? ". Late." : ""}`;
          return (
            <g key={r.id} tabIndex={0} aria-label={describe()} {...tipHandlers(tip, describe)}>
              {i % 2 === 0 && <rect x={0} y={y} width={980} height={GANTT.row} fill="#F7F9FB" />}
              <rect x={10} y={y + 9} width={10} height={10} rx={2} fill={t.color} />
              <Label x={28} y={y + 19} fill={INK} size={13}>{wrap(label, 28, 1)[0]}</Label>
              {bad ? (
                <Label x={GANTT.left + 6} y={y + 19} fill={STATUS.bad}>End date is missing or before the start</Label>
              ) : r.milestone === true ? (
                <path d={`M${x(b!)},${y + 5} l10,10 l-10,10 l-10,-10 z`} fill={done >= 100 ? t.ink : "#fff"} stroke={t.ink} strokeWidth={2} />
              ) : (
                <g>
                  <rect x={x(a!)} y={y + 7} width={Math.max(4, x(b! + 86_400_000) - x(a!))} height={16} rx={4} fill={t.soft} stroke={late.has(r.id) ? STATUS.badFill : t.color} strokeWidth={late.has(r.id) ? 2.2 : 1} />
                  <rect x={x(a!)} y={y + 7} width={Math.max(0, (x(b! + 86_400_000) - x(a!)) * (done / 100))} height={16} rx={4} fill={t.color} />
                </g>
              )}
            </g>
          );
        })}
        {today >= lo && today <= hi && (
          <g>
            <line x1={x(today)} x2={x(today)} y1={GANTT.top - 6} y2={bottom + 6} stroke={STATUS.badFill} strokeWidth={2} />
            <Label x={x(today)} y={bottom + 22} anchor="middle" fill={STATUS.bad} weight={700}>Today</Label>
          </g>
        )}
      </g>
    );
  },
  metrics: (st) => {
    const rows = rowsOf(st, "tasks").filter((r) => r.milestone !== true);
    const { lo, hi } = ganttRange(st);
    let weight = 0;
    let done = 0;
    rows.forEach((r) => {
      const a = parseDate(r.start);
      const b = parseDate(r.end);
      if (a === null || b === null || b < a) return;
      const d = daysBetween(a, b) + 1;
      weight += d;
      done += (d * Math.min(100, Math.max(0, n(r.progress, 0)))) / 100;
    });
    const late = lateTasks(st);
    const today = ganttRange(st).today;
    const next = rowsOf(st, "tasks").filter((r) => r.milestone === true && (parseDate(r.end) ?? 0) >= today).sort((a, b) => (parseDate(a.end) ?? 0) - (parseDate(b.end) ?? 0))[0];
    return [
      { label: "Project span", value: `${daysBetween(lo, hi)} days` },
      { label: "Complete", value: weight ? `${Math.round((done / weight) * 100)}%` : "—" },
      { label: "Late tasks", value: late.length ? late.map((r) => s(r.task)).join(", ") : "None", tone: late.length ? "bad" : "good" },
      { label: "Next milestone", value: next ? `${s(next.task)}, ${isoDay(parseDate(next.end)!)}` : "None left" },
    ];
  },
};

// ---------- Affinity diagram ----------

const STICKY: Record<string, string> = { Yellow: "#FEF3C7", Pink: "#FCE7F3", Blue: "#DBEAFE", Green: "#DCFCE7", Orange: "#FFEDD5" };
const AFF = { col: 220, gap: 18, noteH: 70, top: 70 };

function affinityGroups(st: VisualState): string[] {
  const out: string[] = [];
  rowsOf(st, "notes").forEach((r) => {
    const g = s(r.group) || "Unsorted";
    if (!out.includes(g)) out.push(g);
  });
  const sorted = out.filter((g) => g !== "Unsorted");
  return out.includes("Unsorted") ? [...sorted, "Unsorted"] : sorted;
}

export const affinity: VisualDef = {
  id: "affinity",
  phase: "D",
  name: "Affinity diagram",
  short: "Group brainstormed notes into themes on a sticky-note board.",
  hint: "Drag a note to another theme, or focus it and press the left or right arrow. Type a new theme name in the table to add a column.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {[[3, 4], [14, 4], [25, 4], [3, 16], [14, 16], [3, 28]].map(([x, y], i) => <rect key={i} x={x} y={y} width={9} height={9} rx={1} fill={["#FDE68A", "#FBCFE8", "#BFDBFE"][i % 3]} stroke={color} strokeWidth={0.6} />)}
    </svg>
  ),
  tables: [{
    key: "notes",
    label: "Notes",
    addLabel: "Add a note",
    blank: () => ({ note: "", group: "Unsorted", color: "Yellow" }),
    fields: [
      { key: "note", label: "Note", type: "text", wide: true },
      { key: "group", label: "Theme", type: "text" },
      { key: "color", label: "Colour", type: "select", options: Object.keys(STICKY) },
    ],
  }],
  params: [],
  sample: () => state({ notes: [
    { note: "Driver arrived outside the delivery window", group: "Delivery timing", color: "Yellow" },
    { note: "Order shipped two days after the promise date", group: "Delivery timing", color: "Yellow" },
    { note: "Nobody told me the order was delayed", group: "Communication", color: "Blue" },
    { note: "Tracking link showed the wrong status", group: "Communication", color: "Blue" },
    { note: "Support could not see my order history", group: "Communication", color: "Blue" },
    { note: "Box crushed on one corner", group: "Packaging", color: "Pink" },
    { note: "Part scratched through the plastic bag", group: "Packaging", color: "Pink" },
    { note: "Missing screws in the kit", group: "Order accuracy", color: "Green" },
    { note: "Received the left-hand part instead of right", group: "Order accuracy", color: "Green" },
    { note: "Two units failed on first use", group: "Product quality", color: "Orange" },
    { note: "Finish was uneven on the visible face", group: "Product quality", color: "Orange" },
    { note: "Invoice did not match the quote", group: "Unsorted", color: "Yellow" },
  ] }),
  size: (st) => {
    const groups = affinityGroups(st);
    const most = Math.max(1, ...groups.map((g) => rowsOf(st, "notes").filter((r) => (s(r.group) || "Unsorted") === g).length));
    return { w: Math.max(480, 16 + groups.length * (AFF.col + AFF.gap)), h: AFF.top + most * (AFF.noteH + 10) + 20 };
  },
  Render: ({ state: st, setState, toPoint, theme, tip }) => {
    const [drag, setDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
    const groups = affinityGroups(st);
    const notes = rowsOf(st, "notes");
    const colX = (i: number) => 16 + i * (AFF.col + AFF.gap);
    const moveTo = (id: string, group: string) => setState(updateRow(st, "notes", id, { group }));
    return (
      <g>
        {groups.map((g, i) => {
          const inGroup = notes.filter((r) => (s(r.group) || "Unsorted") === g);
          return (
            <g key={g}>
              <rect x={colX(i)} y={14} width={AFF.col} height={40} rx={8} fill={g === "Unsorted" ? "#64748B" : theme.ink} />
              <Label x={colX(i) + 12} y={39} fill="#fff" weight={700} size={14}>{wrap(g, 22, 1)[0]}</Label>
              <Label x={colX(i) + AFF.col - 12} y={39} fill="#fff" anchor="end" size={13}>{inGroup.length}</Label>
              {inGroup.map((r, j) => {
                const dragging = drag?.id === r.id;
                const nx = dragging ? drag.x - drag.dx : colX(i) + 8;
                const ny = dragging ? drag.y - drag.dy : AFF.top + j * (AFF.noteH + 10);
                const text = s(r.note) || "Empty note";
                const onKey = (e: KeyboardEvent) => {
                  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  const target = groups[Math.min(groups.length - 1, Math.max(0, i + d))];
                  if (target !== g) moveTo(r.id, target);
                };
                return (
                  <g key={r.id} className="vdrag" tabIndex={0} role="button" aria-label={`${text}. Theme: ${g}. Use left and right arrows to move.`} onKeyDown={onKey}
                    style={dragging ? { pointerEvents: "none" } : undefined}
                    onPointerDown={(e: PointerEvent) => {
                      e.stopPropagation();
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                      const p = toPoint(e.clientX, e.clientY);
                      setDrag({ id: r.id, x: p.x, y: p.y, dx: p.x - nx, dy: p.y - ny });
                    }}
                    onPointerMove={(e: PointerEvent) => { if (drag?.id === r.id) setDrag({ ...drag, ...toPoint(e.clientX, e.clientY) }); }}
                    onPointerUp={() => {
                      if (drag?.id === r.id) {
                        const col = Math.floor((drag.x - 16) / (AFF.col + AFF.gap));
                        if (col >= 0 && col < groups.length && groups[col] !== g) moveTo(r.id, groups[col]);
                      }
                      setDrag(null);
                    }}
                    {...(dragging ? {} : tipHandlers(tip, () => `${text} (${g})`))}>
                    <rect x={nx + 3} y={ny + 3} width={AFF.col - 16} height={AFF.noteH} rx={3} fill="#000" opacity={0.08} />
                    <rect x={nx} y={ny} width={AFF.col - 16} height={AFF.noteH} rx={3} fill={STICKY[s(r.color)] ?? STICKY.Yellow} stroke={dragging ? theme.color : "rgba(21,34,59,0.12)"} strokeWidth={dragging ? 2 : 1} />
                    <Lines x={nx + (AFF.col - 16) / 2} y={ny + AFF.noteH / 2} lines={wrap(text, 25, 3)} size={13} />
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
    const groups = affinityGroups(st);
    const notes = rowsOf(st, "notes");
    const counts = groups.filter((g) => g !== "Unsorted").map((g) => ({ g, c: notes.filter((r) => s(r.group) === g).length })).sort((a, b) => b.c - a.c);
    const unsorted = notes.filter((r) => !s(r.group) || s(r.group) === "Unsorted").length;
    return [
      { label: "Notes", value: String(notes.length) },
      { label: "Themes", value: String(counts.length) },
      { label: "Largest theme", value: counts[0] ? `${counts[0].g} (${counts[0].c})` : "—" },
      { label: "Unsorted", value: String(unsorted), tone: unsorted ? "warn" : "good" },
    ];
  },
};

export const DEFINE_VISUALS = [sipoc, ctqTree, stakeholderMatrix, gantt, affinity];

// Re-exported for the copilot, which drafts CTQ rows and SIPOC columns.
export { sipocFromForm, sipocToForm, FAINT };

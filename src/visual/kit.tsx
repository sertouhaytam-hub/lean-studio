/** Small helpers shared by the visual tools. */
import type { ReactNode } from "react";
import { seededRandom } from "../stats/doe";
import { FONT } from "../components/charts/scale";
import type { Row, VCell, VisualState } from "./types";

export { FONT };

export const INK = "#111A2E";
export const MUTED = "#5D6878";
export const FAINT = "#9AA8B8";
export const LINE = "#DADFE6";
export const PAPER = "#FFFFFF";

let counter = 0;
export function rid(): string {
  counter = (counter + 1) % 1_000_000;
  return `r${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Adds ids to plain sample rows. */
export function withIds(list: Record<string, VCell>[]): Row[] {
  return list.map((r) => ({ ...r, id: rid() }));
}

export function state(tables: Record<string, Record<string, VCell>[]>, params: Record<string, VCell> = {}): VisualState {
  return { tables: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, withIds(v)])), params };
}

export function n(v: VCell | undefined, fallback = NaN): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : fallback;
  }
  return fallback;
}

export function s(v: VCell | undefined): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

export function param(st: VisualState, key: string, fallback = NaN): number {
  return n(st.params[key], fallback);
}

export function rowsOf(st: VisualState, key: string): Row[] {
  return st.tables[key] ?? [];
}

export function setRows(st: VisualState, key: string, rows: Row[]): VisualState {
  return { ...st, tables: { ...st.tables, [key]: rows } };
}

export function setParam(st: VisualState, key: string, value: VCell): VisualState {
  return { ...st, params: { ...st.params, [key]: value } };
}

export function updateRow(st: VisualState, key: string, id: string, patch: Record<string, VCell>): VisualState {
  return setRows(st, key, rowsOf(st, key).map((r) => (r.id === id ? { ...r, ...patch } : r)));
}

/** Greedy word wrap for SVG text, which has no automatic line breaking. */
export function wrap(text: string, maxChars: number, maxLines = 4): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(1, maxChars - 1))}…`;
    return kept;
  }
  return lines.map((l) => (l.length > maxChars + 6 ? `${l.slice(0, maxChars + 5)}…` : l));
}

export function Lines({ x, y, lines, size = 13, lh = 1.25, anchor = "middle", fill = INK, weight = 400, family = FONT }: {
  x: number; y: number; lines: string[]; size?: number; lh?: number; anchor?: "start" | "middle" | "end"; fill?: string; weight?: number; family?: string;
}) {
  const first = y - ((lines.length - 1) * size * lh) / 2;
  return (
    <text x={x} y={first} textAnchor={anchor} dominantBaseline="middle" fontFamily={family} fontSize={size} fill={fill} fontWeight={weight}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} y={first + i * size * lh}>{l}</tspan>
      ))}
    </text>
  );
}

export function Label({ x, y, children, size = 12, fill = MUTED, anchor = "start", weight = 400 }: {
  x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: "start" | "middle" | "end"; weight?: number;
}) {
  return <text x={x} y={y} fontFamily={FONT} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={weight}>{children}</text>;
}

/** Arrowhead marker; give each tool its own id so exported SVGs stay valid. */
export function ArrowDef({ id, color = INK, size = 8 }: { id: string; color?: string; size?: number }) {
  return (
    <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth={size} markerHeight={size} orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill={color} />
    </marker>
  );
}

export function rng(seed: number) {
  const next = seededRandom(seed);
  return {
    next,
    normal(mean = 0, sd = 1): number {
      const u = Math.max(1e-12, next());
      const v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    pick<T>(list: T[]): T {
      return list[Math.floor(next() * list.length)];
    },
  };
}

export function round(x: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

const DAY = 86_400_000;

export function parseDate(v: VCell | undefined): number | null {
  const t = s(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const ms = Date.parse(`${t}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

export function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const ms = parseDate(iso) ?? Date.now();
  return isoDay(ms + days * DAY);
}

export function daysBetween(a: number, b: number): number {
  return Math.round((b - a) / DAY);
}

export function todayIso(): string {
  return isoDay(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)).toUpperCase();
}

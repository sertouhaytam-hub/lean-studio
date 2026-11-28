/**
 * Layered layout for process flowcharts and swimlanes.
 *
 * Steps are ranked by their longest path from the start, ignoring rework
 * loops (edges back to an earlier step), so the main flow reads in one
 * direction and loops are drawn as returns.
 */
import type { Row } from "./types";

export interface FlowNode {
  id: string;
  label: string;
  type: string;
  lane: string;
  next: string[];
  no: string | null;
  index: number;
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: "Yes" | "No";
  back: boolean;
}

export interface FlowLayout {
  nodes: FlowNode[];
  edges: FlowEdge[];
  rank: Map<string, number>;
  slot: Map<string, number>;
  rankCount: number;
  problems: string[];
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const split = (v: unknown) => text(v).split(/[,;]+/).map((x) => x.trim()).filter(Boolean);

export function parseFlow(rows: Row[]): { nodes: FlowNode[]; problems: string[] } {
  const problems: string[] = [];
  const seen = new Set<string>();
  const nodes: FlowNode[] = [];
  rows.forEach((r, i) => {
    // `step` is the id people type; `id` is the row's internal key.
    let id = text(r.step);
    if (!id) id = String(i + 1);
    if (seen.has(id)) {
      problems.push(`Two steps use the id "${id}". Give each step its own id.`);
      return;
    }
    seen.add(id);
    nodes.push({ id, label: text(r.label) || `Step ${id}`, type: text(r.type) || "Process", lane: text(r.lane), next: split(r.next), no: text(r.no) || null, index: i });
  });
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) {
    for (const t of [...n.next, ...(n.no ? [n.no] : [])]) {
      if (!ids.has(t)) problems.push(`"${n.label}" points to step "${t}", which does not exist.`);
    }
  }
  return { nodes, problems };
}

export function layoutFlow(rows: Row[]): FlowLayout {
  const { nodes, problems } = parseFlow(rows);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const raw: { from: string; to: string; label?: "Yes" | "No" }[] = [];
  for (const n of nodes) {
    const decision = n.type === "Decision";
    n.next.forEach((t) => byId.has(t) && raw.push({ from: n.id, to: t, label: decision ? "Yes" : undefined }));
    if (n.no && byId.has(n.no)) raw.push({ from: n.id, to: n.no, label: "No" });
  }
  const outgoing = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const incoming = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  raw.forEach((e) => {
    outgoing.get(e.from)!.push(e.to);
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  });

  // Depth-first search from the starts marks edges into an ancestor as rework loops.
  const starts = nodes.filter((n) => n.type === "Start");
  const roots = starts.length ? starts : nodes.filter((n) => incoming.get(n.id) === 0);
  const state = new Map<string, 0 | 1 | 2>();
  const backKeys = new Set<string>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const t of outgoing.get(id) ?? []) {
      const st = state.get(t) ?? 0;
      if (st === 1) backKeys.add(`${id}>${t}`);
      else if (st === 0) visit(t);
    }
    state.set(id, 2);
  };
  (roots.length ? roots : nodes.slice(0, 1)).forEach((r) => (state.get(r.id) ?? 0) === 0 && visit(r.id));
  const unreachable = nodes.filter((n) => (state.get(n.id) ?? 0) === 0);
  if (nodes.length && unreachable.length) {
    problems.push(`${unreachable.map((n) => `"${n.label}"`).join(", ")} cannot be reached from the start.`);
    unreachable.forEach((n) => (state.get(n.id) ?? 0) === 0 && visit(n.id));
  }
  const edges: FlowEdge[] = raw.map((e) => ({ ...e, back: backKeys.has(`${e.from}>${e.to}`) || e.from === e.to }));

  // Longest-path ranks over forward edges (Kahn's order).
  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const indeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  edges.filter((e) => !e.back).forEach((e) => indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1));
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  while (queue.length) {
    const id = queue.shift()!;
    for (const e of edges) {
      if (e.back || e.from !== id) continue;
      rank.set(e.to, Math.max(rank.get(e.to)!, rank.get(id)! + 1));
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to) === 0) queue.push(e.to);
    }
  }
  const rankCount = nodes.length ? Math.max(...rank.values()) + 1 : 0;

  // Within a rank, order by the average position of each step's parents.
  const slot = new Map<string, number>();
  for (let r = 0; r < rankCount; r++) {
    const inRank = nodes.filter((n) => rank.get(n.id) === r);
    const key = (n: FlowNode) => {
      const parents = edges.filter((e) => !e.back && e.to === n.id).map((e) => slot.get(e.from)).filter((v): v is number => v !== undefined);
      return parents.length ? parents.reduce((a, b) => a + b, 0) / parents.length : n.index / 1000;
    };
    inRank.sort((a, b) => key(a) - key(b) || a.index - b.index).forEach((n, i) => slot.set(n.id, i - (inRank.length - 1) / 2));
  }
  return { nodes, edges, rank, slot, rankCount, problems };
}

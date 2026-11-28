/**
 * Turns a workflow event log (case, step, start, end) into step times, waits,
 * lead times and the bottleneck, for the Measure copilot.
 */
import { parseDelimited } from "../data/csv";
import { mean, median } from "../stats/descriptive";

export interface StepStat {
  step: string;
  count: number;
  /** Mean processing time, minutes. */
  processMin: number;
  /** Mean wait before the step starts, minutes. */
  waitMin: number;
  order: number;
}

export interface EventLogResult {
  cases: number;
  steps: StepStat[];
  leadHours: number[];
  casesPerDay: number;
  longestWait: StepStat | null;
  longestProcess: StepStat | null;
  skipped: number;
}

export class EventLogError extends Error {}

function parseTime(t: string): number | null {
  const v = t.trim().replace(" ", "T");
  if (!v) return null;
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}Z`);
  return Number.isFinite(ms) ? ms : null;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

export function analyzeEventLog(text: string): EventLogResult {
  const clean = text.replace(/^﻿/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [",", ";", "\t"].reduce((best, d) => (first.split(d).length > first.split(best).length ? d : best), ",");
  const table = parseDelimited(clean, delimiter);
  if (table.length < 2) throw new EventLogError("The event log has no rows.");
  const head = table[0].map(norm);
  const find = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const ci = find("case", "caseid", "order", "orderid", "id", "ticket");
  const si = find("step", "activity", "task", "event", "stage");
  const bi = find("start", "starttime", "started", "begin");
  const ei = find("end", "endtime", "finished", "complete", "completed", "finish");
  const missing = [ci < 0 && "case", si < 0 && "step", bi < 0 && "start", ei < 0 && "end"].filter(Boolean);
  if (missing.length) throw new EventLogError(`The event log needs columns named case, step, start and end. Missing: ${missing.join(", ")}.`);

  const byCase = new Map<string, { step: string; start: number; end: number }[]>();
  let skipped = 0;
  for (const row of table.slice(1)) {
    const start = parseTime(row[bi] ?? "");
    const end = parseTime(row[ei] ?? "");
    const id = (row[ci] ?? "").trim();
    const step = (row[si] ?? "").trim();
    if (!id || !step || start === null || end === null || end < start) {
      skipped++;
      continue;
    }
    if (!byCase.has(id)) byCase.set(id, []);
    byCase.get(id)!.push({ step, start, end });
  }
  if (byCase.size === 0) throw new EventLogError("No row had a case, a step and valid start and end times (end after start).");

  const process = new Map<string, number[]>();
  const wait = new Map<string, number[]>();
  const position = new Map<string, number[]>();
  const leadHours: number[] = [];
  let minStart = Infinity;
  let maxEnd = -Infinity;
  byCase.forEach((events) => {
    events.sort((a, b) => a.start - b.start);
    events.forEach((ev, i) => {
      const push = (m: Map<string, number[]>, v: number) => (m.get(ev.step) ?? m.set(ev.step, []).get(ev.step)!).push(v);
      push(process, (ev.end - ev.start) / 60000);
      push(wait, i === 0 ? 0 : Math.max(0, (ev.start - events[i - 1].end) / 60000));
      push(position, i);
    });
    const a = events[0].start;
    const b = Math.max(...events.map((e) => e.end));
    leadHours.push((b - a) / 3_600_000);
    minStart = Math.min(minStart, a);
    maxEnd = Math.max(maxEnd, b);
  });
  const steps: StepStat[] = [...process.keys()].map((step) => ({
    step, count: process.get(step)!.length, processMin: mean(process.get(step)!), waitMin: mean(wait.get(step)!), order: median(position.get(step)!),
  })).sort((a, b) => a.order - b.order);
  const spanDays = Math.max(1 / 24, (maxEnd - minStart) / 86_400_000);
  const by = (k: "waitMin" | "processMin") => steps.reduce<StepStat | null>((best, st) => (!best || st[k] > best[k] ? st : best), null);
  return { cases: byCase.size, steps, leadHours, casesPerDay: byCase.size / spanDays, longestWait: by("waitMin"), longestProcess: by("processMin"), skipped };
}

/** A realistic order-fulfilment log, so the copilot can be tried without data. */
export function sampleEventLog(): string {
  const steps: [string, number, number, number][] = [
    // step, mean wait (min), mean processing (min), spread
    ["Order entry", 0, 6, 2],
    ["Credit check", 35, 4, 2],
    ["Pick", 180, 14, 5],
    ["Pack", 25, 9, 3],
    ["Ship", 90, 5, 2],
  ];
  let seed = 41;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lines = ["case,step,start,end"];
  const base = Date.UTC(2026, 9, 5, 7, 0);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  for (let c = 0; c < 40; c++) {
    let t = base + c * 47 * 60000 + Math.floor(rand() * 20) * 60000;
    for (const [name, w, p, spread] of steps) {
      t += Math.max(0, w * (0.4 + rand() * 1.2)) * 60000;
      const dur = Math.max(1, p + (rand() - 0.5) * 2 * spread) * 60000;
      lines.push(`ORD-${1000 + c},${name},${iso(t)},${iso(t + dur)}`);
      t += dur;
    }
  }
  return lines.join("\n");
}

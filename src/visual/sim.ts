/**
 * Discrete-event simulation of a serial line: random arrivals, stations with
 * one or more servers, and variable cycle times. Advances in simulated minutes
 * so the visual can animate it frame by frame.
 */
import { seededRandom } from "../stats/doe";

export interface SimStation {
  name: string;
  /** Mean cycle time, minutes. */
  ct: number;
  /** Coefficient of variation of the cycle time (0 = every unit takes exactly ct). */
  cv: number;
  servers: number;
}

export interface SimConfig {
  arrivalPerHour: number;
  stations: SimStation[];
  seed: number;
}

export interface SimSnapshot {
  t: number;
  queue: number[];
  busy: number[];
  servers: number[];
  wip: number;
  done: number;
  throughputPerHour: number;
  avgLeadMin: number | null;
  utilization: number[];
}

interface Job {
  start: number;
}

/** Expected utilisation of each station: arrival rate × cycle time ÷ servers. */
export function offeredLoad(cfg: SimConfig): number[] {
  const lambda = cfg.arrivalPerHour / 60;
  return cfg.stations.map((s) => (s.servers > 0 ? (lambda * s.ct) / s.servers : Infinity));
}

export class LineSim {
  t = 0;
  private rand: () => number;
  private nextArrival: number;
  private queues: Job[][];
  private active: { job: Job; end: number }[][];
  private busyArea: number[];
  done = 0;
  private leadSum = 0;

  constructor(private cfg: SimConfig) {
    this.rand = seededRandom(cfg.seed || 1);
    this.queues = cfg.stations.map(() => []);
    this.active = cfg.stations.map(() => []);
    this.busyArea = cfg.stations.map(() => 0);
    this.nextArrival = this.interArrival();
  }

  private interArrival(): number {
    const rate = this.cfg.arrivalPerHour / 60;
    if (!(rate > 0)) return Infinity;
    return this.t - Math.log(Math.max(1e-12, this.rand())) / rate;
  }

  private normal(): number {
    const u = Math.max(1e-12, this.rand());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rand());
  }

  /** Gamma-distributed service time with the given mean and coefficient of variation (Marsaglia-Tsang). */
  private serviceTime(st: SimStation): number {
    const meanCt = Math.max(0.01, st.ct);
    if (!(st.cv > 0)) return meanCt;
    const k = 1 / (st.cv * st.cv);
    const theta = meanCt / k;
    const gamma = (shape: number): number => {
      if (shape < 1) return gamma(shape + 1) * Math.pow(Math.max(1e-12, this.rand()), 1 / shape);
      const d = shape - 1 / 3;
      const c = 1 / Math.sqrt(9 * d);
      for (;;) {
        let x: number;
        let v: number;
        do {
          x = this.normal();
          v = 1 + c * x;
        } while (v <= 0);
        v = v * v * v;
        const u = this.rand();
        if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
      }
    };
    return gamma(k) * theta;
  }

  private startWork() {
    this.cfg.stations.forEach((st, i) => {
      while (this.active[i].length < Math.max(0, Math.floor(st.servers)) && this.queues[i].length > 0) {
        const job = this.queues[i].shift()!;
        this.active[i].push({ job, end: this.t + this.serviceTime(st) });
      }
    });
  }

  /** Runs events up to simulated time `until` (minutes). */
  advance(until: number) {
    for (let guard = 0; guard < 200_000; guard++) {
      let when = this.nextArrival;
      let station = -1;
      let slot = -1;
      this.active.forEach((list, i) => list.forEach((a, j) => {
        if (a.end < when) {
          when = a.end;
          station = i;
          slot = j;
        }
      }));
      if (when > until) break;
      this.busyArea.forEach((_, i) => (this.busyArea[i] += this.active[i].length * (when - this.t)));
      this.t = when;
      if (station < 0) {
        if (this.cfg.stations.length) this.queues[0].push({ start: this.t });
        this.nextArrival = this.interArrival();
      } else {
        const { job } = this.active[station].splice(slot, 1)[0];
        if (station + 1 < this.cfg.stations.length) this.queues[station + 1].push(job);
        else {
          this.done++;
          this.leadSum += this.t - job.start;
        }
      }
      this.startWork();
    }
    if (until > this.t) {
      this.busyArea.forEach((_, i) => (this.busyArea[i] += this.active[i].length * (until - this.t)));
      this.t = until;
    }
  }

  snapshot(): SimSnapshot {
    const queue = this.queues.map((q) => q.length);
    const busy = this.active.map((a) => a.length);
    const servers = this.cfg.stations.map((s) => Math.max(0, Math.floor(s.servers)));
    return {
      t: this.t,
      queue,
      busy,
      servers,
      wip: queue.reduce((a, b) => a + b, 0) + busy.reduce((a, b) => a + b, 0),
      done: this.done,
      throughputPerHour: this.t > 0 ? (this.done / this.t) * 60 : 0,
      avgLeadMin: this.done > 0 ? this.leadSum / this.done : null,
      utilization: this.busyArea.map((area, i) => (this.t > 0 && servers[i] > 0 ? area / (this.t * servers[i]) : 0)),
    };
  }
}

/** Value stream map arithmetic: takt time, inventory days, lead time and process cycle efficiency. */

export interface VsmStep {
  name: string;
  /** Cycle time, seconds per unit. */
  ct: number;
  /** Inventory waiting in front of the step, units. */
  inventory: number;
  operators: number;
}

export interface VsmMetrics {
  takt: number | null;
  invDays: number[];
  fgDays: number;
  leadDays: number;
  vaSec: number;
  /** Value-added share of lead time, on working time (lead time × available seconds per day). */
  pce: number | null;
  bottleneck: number;
  overTakt: number[];
  totalInventory: number;
}

export function vsmMetrics(steps: VsmStep[], demandPerDay: number, availableSecPerDay: number, finishedGoods = 0): VsmMetrics {
  const demandOk = demandPerDay > 0;
  const takt = demandOk && availableSecPerDay > 0 ? availableSecPerDay / demandPerDay : null;
  const invDays = steps.map((st) => (demandOk ? Math.max(0, st.inventory) / demandPerDay : 0));
  const fgDays = demandOk ? Math.max(0, finishedGoods) / demandPerDay : 0;
  const leadDays = invDays.reduce((a, b) => a + b, 0) + fgDays;
  const vaSec = steps.reduce((a, st) => a + Math.max(0, st.ct), 0);
  const leadSec = leadDays * availableSecPerDay + vaSec;
  let bottleneck = -1;
  steps.forEach((st, i) => {
    if (bottleneck < 0 || st.ct > steps[bottleneck].ct) bottleneck = i;
  });
  return {
    takt,
    invDays,
    fgDays,
    leadDays,
    vaSec,
    pce: leadSec > 0 ? vaSec / leadSec : null,
    bottleneck,
    overTakt: takt === null ? [] : steps.map((st, i) => (st.ct > takt ? i : -1)).filter((i) => i >= 0),
    totalInventory: steps.reduce((a, st) => a + Math.max(0, st.inventory), 0) + Math.max(0, finishedGoods),
  };
}

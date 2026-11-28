/**
 * Thrown when an analysis cannot run on the data it was given.
 * The message is shown to the user as-is, so it should say what is wrong
 * and how to fix it, in plain language.
 */
export class StatsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StatsError";
  }
}

export function requireCount(values: ArrayLike<unknown>, min: number, what: string): void {
  if (values.length < min) {
    throw new StatsError(`${what} needs at least ${min} values; it has ${values.length}.`);
  }
}

export function requireFinite(value: number, what: string): void {
  if (!Number.isFinite(value)) {
    throw new StatsError(`${what} must be a number.`);
  }
}

export function requireSpread(values: number[], what: string): void {
  const first = values[0];
  if (values.every((v) => v === first)) {
    throw new StatsError(`Every value in ${what} is the same (${first}), so there is no variation to analyze.`);
  }
}

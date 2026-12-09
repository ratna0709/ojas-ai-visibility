/** Small, dependency-free statistics used to put an honest range on every rate we report. */

export interface Rate {
  value: number; // 0..1
  low: number; // 95% interval
  high: number;
  n: number; // denominator
}

/** Wilson score interval: stays sensible for small samples and for rates near 0 or 1. */
export function wilson(successes: number, n: number, z = 1.96): Rate {
  if (n === 0) return { value: 0, low: 0, high: 0, n: 0 };
  const p = successes / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { value: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half), n };
}

/** Mean with a 95% interval (normal approximation; fine for n >= ~10, flagged below that). */
export function meanCI(xs: number[]) {
  const n = xs.length;
  if (!n) return { value: 0, low: 0, high: 0, n: 0 };
  const m = xs.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { value: m, low: m, high: m, n };
  const sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1));
  const half = (1.96 * sd) / Math.sqrt(n);
  return { value: m, low: m - half, high: m + half, n };
}

/** Two rates are only called different when their intervals do not overlap. */
export const clearlyDifferent = (a: Rate, b: Rate) => a.low > b.high || b.low > a.high;

/** "Reliable" = enough answers that the interval is narrower than ±10 points. */
export const reliable = (r: Rate) => r.n >= 10 && r.high - r.low <= 0.2;

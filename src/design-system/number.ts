/** Number helpers shared by the numeric primitives. */

export function decimalsOf(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0;
  const s = String(step);
  if (s.includes('e-')) return Number(s.split('e-')[1]);
  return s.includes('.') ? s.split('.')[1]!.length : 0;
}

/** Snap to the step grid (from min when there is one) and clamp. */
export function snap(value: number, step: number, min?: number, max?: number): number {
  const base = min ?? 0;
  let v = step > 0 ? base + Math.round((value - base) / step) * step : value;
  if (min !== undefined) v = Math.max(min, v);
  if (max !== undefined) v = Math.min(max, v);
  return Number(v.toFixed(Math.min(12, decimalsOf(step) + 2)));
}

/** Locale-aware, tabular-friendly display with as many decimals as the step needs. */
export function formatNumber(value: number, step: number, grouping = true): string {
  if (!Number.isFinite(value)) return '–';
  const d = decimalsOf(step);
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d, useGrouping: grouping && Math.abs(value) >= 10_000 }).format(value);
}

/** Accepts "1,5" and "1.5", spaces and a leading plus; anything else is NaN. */
export function parseNumber(text: string): number {
  const t = text.trim().replace(/\s+/g, '').replace(/^\+/, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return Number.NaN;
  return Number(t);
}

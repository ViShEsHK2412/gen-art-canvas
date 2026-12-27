import { formatHex, formatHex8, interpolate, parse } from './culori';

/** One stop of a gradient: where it sits (0 to 1) and its colour as hex. */
export interface Stop {
  offset: number;
  color: string;
}

/**
 * The colour at `t` (0 to 1) between the stops on either side, mixed in sRGB (OKLab arrives in
 * Phase 6). Before the first stop or after the last it is that stop's colour. Hex out, with alpha
 * only when it is below 1.
 */
export function colorAt(stops: readonly Stop[], t: number): string {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (sorted.length === 0) return '#000000';
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  if (t <= first.offset) return first.color;
  if (t >= last.offset) return last.color;
  const i = sorted.findIndex(s => s.offset >= t);
  const a = sorted[i - 1]!;
  const b = sorted[i]!;
  const u = b.offset === a.offset ? 0 : (t - a.offset) / (b.offset - a.offset);
  const c = interpolate([parse(a.color)!, parse(b.color)!], 'rgb')(u);
  return c.alpha !== undefined && c.alpha < 0.999 ? formatHex8(c) : formatHex(c);
}

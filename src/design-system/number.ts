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
  // -0, or a tiny negative that rounds to 0, reads as "0", never "-0".
  const v = Math.abs(value) < 0.5 * 10 ** -d ? 0 : value;
  return new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: d, useGrouping: grouping && Math.abs(v) >= 10_000 }).format(v);
}

export interface ExpressionContext {
  /** What 100% is: the artboard's width or height for X, Y, W and H, else the soft-range maximum. Without it `%` is not accepted. */
  percentOf?: number;
}

/**
 * Typed maths (DESIGN §6.5): numbers with `+ - * / ( )`, unary minus and a trailing `%`. A small
 * recursive-descent parser, never `eval`. Returns NaN for anything it cannot read, a division by
 * zero, or a `%` without a context; the caller then commits nothing.
 */
export function evalExpression(text: string, ctx: ExpressionContext = {}): number {
  const src = text.replace(/\s+/g, '');
  let i = 0;
  const fail = () => {
    throw new SyntaxError(src);
  };
  const number = (): number => {
    const m = /^(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?/i.exec(src.slice(i));
    if (!m) return fail();
    i += m[0].length;
    return Number(m[0].replace(',', '.'));
  };
  const primary = (): number => {
    if (src[i] === '(') {
      i++;
      const v = expr();
      if (src[i] !== ')') fail();
      i++;
      return v;
    }
    return number();
  };
  const postfix = (): number => {
    const v = primary();
    if (src[i] !== '%') return v;
    i++;
    if (ctx.percentOf === undefined) fail();
    return (v / 100) * ctx.percentOf!;
  };
  const unary = (): number => {
    if (src[i] === '-' || src[i] === '+' || src[i] === '−') {
      const neg = src[i++] !== '+';
      const v = unary();
      return neg ? -v : v;
    }
    return postfix();
  };
  const term = (): number => {
    let v = unary();
    while (src[i] === '*' || src[i] === '/' || src[i] === '×' || src[i] === '÷') {
      const op = src[i++];
      const r = unary();
      if (op === '*' || op === '×') v *= r;
      else {
        if (r === 0) fail();
        v /= r;
      }
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (src[i] === '+' || src[i] === '-' || src[i] === '−') {
      const op = src[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  try {
    if (src === '') return Number.NaN;
    const v = expr();
    return i === src.length && Number.isFinite(v) ? v : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

/** Typing in progress ("-", "12+", "2*(3"): not an error yet, though not a value either. */
export function isPartialExpression(text: string): boolean {
  const t = text.replace(/\s+/g, '');
  if (t === '' || /^[-+−]?[.,]?$/.test(t)) return true;
  const open = (t.match(/\(/g)?.length ?? 0) - (t.match(/\)/g)?.length ?? 0);
  return open > 0 || /[-+−*/×÷(]$/.test(t);
}

// Ported from GraphiteEditor/Graphite@0d716bed8ed67c29d9b301db051421f216f5a6b9
// frontend/src/components/widgets/inputs/RulerInput.svelte (2.12): where the marks and labels go along a
// ruler, each mark on whole device pixels. MIT License, Copyright (c) Graphite contributors: the full
// text is in ./LICENSES/graphite.txt.
//
// What changed in the port: our canvas never tilts, so the cross-axis projection and the stretch are
// gone (Graphite's measured direction is always the axis here); marks and labels come back as numbers
// for a 2D canvas instead of SVG path strings; the thickness is ours (20 px, marks 16/6/3). Graphite's
// editor chooses the label spacing in Rust; ours is `rulerSpacing` below, the plan's rule.

export const RULER_THICKNESS = 20;
export const MAJOR_MARK_THICKNESS = 16;
export const MINOR_MARK_THICKNESS = 6;
export const MICRO_MARK_THICKNESS = 3;
export const MINOR_DIVISIONS = 5;
export const MICRO_DIVISIONS = 2;
/** Labels sit at least this far apart on screen. */
export const MIN_LABEL_SPACING = 80;

/**
 * The label interval: the smallest {1, 2, 5} × 10ⁿ art px whose screen spacing at `zoom` is at least
 * 80 px. Returns the interval (art px) and the spacing between labels (screen px).
 */
export function rulerSpacing(zoom: number): { interval: number; spacing: number } {
  const want = MIN_LABEL_SPACING / zoom;
  let p = 10 ** Math.floor(Math.log10(want));
  for (;;) {
    for (const m of [1, 2, 5]) {
      const interval = m * p;
      // A hair of tolerance: 80 / zoom computed in floating point can land just above a round number.
      if (interval >= want * (1 - 1e-9)) return { interval, spacing: interval * zoom };
    }
    p *= 10;
  }
}

/** Modulo that works for negative numbers, unlike the JS `%` operator (Graphite floors the remainder). */
export function mod(n: number, m: number): number {
  const remainder = n % m;
  return Math.floor(remainder >= 0 ? remainder : remainder + m);
}

/** Where a mark is centred so it covers the whole device pixels just before the boundary nearest `position`. */
export function markCenter(position: number, pixelRatio: number): number {
  const physicalThickness = Math.max(1, Math.round(pixelRatio));
  return (Math.round(position * pixelRatio) - physicalThickness / 2) / pixelRatio;
}

export interface RulerMark {
  /** Along the ruler, CSS px: the mark's centre line. */
  at: number;
  /** How far it reaches across the ruler, CSS px. */
  length: number;
}

/** The marks along a ruler `length` px long whose art 0 sits at `origin` px. */
export function rulerMarks(origin: number, spacing: number, length: number, pixelRatio: number): RulerMark[] {
  const divisions = spacing / MINOR_DIVISIONS / MICRO_DIVISIONS;
  const majorMarksFrequency = MINOR_DIVISIONS * MICRO_DIVISIONS;
  const shiftedOffsetStart = mod(origin, spacing) - spacing;
  const out: RulerMark[] = [];
  let i = 0;
  for (let location = shiftedOffsetStart; location < length + RULER_THICKNESS; location += divisions) {
    let len;
    if (i % majorMarksFrequency === 0) len = MAJOR_MARK_THICKNESS;
    else if (i % MICRO_DIVISIONS === 0) len = MINOR_MARK_THICKNESS;
    else len = MICRO_MARK_THICKNESS;
    i += 1;
    out.push({ at: markCenter(location, pixelRatio), length: len });
  }
  return out;
}

export interface RulerLabel {
  /** The edge of its mark, CSS px along the ruler; the text starts 1 px after it. */
  at: number;
  text: string;
}

/** The numbers along the ruler: one per major mark, in art px from the artboard's top-left. */
export function rulerLabels(origin: number, spacing: number, interval: number, length: number, pixelRatio: number): RulerLabel[] {
  const shiftedOffsetStart = mod(origin, spacing) - spacing;
  const increments = Math.round((shiftedOffsetStart - origin) / spacing);
  let labelNumber = increments * interval;
  const out: RulerLabel[] = [];
  for (let location = shiftedOffsetStart; location < length; location += spacing) {
    const markEdge = Math.round(location * pixelRatio) / pixelRatio;
    const num = Math.abs(labelNumber) < 1e-9 ? 0 : labelNumber;
    const text = interval >= 1 ? `${Math.round(num)}` : num.toFixed(Math.abs(Math.log10(interval))).replace(/\.0+$/, '');
    out.push({ at: markEdge, text });
    labelNumber += interval;
  }
  return out;
}

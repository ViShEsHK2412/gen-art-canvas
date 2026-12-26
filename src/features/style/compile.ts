// The style compile step (1.13, 17 §3): a style stack becomes items every renderer draws the same.
// A solid fill and a plain stroke pass through. Strokes that Canvas 2D, Pixi and SVG would draw
// differently (dashes, a variable width, a gradient along the stroke, inside or outside alignment)
// become plain filled outlines here, so the preview equals the export by construction.
import { STYLE_META } from '@/features/document/meta-registry';
import { resolveParam, type ResolveContext } from '@/features/document/resolve';
import type { BlendMode, GradientStop, Paint, Param, PathData, StrokeItem, StyleStack } from '@/features/document/types';
import { flatten } from '@/features/geometry/flatten';
import { kernel, type Cap, type FillRule, type Join } from '@/features/geometry/kernel';
import { pack, type PackedGeometry } from '@/features/geometry/pack';
import { createPath } from '@/features/geometry/path';

export type ResolvedPaint =
  | { kind: 'solid'; color: string }
  | { kind: 'linear' | 'radial' | 'conic'; stops: GradientStop[]; from: [number, number]; to: [number, number]; spread: 'pad' | 'repeat' | 'reflect'; space: 'srgb' | 'oklab'; aspect: number };

export interface CompiledItem {
  /** Which style item it came from. */
  itemId: string;
  kind: 'fill' | 'stroke';
  paths: PackedGeometry;
  paint: ResolvedPaint;
  opacity: number;
  blend: BlendMode;
  fillRule: FillRule;
  /** A plain stroke only: how renderers stroke it (everything else is already an outline). */
  stroke?: { width: number; cap: Cap; join: Join; miterLimit: number };
  /** Carried for Phase 6, which draws them. */
  clip: 'none' | 'inside' | 'outside';
  feather: number;
  offset: [number, number];
}

/** Slices of a stroke whose paint runs along it. */
export const ALONG_SLICES = 64;

const read = (path: string, p: Param, ctx: ResolveContext) => resolveParam(p, STYLE_META[path]!, ctx);

function paintOf(p: Paint, ctx: ResolveContext): ResolvedPaint {
  if (p.kind === 'solid') return { kind: 'solid', color: String(read('paint/color', p.color, ctx)) };
  return { kind: p.kind, stops: p.stops, from: p.from, to: p.to, spread: p.spread, space: p.space, aspect: p.aspect ?? 1 };
}

// ---- Colour along a gradient ----------------------------------------------------------------------

const hex = (c: string): [number, number, number, number] => {
  let h = c.replace('#', '');
  if (h.length <= 4) h = [...h].map(x => x + x).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4), h.length >= 8 ? n(6) : 1];
};
const toHex = (rgb: readonly number[]) => `#${rgb.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
function toOklab([r, g, b]: readonly number[]): [number, number, number] {
  const [R, G, B] = [lin(r!), lin(g!), lin(b!)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, a, b]: readonly number[]): [number, number, number] {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3, m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3, s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3;
  return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

/** The gradient's colour at `t` (0 to 1), in its space, as #rrggbbaa. */
export function colorAt(stops: readonly GradientStop[], t: number, space: 'srgb' | 'oklab'): string {
  if (!stops.length) return '#00000000';
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (t <= sorted[0]!.offset) return toHex(hex(sorted[0]!.color));
  if (t >= sorted.at(-1)!.offset) return toHex(hex(sorted.at(-1)!.color));
  const k = sorted.findIndex(s => s.offset >= t);
  const a = sorted[k - 1]!, b = sorted[k]!;
  const u = b.offset > a.offset ? (t - a.offset) / (b.offset - a.offset) : 0;
  const A = hex(a.color), B = hex(b.color);
  const alpha = A[3] + (B[3] - A[3]) * u;
  if (space === 'oklab') {
    const p = toOklab(A), q = toOklab(B);
    return toHex([...fromOklab(p.map((v, i) => v + (q[i]! - v) * u)), alpha]);
  }
  return toHex([...A.slice(0, 3).map((v, i) => v + (B[i]! - v) * u), alpha]);
}

// ---- Cutting a path along its length ----------------------------------------------------------------

/** Each path cut into `n` pieces of equal length (as corner polylines), in order along it. */
export function sliceAlong(paths: readonly PathData[], n: number, tolerance: number): PathData[][] {
  const slices: PathData[][] = Array.from({ length: n }, () => []);
  flatten(paths, tolerance).forEach((line, pi) => {
    const xy = [...line.xy];
    if (line.closed && xy.length >= 4) xy.push(xy[0]!, xy[1]!);
    const cum = [0];
    for (let i = 2; i < xy.length; i += 2) cum.push(cum.at(-1)! + Math.hypot(xy[i]! - xy[i - 2]!, xy[i + 1]! - xy[i - 1]!));
    const total = cum.at(-1)!;
    if (!(total > 0)) return;
    const at = (d: number): [number, number] => {
      let i = cum.findIndex(c => c >= d);
      if (i <= 0) i = 1;
      const u = (d - cum[i - 1]!) / (cum[i]! - cum[i - 1]! || 1);
      return [xy[2 * i - 2]! + (xy[2 * i]! - xy[2 * i - 2]!) * u, xy[2 * i - 1]! + (xy[2 * i + 1]! - xy[2 * i - 1]!) * u];
    };
    for (let k = 0; k < n; k++) {
      const d0 = (total * k) / n, d1 = (total * (k + 1)) / n;
      const pts: [number, number][] = [at(d0)];
      for (let i = 1; i < cum.length; i++) if (cum[i]! > d0 && cum[i]! < d1) pts.push([xy[2 * i]!, xy[2 * i + 1]!]);
      pts.push(at(d1));
      slices[k]!.push(createPath(`${paths[pi]!.id}~${k}`, pts.map(([x, y]) => ({ x, y, in: null, out: null, mode: 'corner' as const }))));
    }
  });
  return slices;
}

/** A path's length, flattened at `tolerance`. */
function lengthOf(p: PathData, tolerance: number): number {
  const { xy, closed } = flatten([p], tolerance)[0]!;
  let d = 0;
  for (let i = 2; i < xy.length; i += 2) d += Math.hypot(xy[i]! - xy[i - 2]!, xy[i + 1]! - xy[i - 1]!);
  if (closed && xy.length >= 4) d += Math.hypot(xy[0]! - xy[xy.length - 2]!, xy[1]! - xy[xy.length - 1]!);
  return d;
}

// ---- Compile ----------------------------------------------------------------------------------------

/**
 * True when renderers stroke it identically, so it can stay a stroke. An oval radial (2.15) is drawn
 * through a stretched space, which would stretch a stroke's width too, so its strokes become outlines.
 */
const plain = (s: StrokeItem, paint: ResolvedPaint) =>
  !s.dash?.array.some(v => v > 0) && !s.profile?.length && s.align === 'center' && !(s.paintAlong && paint.kind !== 'solid') && !(paint.kind === 'radial' && Math.abs(paint.aspect - 1) > 1e-6);

/** The style stack over `geometry`, at the context's frame: items that are off are never pulled. */
export function compileStyle(geometry: readonly PathData[], style: StyleStack, ctx: ResolveContext): CompiledItem[] {
  const out: CompiledItem[] = [];
  const paths = geometry as PathData[];
  for (const item of style.items) {
    if (!item.on) continue;
    const paint = paintOf(item.paint, ctx);
    const base = {
      itemId: item.id,
      paint,
      opacity: read('opacity', item.opacity, ctx) as number,
      blend: item.blend,
      clip: item.clip,
      feather: read('feather', item.feather, ctx) as number,
      offset: [read('offset/x', item.offset.x, ctx) as number, read('offset/y', item.offset.y, ctx) as number] as [number, number],
    };
    if (item.type === 'fill') {
      out.push({ ...base, kind: 'fill', paths: pack([paths]), fillRule: style.fillRule });
      continue;
    }
    const width = read('width', item.width, ctx) as number;
    if (!(width > 0)) continue;
    const line = { cap: item.cap, join: item.join, miterLimit: item.miterLimit };
    if (plain(item, paint)) {
      out.push({ ...base, kind: 'stroke', paths: pack([paths]), fillRule: 'nonzero', stroke: { width, ...line } });
      continue;
    }
    const dash = item.dash?.array.some(v => v > 0) ? { array: item.dash.array, offset: read('dash/offset', item.dash.offset, ctx) as number } : undefined;
    const profile = item.profile?.length ? item.profile : undefined;
    // Inside and outside strokes are twice as wide, then cut to the shape's inside or outside.
    const align = (o: { paths: PathData[]; fillRule: FillRule }) =>
      item.align === 'center' ? o : kernel.boolean(item.align === 'inside' ? 'intersect' : 'subtract', o.paths, paths, style.fillRule);
    const w = item.align === 'center' ? width : width * 2;
    if (item.paintAlong && paint.kind !== 'solid') {
      const tol = Math.max(0.05, width / 50);
      // One path at a time, so a dash pattern runs on across its slices instead of restarting.
      const slices: { paths: PathData[]; fillRule: FillRule }[] = Array.from({ length: ALONG_SLICES }, () => ({ paths: [], fillRule: 'nonzero' }));
      for (const p of paths) {
        const length = lengthOf(p, tol);
        sliceAlong([p], ALONG_SLICES, tol).forEach((slice, k) => {
          if (!slice.length) return;
          // Slices meet with butt ends; only the path's own ends keep its cap.
          const cap = k === 0 || k === ALONG_SLICES - 1 ? item.cap : 'butt';
          const d = dash && { array: dash.array, offset: dash.offset + (length * k) / ALONG_SLICES };
          const o = align(kernel.outline(slice, { width: w, ...line, cap, ...(d ? { dash: d } : {}), ...(profile ? { profile } : {}) }));
          slices[k]!.paths.push(...o.paths);
          slices[k]!.fillRule = o.fillRule;
        });
      }
      slices.forEach((o, k) => {
        if (o.paths.length) out.push({ ...base, kind: 'fill', paths: pack([o.paths]), fillRule: o.fillRule, paint: { kind: 'solid', color: colorAt(paint.stops, (k + 0.5) / ALONG_SLICES, paint.space) } });
      });
      continue;
    }
    const o = align(kernel.outline(paths, { width: w, ...line, ...(dash ? { dash } : {}), ...(profile ? { profile } : {}) }));
    out.push({ ...base, kind: 'fill', paths: pack([o.paths]), fillRule: o.fillRule });
  }
  return out;
}

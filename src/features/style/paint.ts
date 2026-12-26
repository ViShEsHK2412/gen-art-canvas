// Paints (2.15): solid, linear and radial, worked out once for every renderer. A gradient is stored in
// the shape's own units: `from` → `to` is a linear's line, or a radial's centre and the end of its
// radius along the gradient's turn; `aspect` is a radial's height over its width (1, a circle). The
// Canvas 2D drawer (worker, export) and the Pixi live layer read the same frame and the same stops.
import type { GradientStop } from '@/features/document/types';
import { colorAt, type ResolvedPaint } from './compile';

type Gradient = Exclude<ResolvedPaint, { kind: 'solid' }>;

/** A gradient's centre (its `from`), radius (|to − from|), turn (radians) and aspect. */
export function gradientFrame(p: Gradient): { cx: number; cy: number; r: number; angle: number; aspect: number } {
  const [fx, fy] = p.from, [tx, ty] = p.to;
  return { cx: fx, cy: fy, r: Math.hypot(tx - fx, ty - fy), angle: Math.atan2(ty - fy, tx - fx), aspect: p.aspect > 0 ? p.aspect : 1 };
}

/** True for a radial that is an oval: renderers draw it through `ovalMatrix`. */
export const isOval = (p: ResolvedPaint): boolean => p.kind === 'radial' && Math.abs((p.aspect || 1) - 1) > 1e-6;

/** Unit space (a radial of radius 1 at the origin) to the shape's units: T(from)·R(turn)·S(r, r·aspect). */
export function ovalMatrix(p: Gradient): [number, number, number, number, number, number] {
  const f = gradientFrame(p);
  const c = Math.cos(f.angle), s = Math.sin(f.angle);
  const sx = f.r || 1e-9, sy = (f.r || 1e-9) * f.aspect;
  return [c * sx, s * sx, -s * sy, c * sy, f.cx, f.cy];
}

/**
 * The stops a renderer adds, offsets clamped to 0–1 and sorted. An OKLab blend is sampled into 17
 * sRGB stops (within a level of the true colour), since renderers mix in sRGB.
 */
export function renderStops(p: Gradient): GradientStop[] {
  if (p.space === 'oklab') return Array.from({ length: 17 }, (_, i) => ({ offset: i / 16, color: colorAt(p.stops, i / 16, 'oklab') }));
  return [...p.stops].sort((a, b) => a.offset - b.offset).map(s => ({ offset: Math.min(1, Math.max(0, s.offset)), color: s.color }));
}

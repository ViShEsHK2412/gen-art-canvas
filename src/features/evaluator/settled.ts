// Settled art (1.14): consecutive drawn vector objects form one run, drawn by Canvas 2D in one piece
// over only the visible rect, and sent back as a bitmap. A Sketch or Generator (drawn by its sketch
// host), a mask pair, or the edge of a group that does not blend normally ends a run.
import type { DocObject, DocumentV2, Id } from '@/features/document/types';
import { unpack } from '@/features/geometry/pack';
import { colorAt, type CompiledItem, type ResolvedPaint } from '@/features/style/compile';
import { OPERATION } from '@/lib/compose';
import type { Placement, Rect } from './protocol';

/** A run's pixels are capped: a bigger one is drawn at a lower scale. */
export const MAX_RUN_PIXELS = 16_000_000;

export interface RunPlan {
  /** The members' ids, bottom to top, joined. */
  key: string;
  ids: Id[];
}

/** The group a drawn object sits in whose compositing is not plain pass-through, or ''. */
function compositingGroup(doc: DocumentV2, id: Id, parents: Map<Id, Id>): string {
  for (let p = parents.get(id); p; p = parents.get(p)) {
    const g = doc.objects[p];
    if (g?.kind === 'group' && (g.blend !== 'normal' || g.isolate)) return p;
  }
  return '';
}

export function parentMap(doc: DocumentV2): Map<Id, Id> {
  const parents = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) parents.set(c, o.id);
  return parents;
}

/**
 * The runs among `drawn` (bottom to top), leaving out `live` objects. Only Shape objects join runs;
 * a mask and the object it masks are drawn on their own (Phase 1 has no vector masks yet).
 */
export function runsOf(doc: DocumentV2, drawn: readonly Id[], live: ReadonlySet<Id> = new Set()): RunPlan[] {
  const parents = parentMap(doc);
  const runs: RunPlan[] = [];
  let current: Id[] = [];
  let group = '';
  const end = () => {
    if (current.length) runs.push({ key: current.join('+'), ids: current });
    current = [];
  };
  drawn.forEach((id, i) => {
    const o = doc.objects[id]!;
    const above = doc.objects[drawn[i + 1] ?? ''];
    const masked = o.mask !== 'off' || (above?.mask ?? 'off') !== 'off';
    if (o.kind !== 'shape' || masked) return end();
    // A live object is drawn by the live layer; the run continues across the hole it leaves.
    if (live.has(id)) return;
    const g = compositingGroup(doc, id, parents);
    if (current.length && g !== group) end();
    group = g;
    current.push(id);
  });
  end();
  return runs;
}

/** How many device pixels one unit takes, lowered so the rect stays within the pixel cap. */
export function runScale(rect: Rect, scale: number, cap = MAX_RUN_PIXELS): number {
  const px = rect.w * rect.h * scale * scale;
  return px > cap ? scale * Math.sqrt(cap / px) : scale;
}

/** The object's matrix: scaled and turned about its anchor, then moved. */
export function placementMatrix(p: Placement): [number, number, number, number, number, number] {
  const r = (p.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const kx = p.scale * p.scaleX, ky = p.scale * p.scaleY;
  const [ax, ay] = p.anchor;
  const a = c * kx, b = s * kx, cc = -s * ky, d = c * ky;
  return [a, b, cc, d, ax + p.x - (a * ax + cc * ay), ay + p.y - (b * ax + d * ay)];
}

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function paintStyle(ctx: Ctx, paint: ResolvedPaint): string | CanvasGradient {
  if (paint.kind === 'solid') return paint.color;
  const [fx, fy] = paint.from, [tx, ty] = paint.to;
  const g = paint.kind === 'linear' ? ctx.createLinearGradient(fx, fy, tx, ty) : paint.kind === 'radial' ? ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.hypot(tx - fx, ty - fy)) : ctx.createConicGradient(Math.atan2(ty - fy, tx - fx), fx, fy);
  // OKLab blends are sampled into sRGB stops; 16 steps are within a level of the true colour.
  const steps = paint.space === 'oklab' ? 16 : 0;
  if (steps) for (let i = 0; i <= steps; i++) g.addColorStop(i / steps, colorAt(paint.stops, i / steps, 'oklab'));
  else for (const s of [...paint.stops].sort((a, b) => a.offset - b.offset)) g.addColorStop(Math.min(1, Math.max(0, s.offset)), s.color);
  return g;
}

export function pathOf(item: Pick<CompiledItem, 'paths'>): Path2D {
  const p = new Path2D();
  for (const u of unpack(item.paths)) {
    p.moveTo(u.start[0], u.start[1]);
    for (const s of u.segments) p.bezierCurveTo(...s);
    if (u.closed) p.closePath();
  }
  return p;
}

/** Draws one object's compiled items into `ctx`, whose transform already maps the world. */
export function drawObject(ctx: Ctx, items: readonly CompiledItem[], placement: Placement, blend: DocObject['blend']): void {
  ctx.save();
  ctx.transform(...placementMatrix(placement));
  for (const item of items) {
    ctx.globalAlpha = placement.opacity * item.opacity;
    ctx.globalCompositeOperation = OPERATION[item.blend === 'normal' ? blend : item.blend];
    const path = pathOf(item);
    const style = paintStyle(ctx, item.paint);
    if (item.stroke) {
      ctx.strokeStyle = style;
      ctx.lineWidth = item.stroke.width;
      ctx.lineCap = item.stroke.cap;
      ctx.lineJoin = item.stroke.join;
      ctx.miterLimit = item.stroke.miterLimit;
      ctx.stroke(path);
    } else {
      ctx.fillStyle = style;
      ctx.fill(path, item.fillRule);
    }
  }
  ctx.restore();
}

export interface RunMember {
  items: readonly CompiledItem[];
  placement: Placement;
  blend: DocObject['blend'];
}

/** Draws a run over `rect` at `scale` device pixels per unit, on a canvas of its own. */
export function drawRun(members: readonly RunMember[], rect: Rect, scale: number): OffscreenCanvas {
  const w = Math.max(1, Math.ceil(rect.w * scale)), h = Math.max(1, Math.ceil(rect.h * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, -rect.x * scale, -rect.y * scale);
  for (const m of members) drawObject(ctx, m.items, m.placement, m.blend);
  return canvas;
}

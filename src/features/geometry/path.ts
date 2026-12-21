// The path model every drawing tool uses (1.8). A point keeps its id for life: inserting and removing
// never renumbers, so selections, links and history can name points. Handles are stored relative to
// their point, and each point has a mode that says how its handles move together.
//
// Points live in chunks of at most 256, so one Immer edit copies one chunk, not the whole path.
import type { PathData, PathPoint } from '@/features/document/types';

export type { PathData, PathPoint };
export type PointMode = PathPoint['mode'];
export type Vec = [number, number];

export const MAX_CHUNK = 256;

/** A new point, before it has an id. */
export type NewPoint = Omit<PathPoint, 'id'>;

/** A cubic segment in absolute coordinates: start, first control, second control, end. */
export type Cubic = [x0: number, y0: number, c1x: number, c1y: number, c2x: number, c2y: number, x1: number, y1: number];

// ---- Building and reading ---------------------------------------------------------------------------

/** Every point in order. */
export function points(path: PathData): PathPoint[] {
  return path.chunks.length === 1 ? path.chunks[0]! : path.chunks.flat();
}

export const pointCount = (path: PathData) => path.chunks.reduce((n, c) => n + c.length, 0);

const chunked = (list: PathPoint[]): PathPoint[][] => {
  const out: PathPoint[][] = [];
  for (let i = 0; i < list.length; i += MAX_CHUNK) out.push(list.slice(i, i + MAX_CHUNK));
  return out;
};

/** A path from points, with ids 0, 1, 2… and auto handles worked out. */
export function createPath(id: string, list: readonly NewPoint[], closed = false): PathData {
  const pts = list.map((p, i) => ({ ...p, id: i }));
  return refreshAuto({ id, closed, nextId: pts.length, chunks: chunked(pts) });
}

/** Where a point is: its chunk and its place in the chunk, or null. */
export function locate(path: PathData, id: number): { chunk: number; index: number } | null {
  for (let c = 0; c < path.chunks.length; c++) {
    const index = path.chunks[c]!.findIndex(p => p.id === id);
    if (index >= 0) return { chunk: c, index };
  }
  return null;
}

export const pointById = (path: PathData, id: number) => {
  const at = locate(path, id);
  return at ? path.chunks[at.chunk]![at.index]! : undefined;
};

/** The points before and after a point (wrapping on a closed path), or null at an open end. */
function neighbours(path: PathData, id: number): { prev: PathPoint | null; next: PathPoint | null } {
  const all = points(path);
  const i = all.findIndex(p => p.id === id);
  const n = all.length;
  if (i < 0 || n < 2) return { prev: null, next: null };
  const prev = i > 0 ? all[i - 1]! : path.closed ? all[n - 1]! : null;
  const next = i < n - 1 ? all[i + 1]! : path.closed ? all[0]! : null;
  return { prev: prev === all[i] ? null : prev, next: next === all[i] ? null : next };
}

/** Replaces one point, copying only its chunk. */
function withPoint(path: PathData, id: number, change: (p: PathPoint) => PathPoint): PathData {
  const at = locate(path, id);
  if (!at) return path;
  const chunk = path.chunks[at.chunk]!.slice();
  chunk[at.index] = change(chunk[at.index]!);
  const chunks = path.chunks.slice();
  chunks[at.chunk] = chunk;
  return { ...path, chunks };
}

// ---- Editing ----------------------------------------------------------------------------------------

/**
 * Inserts a point after `afterId` (null: at the start). It takes the path's next id; no other id
 * changes. A chunk that grows past 256 splits in two.
 */
export function insertAfter(path: PathData, afterId: number | null, point: NewPoint): { path: PathData; id: number } {
  const id = path.nextId;
  const created: PathPoint = { ...point, id };
  const chunks = path.chunks.slice();
  if (afterId === null || chunks.length === 0) {
    if (chunks.length === 0) chunks.push([created]);
    else chunks[0] = [created, ...chunks[0]!];
  } else {
    const at = locate(path, afterId);
    if (!at) throw new Error(`No point ${afterId} in path ${path.id}.`);
    const chunk = chunks[at.chunk]!.slice();
    chunk.splice(at.index + 1, 0, created);
    chunks[at.chunk] = chunk;
  }
  const split = chunks.flatMap(c => (c.length > MAX_CHUNK ? [c.slice(0, c.length >> 1), c.slice(c.length >> 1)] : [c]));
  return { path: refreshAround({ ...path, nextId: id + 1, chunks: split }, id), id };
}

/** Removes a point. Ids are never renumbered and never reused. */
export function removePoint(path: PathData, id: number): PathData {
  const at = locate(path, id);
  if (!at) return path;
  const { prev, next } = neighbours(path, id);
  const chunk = path.chunks[at.chunk]!.filter(p => p.id !== id);
  const chunks = path.chunks.slice();
  if (chunk.length) chunks[at.chunk] = chunk;
  else chunks.splice(at.chunk, 1);
  let out: PathData = { ...path, chunks };
  for (const p of [prev, next]) if (p) out = refreshPoint(out, p.id);
  return out;
}

/** Moves a point; its handles move with it, and auto handles around it are worked out again. */
export function movePoint(path: PathData, id: number, x: number, y: number): PathData {
  return refreshAround(
    withPoint(path, id, p => ({ ...p, x, y })),
    id,
  );
}

const len = (v: Vec) => Math.hypot(v[0], v[1]);
const scale = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k];
const unit = (v: Vec): Vec | null => {
  const l = len(v);
  return l > 1e-12 ? [v[0] / l, v[1] / l] : null;
};

/**
 * Auto handles from the neighbours: the tangent is unit((lenPrev / lenNext) · vNext − vPrev), and
 * each handle is a third of the distance to its neighbour (the same formula 3.1's auto handles use).
 * At an open end the one handle points a third of the way to the neighbour.
 */
export function autoHandles(p: { x: number; y: number }, prev: { x: number; y: number } | null, next: { x: number; y: number } | null): { in: Vec | null; out: Vec | null } {
  const vPrev: Vec | null = prev ? [prev.x - p.x, prev.y - p.y] : null;
  const vNext: Vec | null = next ? [next.x - p.x, next.y - p.y] : null;
  if (vPrev && vNext) {
    const lp = len(vPrev), ln = len(vNext);
    if (lp < 1e-12 || ln < 1e-12) return { in: null, out: null };
    const t = unit([(lp / ln) * vNext[0] - vPrev[0], (lp / ln) * vNext[1] - vPrev[1]]);
    if (!t) return { in: null, out: null };
    return { in: scale(t, -lp / 3), out: scale(t, ln / 3) };
  }
  if (vNext) return { in: null, out: scale(vNext, 1 / 3) };
  if (vPrev) return { in: scale(vPrev, 1 / 3), out: null };
  return { in: null, out: null };
}

/** Works out one point's handles again if it is auto. */
function refreshPoint(path: PathData, id: number): PathData {
  const p = pointById(path, id);
  if (!p || p.mode !== 'auto') return path;
  const { prev, next } = neighbours(path, id);
  const h = autoHandles(p, prev, next);
  return withPoint(path, id, q => ({ ...q, in: h.in, out: h.out }));
}

/** A point and its two neighbours: the auto handles a move or insert can change. */
function refreshAround(path: PathData, id: number): PathData {
  const { prev, next } = neighbours(path, id);
  let out = refreshPoint(path, id);
  for (const p of [prev, next]) if (p) out = refreshPoint(out, p.id);
  return out;
}

/** Every auto point's handles worked out again. */
export function refreshAuto(path: PathData): PathData {
  let out = path;
  for (const p of points(path)) if (p.mode === 'auto') out = refreshPoint(out, p.id);
  return out;
}

/**
 * Sets a point's mode; the point itself never moves.
 * - corner: the handles stay as they are;
 * - smooth: the handles become collinear, each keeping its length;
 * - symmetric: the handles mirror each other at their average length;
 * - auto: the handles come from the neighbours.
 * A point with no handles gets auto handles first, so smooth and symmetric have a direction.
 */
export function setMode(path: PathData, id: number, mode: PointMode): PathData {
  const p = pointById(path, id);
  if (!p) return path;
  if (mode === 'auto') return refreshPoint(withPoint(path, id, q => ({ ...q, mode })), id);
  if (mode === 'corner') return withPoint(path, id, q => ({ ...q, mode }));
  const { prev, next } = neighbours(path, id);
  const auto = autoHandles(p, prev, next);
  const hin = p.in ?? auto.in;
  const hout = p.out ?? auto.out;
  // The direction the curve runs through the point: from the in handle to the out handle.
  const dir = unit([(hout?.[0] ?? 0) - (hin?.[0] ?? 0), (hout?.[1] ?? 0) - (hin?.[1] ?? 0)]);
  if (!dir) return withPoint(path, id, q => ({ ...q, mode }));
  let li = hin ? len(hin) : 0, lo = hout ? len(hout) : 0;
  if (mode === 'symmetric') li = lo = (li + lo) / (hin && hout ? 2 : 1);
  return withPoint(path, id, q => ({ ...q, mode, in: hin || mode === 'symmetric' ? scale(dir, -li) : null, out: hout || mode === 'symmetric' ? scale(dir, lo) : null }));
}

/**
 * Drags one handle to `to` (relative to its point). The other handle follows the point's mode:
 * smooth keeps it collinear at its own length, symmetric mirrors it, corner leaves it. Dragging a
 * handle of an auto point makes it smooth.
 */
export function moveHandle(path: PathData, id: number, which: 'in' | 'out', to: Vec): PathData {
  const p = pointById(path, id);
  if (!p) return path;
  const mode: PointMode = p.mode === 'auto' ? 'smooth' : p.mode;
  const other = which === 'in' ? 'out' : 'in';
  let otherVec = p[other];
  const d = unit(to);
  if (d && mode === 'symmetric') otherVec = scale(to, -1);
  else if (d && mode === 'smooth' && otherVec) otherVec = scale(d, -len(otherVec));
  return refreshAround(withPoint(path, id, q => ({ ...q, mode, [which]: to, [other]: otherVec })), id);
}

// ---- Converters -------------------------------------------------------------------------------------

const isLine = (a: PathPoint, b: PathPoint) => !a.out && !b.in;

/** Absolute cubic segments, the closing one included on a closed path. */
export function toCubics(path: PathData): Cubic[] {
  const all = points(path);
  const out: Cubic[] = [];
  const seg = (a: PathPoint, b: PathPoint): Cubic => [a.x, a.y, a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0), b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0), b.x, b.y];
  for (let i = 0; i < all.length - 1; i++) out.push(seg(all[i]!, all[i + 1]!));
  if (path.closed && all.length > 1) out.push(seg(all[all.length - 1]!, all[0]!));
  return out;
}

/** Paper.js segments, `[point, handleIn, handleOut]` with relative handles, as `new Path(segments)` takes them. */
export function toSegmentValues(path: PathData): [Vec, Vec, Vec][] {
  return points(path).map(p => [[p.x, p.y], p.in ? [p.in[0], p.in[1]] : [0, 0], p.out ? [p.out[0], p.out[1]] : [0, 0]]);
}

/** What a path can be drawn into: Path2D, a canvas context, and Pixi's Graphics (SmoothGraphics) all fit. */
export interface PathSink {
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): unknown;
  closePath(): unknown;
}

/** Draws paths into a sink; segments with no handles become straight lines. */
export function trace(paths: readonly PathData[], sink: PathSink): void {
  for (const path of paths) {
    const all = points(path);
    if (!all.length) continue;
    sink.moveTo(all[0]!.x, all[0]!.y);
    const step = (a: PathPoint, b: PathPoint) => {
      if (isLine(a, b)) sink.lineTo(b.x, b.y);
      else sink.bezierCurveTo(a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0), b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0), b.x, b.y);
    };
    for (let i = 0; i < all.length - 1; i++) step(all[i]!, all[i + 1]!);
    if (path.closed && all.length > 1) {
      const last = all[all.length - 1]!, first = all[0]!;
      if (!isLine(last, first)) step(last, first);
      sink.closePath();
    }
  }
}

/** A Path2D of the paths (browsers and workers). */
export function toPath2D(paths: readonly PathData[]): Path2D {
  const p = new Path2D();
  trace(paths, p);
  return p;
}

/** Drawing commands, as Pixi's Graphics (SmoothGraphics) replays them. */
export type PathCommand = ['M', number, number] | ['L', number, number] | ['C', number, number, number, number, number, number] | ['Z'];
export function toCommands(paths: readonly PathData[]): PathCommand[] {
  const out: PathCommand[] = [];
  trace(paths, {
    moveTo: (x, y) => out.push(['M', x, y]),
    lineTo: (x, y) => out.push(['L', x, y]),
    bezierCurveTo: (a, b, c, d, x, y) => out.push(['C', a, b, c, d, x, y]),
    closePath: () => out.push(['Z']),
  });
  return out;
}

// Shapes packed into typed arrays for worker transfer (1.8): transferred, never cloned.
//   cmd: 0 move (2 numbers), 1 cubic (6 numbers), 2 close (none)
//   xy: the numbers, in order
//   pathStart: where each path's commands begin in cmd
//   objectIndex: which object each path belongs to
// A straight segment is a cubic with its controls on its ends, so the geometry is exact.
import { points, type PathData } from './path';

export const MOVE = 0;
export const CUBIC = 1;
export const CLOSE = 2;

export interface PackedGeometry {
  cmd: Uint8Array;
  xy: Float32Array;
  pathStart: Uint32Array;
  objectIndex: Uint32Array;
}

/** Packs each object's paths, in order. */
export function pack(objects: readonly (readonly PathData[])[]): PackedGeometry {
  let cmds = 0, nums = 0, paths = 0;
  for (const list of objects)
    for (const p of list) {
      const n = points(p).length;
      if (!n) continue;
      paths++;
      const segs = n - 1 + (p.closed && n > 1 ? 1 : 0);
      cmds += 1 + segs + (p.closed ? 1 : 0);
      nums += 2 + segs * 6;
    }
  const out: PackedGeometry = { cmd: new Uint8Array(cmds), xy: new Float32Array(nums), pathStart: new Uint32Array(paths), objectIndex: new Uint32Array(paths) };
  let c = 0, x = 0, k = 0;
  objects.forEach((list, o) => {
    for (const p of list) {
      const all = points(p);
      if (!all.length) continue;
      out.pathStart[k] = c;
      out.objectIndex[k++] = o;
      out.cmd[c++] = MOVE;
      out.xy[x++] = all[0]!.x;
      out.xy[x++] = all[0]!.y;
      const n = all.length;
      for (let i = 0; i < n - 1 + (p.closed && n > 1 ? 1 : 0); i++) {
        const a = all[i]!, b = all[(i + 1) % n]!;
        out.cmd[c++] = CUBIC;
        out.xy.set([a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0), b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0), b.x, b.y], x);
        x += 6;
      }
      if (p.closed) out.cmd[c++] = CLOSE;
    }
  });
  return out;
}

/** The buffers to list in postMessage's transfer list. */
export const transferables = (g: PackedGeometry): ArrayBuffer[] => [g.cmd.buffer, g.xy.buffer, g.pathStart.buffer, g.objectIndex.buffer] as ArrayBuffer[];

/** One unpacked path: its start, its absolute cubic segments (controls and end), and whether it closes. */
export interface UnpackedPath {
  object: number;
  start: [number, number];
  segments: [number, number, number, number, number, number][];
  closed: boolean;
}

/** Reads packed geometry back (the worker side). */
export function unpack(g: PackedGeometry): UnpackedPath[] {
  const out: UnpackedPath[] = [];
  let x = 0;
  for (let k = 0; k < g.pathStart.length; k++) {
    const end = k + 1 < g.pathStart.length ? g.pathStart[k + 1]! : g.cmd.length;
    let path: UnpackedPath | null = null;
    for (let c = g.pathStart[k]!; c < end; c++) {
      const op = g.cmd[c];
      if (op === MOVE) {
        path = { object: g.objectIndex[k]!, start: [g.xy[x]!, g.xy[x + 1]!], segments: [], closed: false };
        x += 2;
      } else if (op === CUBIC && path) {
        path.segments.push([g.xy[x]!, g.xy[x + 1]!, g.xy[x + 2]!, g.xy[x + 3]!, g.xy[x + 4]!, g.xy[x + 5]!]);
        x += 6;
      } else if (op === CLOSE && path) path.closed = true;
    }
    if (path) out.push(path);
  }
  return out;
}

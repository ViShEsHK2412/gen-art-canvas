// An object's placement as a 2D matrix. Its own module, with no imports, so the app can move a live
// object on the main thread (1.15) without loading the evaluator's geometry code.
import type { Placement } from './protocol';

/** The object's matrix: scaled and turned about its anchor, then moved. */
export function placementMatrix(p: Placement): [number, number, number, number, number, number] {
  const r = (p.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const kx = p.scale * p.scaleX, ky = p.scale * p.scaleY;
  const [ax, ay] = p.anchor;
  const a = c * kx, b = s * kx, cc = -s * ky, d = c * ky;
  return [a, b, cc, d, ax + p.x - (a * ax + cc * ay), ay + p.y - (b * ax + d * ay)];
}

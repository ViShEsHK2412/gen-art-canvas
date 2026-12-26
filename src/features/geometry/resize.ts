// Resize and rotate maths for the transform handles (2.10, M §3). A selection's frame is an oriented
// box; a handle drag becomes one affine map in world space, which each object then takes in its own
// way (tools/select/transform-ops.ts). Pure functions, world units, angles in degrees.

/** [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = readonly [number, number, number, number, number, number];
export const IDENTITY_AFFINE: Affine = [1, 0, 0, 1, 0, 0];

export interface Frame {
  /** The centre, world units. */
  cx: number;
  cy: number;
  /** The size along the frame's own axes. */
  w: number;
  h: number;
  /** The frame's turn, degrees. */
  rotation: number;
}

/** A handle: which side of the frame on each axis, -1, 0 or 1 (0: the middle). */
export interface Handle {
  hx: -1 | 0 | 1;
  hy: -1 | 0 | 1;
}

export const HANDLES: readonly (Handle & { name: string })[] = [
  { name: 'nw', hx: -1, hy: -1 },
  { name: 'n', hx: 0, hy: -1 },
  { name: 'ne', hx: 1, hy: -1 },
  { name: 'e', hx: 1, hy: 0 },
  { name: 'se', hx: 1, hy: 1 },
  { name: 's', hx: 0, hy: 1 },
  { name: 'sw', hx: -1, hy: 1 },
  { name: 'w', hx: -1, hy: 0 },
];

export const MIN_SIZE = 1;
/** Alt (about the centre) scaling stops at 25× (Graphite). */
export const ALT_SCALE_CAP = 25;

const rad = (deg: number) => (deg * Math.PI) / 180;

export const multiply = (m: Affine, n: Affine): Affine => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Affine, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const translation = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
export const rotationAbout = (deg: number, x = 0, y = 0): Affine => {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return multiply(translation(x, y), multiply([c, s, -s, c, 0, 0], translation(-x, -y)));
};

/** A point of the frame in world units, from frame-local (u, v) measured from its centre. */
export function frameToWorld(f: Frame, u: number, v: number): [number, number] {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  return [f.cx + u * c - v * s, f.cy + u * s + v * c];
}
export function worldToFrame(f: Frame, x: number, y: number): [number, number] {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  const dx = x - f.cx, dy = y - f.cy;
  return [dx * c + dy * s, -dx * s + dy * c];
}

/** The frame's four corners, world units: nw, ne, se, sw. */
export const cornersOf = (f: Frame): [number, number][] => [frameToWorld(f, -f.w / 2, -f.h / 2), frameToWorld(f, f.w / 2, -f.h / 2), frameToWorld(f, f.w / 2, f.h / 2), frameToWorld(f, -f.w / 2, f.h / 2)];

export interface ResizeOptions {
  /** Shift, or a selection that can only scale evenly (a sketch layer in it). */
  proportional: boolean;
  /** Alt: about the centre, not the opposite handle. */
  fromCentre: boolean;
}

export interface Resize {
  /** The world map: every selected point goes through it. */
  map: Affine;
  sx: number;
  sy: number;
}

/**
 * The resize a handle drag asks for. `at` is where the handle itself would be now (the pointer plus
 * the offset it was grabbed with), world units. The origin is the opposite handle (or the centre with
 * Alt); past it the frame flips; it never gets thinner than 1 unit; Alt stops at 25×.
 */
export function resize(f: Frame, h: Handle, at: { x: number; y: number }, o: ResizeOptions): Resize {
  const [px, py] = worldToFrame(f, at.x, at.y);
  const hpx = (h.hx * f.w) / 2, hpy = (h.hy * f.h) / 2;
  const ox = o.fromCentre ? 0 : -hpx, oy = o.fromCentre ? 0 : -hpy;
  let sx = h.hx && hpx !== ox ? (px - ox) / (hpx - ox) : 1;
  let sy = h.hy && hpy !== oy ? (py - oy) / (hpy - oy) : 1;
  if (o.proportional) {
    // The axis that moved further wins; each keeps its own sign (a flip stays a flip).
    const s = !h.hy ? Math.abs(sx) : !h.hx ? Math.abs(sy) : Math.max(Math.abs(sx), Math.abs(sy));
    sx = h.hx ? Math.sign(sx || 1) * s : s;
    sy = h.hy ? Math.sign(sy || 1) * s : s;
  }
  const clamp = (s: number, size: number) => {
    const min = size > 0 ? MIN_SIZE / size : 1;
    const sign = s < 0 ? -1 : 1;
    let m = Math.max(Math.abs(s), min);
    if (o.fromCentre) m = Math.min(m, ALT_SCALE_CAP);
    return sign * m;
  };
  sx = clamp(sx, f.w);
  sy = clamp(sy, f.h);
  if (o.proportional && Math.abs(Math.abs(sx) - Math.abs(sy)) > 1e-12) {
    const s = Math.max(Math.abs(sx), Math.abs(sy));
    sx = Math.sign(sx) * s;
    sy = Math.sign(sy) * s;
  }
  const [wx, wy] = frameToWorld(f, ox, oy);
  const local: Affine = [sx, 0, 0, sy, 0, 0];
  const map = multiply(rotationAbout(f.rotation, wx, wy), multiply(multiply(translation(wx, wy), multiply(local, translation(-wx, -wy))), rotationAbout(-f.rotation, wx, wy)));
  return { map, sx, sy };
}

/** Shift: the nearest 15°, rounded (not floored); otherwise whole degrees. */
export const snapAngle = (deg: number, shift: boolean) => (shift ? Math.round(deg / 15) * 15 : Math.round(deg));

/** The angle of the pointer about the pivot, degrees. */
export const angleAbout = (px: number, py: number, x: number, y: number) => (Math.atan2(y - py, x - px) * 180) / Math.PI;

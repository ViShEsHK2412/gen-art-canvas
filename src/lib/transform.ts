// Where a layer sits on the artboard: moved, scaled and rotated around an anchor, keyframeable.
// Every surface that places layers (viewport, video and PNG export, SVG, the web page) uses placement().
import { valueAt, type Track } from './animation';
import type { ParamSpec } from './params';

export interface LayerTransform {
  /** Offset from the layer's fitted, centred position, in artboard pixels. */
  x: number;
  y: number;
  /** 1 = fitted to the artboard. */
  scale: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** The point it scales and rotates around, as a fraction of the layer: 0.5, 0.5 is the centre. */
  anchorX: number;
  anchorY: number;
}

export const IDENTITY: LayerTransform = { x: 0, y: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 };

export const isIdentity = (t: LayerTransform) => t.x === 0 && t.y === 0 && t.scale === 1 && t.rotation === 0;

/** Transform values keyframed on the timeline use these keys, which no sketch parameter can have. */
export const TRANSFORM_KEYS = { '@x': 'x', '@y': 'y', '@scale': 'scale', '@rotation': 'rotation' } as const;
export type TransformKey = keyof typeof TRANSFORM_KEYS;
export const isTransformKey = (k: string): k is TransformKey => k in TRANSFORM_KEYS;

/** The transform values as parameters: what the inspector, the timeline and keys use. */
export const TRANSFORM_SPECS: readonly (Extract<ParamSpec, { kind: 'number' }> & { key: TransformKey })[] = [
  { kind: 'number', key: '@x', label: 'X', value: 0, min: -10000, max: 10000, step: 1 },
  { kind: 'number', key: '@y', label: 'Y', value: 0, min: -10000, max: 10000, step: 1 },
  { kind: 'number', key: '@scale', label: 'Scale', value: 1, min: 0.01, max: 20, step: 0.01 },
  { kind: 'number', key: '@rotation', label: 'Rotation', value: 0, min: -3600, max: 3600, step: 0.1 },
];
export const transformSpec = (key: string) => TRANSFORM_SPECS.find(s => s.key === key);

/** A transform value, clamped to its range. */
export function clampTransform(key: TransformKey, v: number): number {
  const s = transformSpec(key)!;
  if (!Number.isFinite(v)) return s.value;
  return Math.max(s.min!, Math.min(s.max!, v));
}

/** The layer's transform at a frame: animated values from their tracks, the rest as set. */
export function transformAt(t: LayerTransform, tracks: readonly Track[], frame: number): LayerTransform {
  let out = t;
  for (const track of tracks) {
    if (!isTransformKey(track.param) || !track.keys.length) continue;
    const v = valueAt(track, frame, transformSpec(track.param)!);
    if (typeof v === 'number') out = { ...out, [TRANSFORM_KEYS[track.param]]: v };
  }
  return out;
}

/** A 2D affine matrix [a, b, c, d, e, f], as canvas setTransform and SVG matrix() take it. */
export type Matrix = [number, number, number, number, number, number];

/**
 * Maps a layer's own pixels to artboard pixels: fitted inside the artboard and centred (as before
 * transforms existed), then moved, scaled and rotated around its anchor.
 */
export function placement(w: number, h: number, AW: number, AH: number, t: LayerTransform): Matrix {
  const fit = Math.min(AW / w, AH / h);
  const k = fit * t.scale;
  const ax = t.anchorX * w, ay = t.anchorY * h;
  // Where the anchor lands with no transform, then the offset.
  const ox = (AW - w * fit) / 2 + ax * fit + t.x;
  const oy = (AH - h * fit) / 2 + ay * fit + t.y;
  const r = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(r) * k, sin = Math.sin(r) * k;
  return [cos, sin, -sin, cos, ox - cos * ax + sin * ay, oy - sin * ax - cos * ay];
}

export const applyMatrix = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export function invertMatrix(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c || 1e-12;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** Reads a saved transform, repairing anything missing or out of range. */
export function readTransform(raw: unknown): LayerTransform {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = (k: keyof LayerTransform, lo: number, hi: number) => {
    const v = o[k];
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : IDENTITY[k];
  };
  return { x: n('x', -10000, 10000), y: n('y', -10000, 10000), scale: n('scale', 0.01, 20), rotation: n('rotation', -3600, 3600), anchorX: n('anchorX', -10, 10), anchorY: n('anchorY', -10, 10) };
}

// ---- masks ---------------------------------------------------------------------------------------
/**
 * A layer set as a mask is not drawn: it shows the layer directly below where it is light (white
 * shows, black hides), or where it is dark when inverted. Uses red × alpha, as the viewport does.
 */
export type MaskMode = 'off' | 'mask' | 'inverted';
export const MASK_MODES: readonly { value: MaskMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'mask', label: 'Mask the layer below' },
  { value: 'inverted', label: 'Mask, inverted' },
];

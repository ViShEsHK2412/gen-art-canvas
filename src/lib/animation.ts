import { clampNumber, type ParamSpec, type ParamValue, type ParamValues } from './params';

/** linear: straight line. smooth: eases in and out. hold: keeps the value until the next key. */
export type Ease = 'linear' | 'smooth' | 'hold';
export const EASES: ReadonlyArray<{ value: Ease; label: string }> = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'linear', label: 'Linear' },
  { value: 'hold', label: 'Hold' },
];

export interface Key {
  id: string;
  frame: number;
  value: ParamValue;
  /** How the value moves from this key to the next one. */
  ease: Ease;
}

/** Keyframes for one parameter of one layer. Keys are kept sorted by frame, one per frame. */
export interface Track {
  layerId: string;
  param: string;
  keys: Key[];
}

let keySeq = 1;
export const newKeyId = () => `key-${Date.now().toString(36)}-${(keySeq++).toString(36)}`;

export const trackId = (layerId: string, param: string) => `${layerId}::${param}`;

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})/i.exec(hex);
  if (!m) return null;
  const h = m[1]!.length === 3 ? [...m[1]!].map(c => c + c).join('') : m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

const ease = (e: Ease, t: number) => (e === 'smooth' ? t * t * (3 - 2 * t) : t);

/**
 * Animated numbers stay on the parameter's step grid, as the slider does: a count declared with
 * step 1 is always a whole number in between keys, never 1347.6 (which `array.length = n` rejects).
 */
function onStep(spec: Extract<ParamSpec, { kind: 'number' }>, v: number): number {
  const base = spec.min ?? 0;
  const snapped = base + Math.round((v - base) / spec.step) * spec.step;
  const decimals = (String(spec.step).split('.')[1] ?? '').length;
  return clampNumber(spec, Number(snapped.toFixed(Math.min(12, decimals + 2))));
}

/** The value of a track at a frame (fractional frames are fine), always within the spec's range. */
export function valueAt(track: Track, frame: number, spec: ParamSpec): ParamValue {
  // Keys keep the value they were made with; the code's range can change after, so clamp on read.
  const fit = (v: ParamValue): ParamValue => (spec.kind === 'number' && typeof v === 'number' ? onStep(spec, v) : v);
  const keys = track.keys;
  if (keys.length === 0) return spec.value;
  if (frame <= keys[0]!.frame) return fit(keys[0]!.value);
  const last = keys[keys.length - 1]!;
  if (frame >= last.frame) return fit(last.value);
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1]!.frame <= frame) i++;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  if (a.ease === 'hold' || spec.kind === 'boolean' || spec.kind === 'select' || spec.kind === 'text') return fit(a.value);
  const t = ease(a.ease, (frame - a.frame) / (b.frame - a.frame));
  if (spec.kind === 'number' && typeof a.value === 'number' && typeof b.value === 'number') return onStep(spec, a.value + (b.value - a.value) * t);
  if (spec.kind === 'color' && typeof a.value === 'string' && typeof b.value === 'string') {
    const x = hexToRgb(a.value);
    const y = hexToRgb(b.value);
    if (x && y) return toHex(x.map((v, k) => v + (y[k]! - v) * t));
  }
  return a.value;
}

/** A layer's parameter values at a frame: animated ones from their tracks, the rest as set. */
export function paramsAt(specs: readonly ParamSpec[], values: ParamValues, tracks: readonly Track[], frame: number): ParamValues {
  if (tracks.length === 0) return values;
  const out: ParamValues = { ...values };
  for (const t of tracks) {
    const spec = specs.find(s => s.key === t.param);
    if (spec && t.keys.length) out[t.param] = valueAt(t, frame, spec);
  }
  return out;
}

/** Insert or replace the key at `frame`, keeping keys sorted and one per frame. */
export function setKey(track: Track, frame: number, value: ParamValue, easeFor: Ease = 'smooth'): Track {
  const f = Math.max(0, Math.round(frame));
  const existing = track.keys.find(k => k.frame === f);
  const keys = existing ? track.keys.map(k => (k === existing ? { ...k, value } : k)) : [...track.keys, { id: newKeyId(), frame: f, value, ease: easeFor }].sort((a, b) => a.frame - b.frame);
  return { ...track, keys };
}

/** The key at exactly this frame, if any. */
export const keyAt = (track: Track | undefined, frame: number) => track?.keys.find(k => k.frame === Math.round(frame));

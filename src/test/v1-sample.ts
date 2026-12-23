// v1's samplers of animated values, kept as the oracle the shared resolver is checked against (1.21):
// nothing in the app uses them. Copied from src/lib/animation.ts and src/lib/transform.ts at 1.20.
import { valueAt, type Track } from '@/lib/animation';
import type { ParamSpec, ParamValues } from '@/lib/params';
import { isTransformKey, TRANSFORM_KEYS, transformSpec, type LayerTransform } from '@/lib/transform';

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

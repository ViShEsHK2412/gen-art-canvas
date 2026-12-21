// Param metadata (D5): how a value is shown and limited. It is never saved: it comes from the source,
// a sketch's declared params, a node type's inputs, or the built-in registry below.
import type { ParamValue } from './types';

export interface ParamMeta {
  key: string;
  label: string;
  /** palette (after Phase 0, 0.18) is never keyed. */
  type: 'number' | 'boolean' | 'color' | 'select' | 'text' | 'point' | 'palette';
  default: ParamValue;
  unit?: 'length' | 'angle' | 'count' | 'percent' | 'time';
  /** Hard limits: typing clamps here. */
  range?: [number, number];
  /** The slider's span: typing can go past it, up to range. */
  softRange?: [number, number];
  step?: number;
  exponential?: boolean;
  options?: string[];
  group?: string;
  description?: string;
  /** "Vary per copy" is allowed (Phase 5 uses it). */
  varyPerCopy?: boolean;
  /** 19 §3.4: at most 5 core rows per section. */
  tier: 'core' | 'more';
  visibleWhen?: { key: string; equals: ParamValue[] };
  animatable: boolean;
}

const number = (key: string, label: string, def: number, range: [number, number], step: number, more: Partial<ParamMeta> = {}): ParamMeta => ({
  key,
  label,
  type: 'number',
  default: def,
  range,
  step,
  tier: 'core',
  animatable: true,
  ...more,
});

/**
 * Every object's own Params, by their path inside the object. Ranges are v1's (src/lib/transform.ts
 * and the opacity slider), so migrated values never clamp.
 */
export const BUILT_IN_META: Readonly<Record<string, ParamMeta>> = {
  opacity: number('opacity', 'Opacity', 1, [0, 1], 0.01, { unit: 'percent' }),
  'transform/x': number('x', 'X', 0, [-10000, 10000], 1, { unit: 'length', group: 'Transform' }),
  'transform/y': number('y', 'Y', 0, [-10000, 10000], 1, { unit: 'length', group: 'Transform' }),
  'transform/scale': number('scale', 'Scale', 1, [0.01, 20], 0.01, { exponential: true, group: 'Transform' }),
  'transform/rotation': number('rotation', 'Rotation', 0, [-3600, 3600], 0.1, { unit: 'angle', softRange: [-180, 180], group: 'Transform' }),
  'transform/scaleX': number('scaleX', 'Scale X', 1, [-20, 20], 0.01, { group: 'Transform', tier: 'more' }),
  'transform/scaleY': number('scaleY', 'Scale Y', 1, [-20, 20], 0.01, { group: 'Transform', tier: 'more' }),
};

/** A palette is a whole object and is never keyed; everything else follows its meta. */
export const canKey = (meta: ParamMeta) => meta.animatable && meta.type !== 'palette';

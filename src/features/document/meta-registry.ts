// Param metadata from every source (1.7): a sketch's declared params (ParamSpec → ParamMeta), and the
// built-in Params of objects and style items. Metadata is never saved (D5).
import type { ParamSpec } from '@/lib/params';
import { TRANSFORM_SPECS, type TransformKey } from '@/lib/transform';
import { BUILT_IN_META, type ParamMeta } from './meta';
import type { PrimitiveKind } from './types';

const fromSpec = new WeakMap<ParamSpec, ParamMeta>();

/**
 * A declared param's metadata. A missing bound becomes ±Infinity, so `specOf` gives back exactly the
 * spec's min/max (and the step snapping keyed values use stays identical).
 */
export function metaFromSpec(spec: ParamSpec): ParamMeta {
  const hit = fromSpec.get(spec);
  if (hit) return hit;
  const base: ParamMeta = {
    key: spec.key,
    label: spec.label,
    type: spec.kind,
    default: spec.value,
    tier: spec.more ? 'more' : 'core',
    animatable: spec.kind !== 'palette',
    ...(spec.group ? { group: spec.group } : {}),
    ...(spec.description ? { description: spec.description } : {}),
    ...(spec.varyPerCopy ? { varyPerCopy: true } : {}),
  };
  let meta: ParamMeta = base;
  if (spec.kind === 'number') {
    const range: [number, number] = [spec.min ?? -Infinity, spec.max ?? Infinity];
    meta = {
      ...base,
      range,
      // The soft range defaults to the range.
      softRange: [spec.softMin ?? range[0], spec.softMax ?? range[1]],
      step: spec.step,
      ...(spec.unit ? { unit: spec.unit } : {}),
      ...(spec.exp ? { exponential: true } : {}),
    };
  } else if (spec.kind === 'select') meta = { ...base, options: spec.options };
  fromSpec.set(spec, meta);
  return meta;
}

/** The ParamSpec a meta stands for: what v1's key interpolation (valueAt) takes. */
export function specOf(meta: ParamMeta): ParamSpec {
  const common = { key: meta.key, label: meta.label };
  switch (meta.type) {
    case 'number': {
      const [lo, hi] = meta.range ?? [-Infinity, Infinity];
      return { kind: 'number', ...common, value: meta.default as number, step: meta.step ?? 0.01, ...(Number.isFinite(lo) ? { min: lo } : {}), ...(Number.isFinite(hi) ? { max: hi } : {}) };
    }
    case 'boolean':
      return { kind: 'boolean', ...common, value: meta.default as boolean };
    case 'color':
      return { kind: 'color', ...common, value: meta.default as string };
    case 'select':
      return { kind: 'select', ...common, value: meta.default as string, options: meta.options ?? [] };
    case 'palette':
      return { kind: 'palette', ...common, value: meta.default as Extract<ParamSpec, { kind: 'palette' }>['value'] };
    default:
      return { kind: 'text', ...common, value: String(meta.default) };
  }
}

/** The transform's keyed values, by their v1 track names: v1's ranges and steps. */
export const TRANSFORM_META: Readonly<Record<TransformKey, ParamMeta>> = Object.fromEntries(TRANSFORM_SPECS.map(s => [s.key, metaFromSpec(s)])) as Record<TransformKey, ParamMeta>;

const pct = (key: string, label: string, def: number, more: Partial<ParamMeta> = {}): ParamMeta => ({ key, label, type: 'number', default: def, range: [0, 1], step: 0.01, unit: 'percent', tier: 'core', animatable: true, ...more });

/** A style item's Params, by their path inside the item (6.x adds effects). */
export const STYLE_META: Readonly<Record<string, ParamMeta>> = {
  opacity: pct('opacity', 'Opacity', 1),
  'paint/color': { key: 'color', label: 'Colour', type: 'color', default: '#ffffff', tier: 'core', animatable: true },
  feather: { key: 'feather', label: 'Feather', type: 'number', default: 0, range: [0, 1000], softRange: [0, 50], step: 0.1, unit: 'length', tier: 'more', animatable: true },
  'offset/x': { key: 'x', label: 'Offset X', type: 'number', default: 0, range: [-10000, 10000], softRange: [-100, 100], step: 1, unit: 'length', group: 'Offset', tier: 'more', animatable: true },
  'offset/y': { key: 'y', label: 'Offset Y', type: 'number', default: 0, range: [-10000, 10000], softRange: [-100, 100], step: 1, unit: 'length', group: 'Offset', tier: 'more', animatable: true },
  width: { key: 'width', label: 'Width', type: 'number', default: 1, range: [0, 1000], softRange: [0, 50], step: 0.1, unit: 'length', tier: 'core', animatable: true },
  'dash/offset': { key: 'offset', label: 'Dash offset', type: 'number', default: 0, range: [-10000, 10000], step: 0.1, unit: 'length', group: 'Dash', tier: 'more', animatable: true },
};

const len = (key: string, label: string, def: number, more: Partial<ParamMeta> = {}): ParamMeta => ({ key, label, type: 'number', default: def, range: [0, 100_000], softRange: [0, 2000], step: 1, unit: 'length', tier: 'core', animatable: true, ...more });
const kindMeta = (key: string, label: string, more: Partial<ParamMeta> = {}): ParamMeta => ({ key, label, type: 'select', default: 'round', options: ['round', 'inverted', 'chamfer'], tier: 'core', animatable: false, ...more });
const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;
const CORNER_NAMES = { tl: 'top left', tr: 'top right', br: 'bottom right', bl: 'bottom left' } as const;

/**
 * A live shape's Params by kind (2.13). Rect: one Radius and Corner kind in front, the four corners'
 * own under More (`radiusLinked` says which apply). Polygon and Star share theirs, so the Star switch
 * keeps them (D-2d: one radius and kind for all their corners).
 */
export const PRIMITIVE_META: Readonly<Record<PrimitiveKind, Readonly<Record<string, ParamMeta>>>> = {
  rect: {
    w: len('w', 'W', 100),
    h: len('h', 'H', 100),
    radius: len('radius', 'Radius', 0, { softRange: [0, 200] }),
    cornerKind: kindMeta('cornerKind', 'Corner kind'),
    radiusLinked: { key: 'radiusLinked', label: 'Same for all corners', type: 'boolean', default: true, tier: 'more', animatable: false },
    ...Object.fromEntries(CORNERS.flatMap(c => [
      [`radius_${c}`, len(`radius_${c}`, `Radius, ${CORNER_NAMES[c]}`, 0, { softRange: [0, 200], tier: 'more', group: 'Corners', visibleWhen: { key: 'radiusLinked', equals: [false] } })],
      [`kind_${c}`, kindMeta(`kind_${c}`, `Corner kind, ${CORNER_NAMES[c]}`, { tier: 'more', group: 'Corners', visibleWhen: { key: 'radiusLinked', equals: [false] } })],
    ])),
  },
  ellipse: {
    w: len('w', 'W', 100),
    h: len('h', 'H', 100),
    start: { key: 'start', label: 'Start', type: 'number', default: 0, range: [-360, 360], softRange: [0, 360], step: 1, unit: 'angle', tier: 'core', animatable: true },
    end: { key: 'end', label: 'End', type: 'number', default: 360, range: [-360, 720], softRange: [0, 360], step: 1, unit: 'angle', tier: 'core', animatable: true },
    inner: pct('inner', 'Inner', 0),
  },
  polygon: {
    w: len('w', 'W', 100),
    h: len('h', 'H', 100),
    sides: { key: 'sides', label: 'Sides', type: 'number', default: 5, range: [3, 60], step: 1, unit: 'count', tier: 'core', animatable: true },
    radius: len('radius', 'Radius', 0, { softRange: [0, 200] }),
    cornerKind: kindMeta('cornerKind', 'Corner kind'),
  },
  star: {
    w: len('w', 'W', 100),
    h: len('h', 'H', 100),
    sides: { key: 'sides', label: 'Points', type: 'number', default: 5, range: [3, 60], step: 1, unit: 'count', tier: 'core', animatable: true },
    inner: pct('inner', 'Inner', 0.5, { range: [0.05, 1] }),
    radius: len('radius', 'Radius', 0, { softRange: [0, 200] }),
    cornerKind: kindMeta('cornerKind', 'Corner kind'),
  },
};

/** Every object's own Params and its style items', by path. */
export const META_REGISTRY = { object: BUILT_IN_META, style: STYLE_META, transformTracks: TRANSFORM_META, primitive: PRIMITIVE_META } as const;

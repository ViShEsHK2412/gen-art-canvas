// The inspector's Shape section for one selected live shape (2.14, moved here from ParamMeta): its own
// Params from PRIMITIVE_META, the core ones in front and the rest under More, each hidden while its
// `visibleWhen` does not hold. A change at a keyed Param sets its key at the playhead, like the dots.
import { useId } from 'react';
import { ParamControl } from '@/components/inspector/inspector';
import { MoreRows, Section } from '@/design-system/components/section';
import { PRIMITIVE_META, specOf } from '@/features/document/meta-registry';
import type { ParamMeta } from '@/features/document/meta';
import { contextAt, resolveObjectParams } from '@/features/document/resolve';
import type { DocumentStore, Recipe, StoreState } from '@/features/document/store';
import { shapePaths } from '@/features/geometry/primitives';
import { StyleSection } from '@/features/style/style-section';
import { pathsBox } from '../hit-test';
import type { Param, ParamValue, ShapeObject } from '@/features/document/types';
import { useDoc } from '@/features/document/use-doc';
import type { ParamSpec, ParamValue as ParamControlValue } from '@/lib/params';
import { setLiveValues } from './live-handles';

type Live = ShapeObject & { source: Exclude<ShapeObject['source'], { kind: 'path' }> };

const NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', star: 'Star' } as const;

/** The one selected shape (live or drawn), or null. */
export function selectedShape(store: DocumentStore): ShapeObject | null {
  return shapeIn(store.getState());
}
const shapeIn = (s: StoreState): ShapeObject | null => {
  const sel = s.session.selection;
  const o = sel.length === 1 ? s.doc.objects[sel[0]!] : undefined;
  return o?.kind === 'shape' ? o : null;
};
const isLive = (o: ShapeObject): o is Live => o.source.kind !== 'path';

/** A Param the inspector may set: fixed or keyed, with no extras (a driven one shows, disabled). */
const editable = (p: Param) => (p.main.kind === 'fixed' || p.main.kind === 'keys') && p.extras.length === 0;

/** Lengths take a number field, not a slider over 0 to 100 000. */
function specFor(meta: ParamMeta): ParamSpec {
  const spec = specOf(meta);
  return spec.kind === 'number' && meta.unit === 'length' ? { ...spec, max: undefined } : spec;
}

/**
 * The same shape for this panel: it shows the source, the style and the lock, never the transform, so a
 * drag (a new object every frame, its transform changed) does not re-render the Style section's menus.
 */
const samePanel = (a: ShapeObject | null, b: ShapeObject | null) =>
  a === b || (!!a && !!b && a.id === b.id && a.source === b.source && a.style === b.style && a.locked === b.locked && a.seed === b.seed);

/** A selected shape's panel: its Shape rows (a live shape) and its Style section. */
export function ShapeInspector({ store, frame }: { store: DocumentStore; frame: number }) {
  const shape = useDoc(store, shapeIn, samePanel);
  if (!shape) return null;
  const apply = (recipe: Recipe, merge?: string) => store.apply(recipe, { label: 'Edit style', ...(merge ? { mergeKey: merge } : {}) });
  return (
    <>
      {isLive(shape) && <LiveRows store={store} shape={shape} frame={frame} />}
      <StyleSection shape={shape} box={boxOf(shape, frame)} apply={apply} />
    </>
  );
}

/** The shape's box in its own units: a live shape's [0, w] × [0, h], a drawn one's outline box. */
function boxOf(shape: ShapeObject, frame: number): { x: number; y: number; w: number; h: number } {
  if (isLive(shape)) {
    const v = resolveObjectParams(shape.source.params, PRIMITIVE_META[shape.source.kind], contextAt(frame, shape.id, shape.seed));
    return { x: 0, y: 0, w: Number(v.w) || 0, h: Number(v.h) || 0 };
  }
  const b = pathsBox(shapePaths(shape, frame));
  return Number.isFinite(b.w) ? b : { x: 0, y: 0, w: 100, h: 100 };
}

function LiveRows({ store, shape, frame }: { store: DocumentStore; shape: Live; frame: number }) {
  const base = useId();
  const metas = PRIMITIVE_META[shape.source.kind];
  const params = shape.source.params;
  const values = resolveObjectParams(params, metas, contextAt(frame, shape.id, shape.seed));
  const valueOf = (key: string): ParamValue | undefined => values[key];
  const shown = (m: ParamMeta) => !m.visibleWhen || m.visibleWhen.equals.includes(valueOf(m.visibleWhen.key) as ParamValue);
  const set = (key: string, value: ParamValue) => {
    // The shape as it is now: the panel's copy can hold an older transform (samePanel ignores it).
    const now = store.getState().doc.objects[shape.id];
    if (now?.kind !== 'shape') return;
    store.apply(setLiveValues(now, { [key]: value }, frame), { mergeKey: `shape:${shape.id}:${key}`, label: 'Edit shape' });
  };
  const row = (m: ParamMeta) => {
    const p = params[m.key];
    if (!p) return null;
    return <ParamControl key={m.key} id={`${base}-${m.key}`} spec={specFor(m)} value={valueOf(m.key) as ParamControlValue} disabled={shape.locked || !editable(p)} onChange={v => set(m.key, v)} lead={null} />;
  };
  const all = Object.values(metas).filter(shown);
  const core = all.filter(m => m.tier === 'core');
  const more = all.filter(m => m.tier !== 'core');
  return (
    <Section title={NAMES[shape.source.kind]} remember="inspector.shape">
      {core.map(row)}
      {more.length > 0 && <MoreRows show={0}>{more.map(row)}</MoreRows>}
    </Section>
  );
}

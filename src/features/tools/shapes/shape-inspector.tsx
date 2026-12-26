// The inspector's Shape section for one selected live shape (2.14, moved here from ParamMeta): its own
// Params from PRIMITIVE_META, the core ones in front and the rest under More, each hidden while its
// `visibleWhen` does not hold. A change at a keyed Param sets its key at the playhead, like the dots.
import { useId } from 'react';
import { ParamControl } from '@/components/inspector/inspector';
import { MoreRows, Section } from '@/design-system/components/section';
import { PRIMITIVE_META, specOf } from '@/features/document/meta-registry';
import type { ParamMeta } from '@/features/document/meta';
import { contextAt, resolveObjectParams } from '@/features/document/resolve';
import type { DocumentStore, StoreState } from '@/features/document/store';
import type { Param, ParamValue, ShapeObject } from '@/features/document/types';
import { useDoc } from '@/features/document/use-doc';
import type { ParamSpec, ParamValue as ParamControlValue } from '@/lib/params';
import { setLiveValues } from './live-handles';

type Live = ShapeObject & { source: Exclude<ShapeObject['source'], { kind: 'path' }> };

const NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', star: 'Star' } as const;

/** The one selected live shape, or null. */
export function selectedLiveShape(store: DocumentStore): Live | null {
  return liveShapeIn(store.getState());
}
const liveShapeIn = (s: StoreState): Live | null => {
  const sel = s.session.selection;
  const o = sel.length === 1 ? s.doc.objects[sel[0]!] : undefined;
  return o?.kind === 'shape' && o.source.kind !== 'path' ? (o as Live) : null;
};

/** A Param the inspector may set: fixed or keyed, with no extras (a driven one shows, disabled). */
const editable = (p: Param) => (p.main.kind === 'fixed' || p.main.kind === 'keys') && p.extras.length === 0;

/** Lengths take a number field, not a slider over 0 to 100 000. */
function specFor(meta: ParamMeta): ParamSpec {
  const spec = specOf(meta);
  return spec.kind === 'number' && meta.unit === 'length' ? { ...spec, max: undefined } : spec;
}

export function ShapeInspector({ store, frame }: { store: DocumentStore; frame: number }) {
  const shape = useDoc(store, liveShapeIn);
  const base = useId();
  if (!shape) return null;
  const metas = PRIMITIVE_META[shape.source.kind];
  const params = shape.source.params;
  const values = resolveObjectParams(params, metas, contextAt(frame, shape.id, shape.seed));
  const valueOf = (key: string): ParamValue | undefined => values[key];
  const shown = (m: ParamMeta) => !m.visibleWhen || m.visibleWhen.equals.includes(valueOf(m.visibleWhen.key) as ParamValue);
  const set = (key: string, value: ParamValue) =>
    store.apply(setLiveValues(shape, { [key]: value }, frame), { mergeKey: `shape:${shape.id}:${key}`, label: 'Edit shape' });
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

// State-machine + break-ui workbench for the align row (2.16): the real row over a local store, at
// each selection size that changes which buttons work, and at the Inspector's narrow width.
import { useMemo } from 'react';
import { Panel, PanelBody } from '@/design-system/components/panel';
import { select } from '@/features/document/ops';
import { sessionFor } from '@/features/document/session';
import { createDocumentStore } from '@/features/document/store';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { AlignRow } from '@/features/tools/arrange/align-row';
import { newShape } from '@/features/tools/shapes/new-shape';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const EMPTY = { objects: {}, root: [] } as unknown as DocumentV2;
const shapes = (n: number, locked = false): ShapeObject[] => Array.from({ length: n }, (_, i) => ({ ...newShape(EMPTY, `s${i}`, 'rect', { x: 40 + i * 90, y: 40, w: 60, h: 60 }), locked }));

function Stage({ count, locked = false }: { count: number; locked?: boolean }) {
  const store = useMemo(() => {
    const list = shapes(Math.max(count, 1), locked);
    const doc = { ...EMPTY, artboard: { width: 800, height: 600 }, objects: Object.fromEntries(list.map(o => [o.id, o])), root: list.map(o => o.id) } as DocumentV2;
    const s = createDocumentStore({ doc, session: sessionFor(doc) });
    s.apply(select(list.slice(0, count).map(o => o.id)), { history: false });
    return s;
  }, [count, locked]);
  return (
    <Panel label="Inspector">
      <PanelBody>
        <AlignRow store={store} run={() => {}} />
        <p className="px-3 py-2 text-caption text-fg-tertiary">{count} selected{locked ? ', all locked' : ''}</p>
      </PanelBody>
    </Panel>
  );
}

const states = (): WorkbenchState[] => [
  { id: 'none', label: 'Nothing selected (no row)', group: 'Selection', render: () => <Stage count={0} /> },
  { id: 'one', label: 'One object (aligns to the artboard)', group: 'Selection', render: () => <Stage count={1} /> },
  { id: 'two', label: 'Two objects (no distribute)', group: 'Selection', render: () => <Stage count={2} /> },
  { id: 'three', label: 'Three objects (everything)', group: 'Selection', render: () => <Stage count={3} /> },
  { id: 'locked', label: 'Only locked objects (no row)', group: 'Stress', render: () => <Stage count={3} locked /> },
];

export const AlignRowPage = () => <WorkbenchPage states={states} widths={[280, 240]} height={200} />;

// State-machine + break-ui workbench for the Undo History list and the Adjust last action panel
// (2.17): empty, one and 500 steps, very long labels, the panel folded and open with 1 and 5 rows, and
// a live panel over a real store to type into (an invalid value is never committed).
import { useMemo, useState, useSyncExternalStore } from 'react';
import { HistoryList, type HistoryRows } from '@/components/undo-history';
import { AdjustLast, AdjustLastHost } from '@/features/canvas/adjust-last';
import { createAdjuster, type AdjustView } from '@/features/document/adjust';
import { addObject } from '@/features/document/ops';
import { sessionFor } from '@/features/document/session';
import { createDocumentStore } from '@/features/document/store';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { adjustShape } from '@/features/tools/shapes/draw-shape';
import { newShape } from '@/features/tools/shapes/new-shape';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const LONG = 'Change the rotation speed of every particle in the swirling background noise field layer';
const rows = (n: number, label = (i: number) => (i % 3 === 0 ? `Move ${i + 2} objects` : i % 3 === 1 ? 'Draw rectangle' : 'Change size')) => Array.from({ length: n }, (_, i) => ({ label: label(i) }));

function Listed({ history }: { history: HistoryRows }) {
  const [index, setIndex] = useState(history.index);
  return (
    <div className="w-64 bg-surface-raised p-5 shadow-floating">
      <HistoryList history={{ ...history, index }} onJump={setIndex} />
    </div>
  );
}

const view = (n: number, label = 'Draw rectangle'): AdjustView => ({
  id: 1,
  label,
  params: [
    { key: 'w', label: 'W', value: 120, step: 1, min: 0 },
    { key: 'h', label: 'H', value: 80, step: 1, min: 0 },
    { key: 'sides', label: 'Sides', value: 5, step: 1, min: 3, max: 60 },
    { key: 'radius', label: 'Radius', value: 0, step: 1, min: 0 },
    { key: 'x', label: 'Offset X', value: -12345.5, step: 1 },
  ].slice(0, n),
});

function Panel({ v, open = true }: { v: AdjustView; open?: boolean }) {
  const [expanded, setExpanded] = useState(open);
  const [current, setCurrent] = useState(v);
  return <AdjustLast view={current} expanded={expanded} onExpand={setExpanded} focusTick={0} onSet={(key, value) => setCurrent(c => ({ ...c, params: c.params.map(p => (p.key === key ? { ...p, value } : p)) }))} />;
}

/** A rectangle drawn into a real store, offered to Adjust last action: typing re-runs it. */
function Live() {
  const { store, adjuster } = useMemo(() => {
    const doc = { objects: {}, root: [], artboard: { width: 800, height: 600 } } as unknown as DocumentV2;
    const s = createDocumentStore({ doc, session: sessionFor(doc) });
    const a = createAdjuster(s);
    const box = { x: 200, y: 150, w: 120, h: 80 };
    s.apply(addObject(newShape(doc, 'r', 'rect', box)), { label: 'Draw rectangle' });
    a.offer(adjustShape(doc, 'r', 'rect', box));
    return { store: s, adjuster: a };
  }, []);
  const [openRef] = useState<{ current: (() => boolean) | null }>(() => ({ current: null }));
  const w = useSyncExternalStore(store.subscribe, () => {
    const o = store.getState().doc.objects.r as ShapeObject | undefined;
    return o && o.source.kind !== 'path' ? o.source.params.w?.value : undefined;
  });
  const steps = useSyncExternalStore(store.subscribe, () => store.getHistory().entries.length);
  return (
    <div className="grid content-start gap-3">
      <AdjustLastHost adjuster={adjuster} openRef={openRef} />
      <p className="text-caption text-fg-tertiary" data-testid="live-readout">
        W in the document: {String(w)} · history steps: {steps}
      </p>
    </div>
  );
}

const states = (): WorkbenchState[] => [
  { id: 'empty', label: 'No steps (Start only)', group: 'Undo history', render: () => <Listed history={{ entries: [], index: 0 }} /> },
  { id: 'one', label: 'One step', group: 'Undo history', render: () => <Listed history={{ entries: rows(1), index: 1 }} /> },
  { id: 'undone', label: 'Three steps, two undone', group: 'Undo history', render: () => <Listed history={{ entries: rows(3), index: 1 }} /> },
  { id: 'full', label: '500 steps (the cap)', group: 'Undo history', render: () => <Listed history={{ entries: rows(500), index: 500 }} /> },
  { id: 'long', label: 'Very long labels', group: 'Stress', render: () => <Listed history={{ entries: rows(4, () => LONG), index: 2 }} /> },
  { id: 'folded', label: 'Folded (the default)', group: 'Adjust last action', render: () => <Panel v={view(4)} open={false} /> },
  { id: 'rows-1', label: 'One row', group: 'Adjust last action', render: () => <Panel v={view(1, 'Distribute horizontal spacing')} /> },
  { id: 'rows-5', label: 'Five rows', group: 'Adjust last action', render: () => <Panel v={view(5)} /> },
  { id: 'long-title', label: 'Long title', group: 'Stress', render: () => <Panel v={view(2, LONG)} /> },
  { id: 'live', label: 'Live: type into W (try "abc")', group: 'Adjust last action', render: () => <Live /> },
];

export const HistoryPage = () => <WorkbenchPage states={states} widths={[360, 240]} height={420} />;

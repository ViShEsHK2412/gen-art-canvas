// State-machine + break-ui workbench for the Style section (2.15): the real section over a local shape,
// each edit applied to it, in the awkward cases the plan lists.
import { produce } from 'immer';
import { useState } from 'react';
import { Panel, PanelBody } from '@/design-system/components/panel';
import type { Recipe, StoreState } from '@/features/document/store';
import type { DocumentV2, ShapeObject, StyleItem } from '@/features/document/types';
import { StyleSection } from '@/features/style/style-section';
import { newFill, newStroke } from '@/features/style/style-ops';
import { newShape } from '@/features/tools/shapes/new-shape';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const EMPTY = { objects: {}, root: [] } as unknown as DocumentV2;
const BOX = { x: 0, y: 0, w: 200, h: 120 };

function shapeWith(items: StyleItem[], locked = false): ShapeObject {
  const o = newShape(EMPTY, 'state-style', 'rect', { ...BOX, x: 100, y: 60 });
  return { ...o, locked, style: { ...o.style, items } };
}

function Stage({ initial }: { initial: ShapeObject }) {
  const [state, setState] = useState<StoreState>(() => ({ doc: { ...EMPTY, objects: { [initial.id]: initial }, root: [initial.id] } }) as unknown as StoreState);
  const shape = state.doc.objects[initial.id] as ShapeObject;
  const apply = (r: Recipe) => setState(s => produce(s, r));
  return (
    <Panel label="Inspector">
      <PanelBody>
        <StyleSection shape={shape} box={BOX} apply={apply} />
      </PanelBody>
    </Panel>
  );
}

const stops64 = Array.from({ length: 64 }, (_, i) => ({ offset: i / 63, color: i % 2 ? '#d62828' : '#1d4e9e' }));
const gradientFill = (): StyleItem => ({ ...newFill('#ffffff', 'g64'), paint: { kind: 'linear', stops: stops64, from: [0, 60], to: [200, 60], spread: 'pad', space: 'srgb', aspect: 1 } });
const dashed = (): StyleItem => ({ ...newStroke('#151515', 2, 'dash'), dash: { array: [0, 4], offset: { value: 0, main: { kind: 'fixed' }, extras: [] }, alignToCorners: false }, cap: 'round' });
const off = (): StyleItem => ({ ...newFill('#f2b705', 'off'), on: false });
const twelve = () => Array.from({ length: 12 }, (_, i) => (i % 3 === 2 ? newStroke('#151515', i, `s${i}`) : newFill(['#d62828', '#f2b705', '#1d4e9e'][i % 3]!, `f${i}`)));

const states = (): WorkbenchState[] => [
  { id: 'none', label: 'No items', group: 'Items', render: () => <Stage initial={shapeWith([])} /> },
  { id: 'one', label: 'One fill', group: 'Items', render: () => <Stage initial={shapeWith([newFill('#d62828', 'f')])} /> },
  { id: 'default', label: 'Fill and stroke (a new shape)', group: 'Items', render: () => <Stage initial={shapeWith([newFill('#d62828', 'f'), newStroke('#151515', 2, 's')])} /> },
  { id: 'twelve', label: '12 items', group: 'Stress', render: () => <Stage initial={shapeWith(twelve())} /> },
  { id: 'off', label: 'A hidden item', group: 'Items', render: () => <Stage initial={shapeWith([newFill('#d62828', 'f'), off()])} /> },
  { id: 'g64', label: 'Gradient with 64 stops', group: 'Stress', render: () => <Stage initial={shapeWith([gradientFill()])} /> },
  { id: 'dash', label: 'Dash [0, 4] (round dots)', group: 'Stroke', render: () => <Stage initial={shapeWith([dashed()])} /> },
  { id: 'w0', label: 'Stroke width 0', group: 'Stroke', render: () => <Stage initial={shapeWith([newStroke('#151515', 0, 's')])} /> },
  { id: 'w500', label: 'Stroke width 500', group: 'Stroke', render: () => <Stage initial={shapeWith([newStroke('#151515', 500, 's')])} /> },
  { id: 'legacy', label: 'A fill in Add (legacy)', group: 'Items', render: () => <Stage initial={shapeWith([{ ...newFill('#1d4e9e', 'a'), blend: 'add' }])} /> },
  { id: 'locked', label: 'Locked shape', group: 'Items', render: () => <Stage initial={shapeWith([newFill('#d62828', 'f'), newStroke('#151515', 2, 's')], true)} /> },
];

export const StyleSectionPage = () => <WorkbenchPage states={states} widths={[280, 240]} height={520} />;

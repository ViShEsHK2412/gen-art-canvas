// State-machine + break-ui workbench for step 2.4: the inspector's core rows, lifted changes, Changed
// only and search. Mixed values and tool options come with multi-select (2.8) and the drawing tools.
import { LIBRARIES } from '@/lib/libraries';
import { layerWithCode, manyParamsCode } from './fixtures';
import { LiveInspector } from './phase1-pages';
import { WorkbenchPage, type WorkbenchState } from './workbench';

const TIERS = [
  'export const params = {',
  "  size: { value: 1, min: 0, max: 2, label: 'Size' },",
  "  count: { value: 1, min: 0, max: 2, label: 'Count' },",
  "  margin: { value: 1, min: 0, max: 2, label: 'Margin', more: true, description: 'Space kept clear around the edge' },",
  "  drift: { value: 1, min: 0, max: 2, label: 'Drift', more: true },",
  "  grain: { value: 1, min: 0, max: 2, label: 'Grain', more: true },",
  '};',
  'function draw() {}',
  '',
].join('\n');

const untouched = () => layerWithCode('Untouched', TIERS);
const moreChanged = () => {
  const l = layerWithCode('Every More row changed', TIERS, { opacity: 0.5, blend: 'multiply', p5: '1' });
  return { ...l, values: { ...l.values, margin: 2, drift: 0, grain: 0.5 }, transform: { ...l.transform, anchorX: 0, anchorY: 0 } };
};

const states = (): WorkbenchState[] => [
  { id: 'none', label: 'Nothing selected', group: 'Selection', render: () => <LiveInspector initial={null} /> },
  { id: 'untouched', label: 'One sketch, untouched', group: 'Rows', render: () => <LiveInspector initial={untouched()} /> },
  { id: 'many', label: 'A sketch with 40 parameters and every library', group: 'Rows', render: () => <LiveInspector initial={layerWithCode('Forty', manyParamsCode(40), { libraries: LIBRARIES.filter(l => l.runtimes.includes('p5')).map(l => l.id) })} /> },
  { id: 'more-changed', label: 'Every More row changed (lifted)', group: 'Rows', render: () => <LiveInspector initial={moreChanged()} /> },
  { id: 'group', label: 'In a group (search shows)', group: 'Filters', render: () => <LiveInspector initial={untouched()} group={{ id: 'g', name: 'Background', visible: true, locked: false, opacity: 1, collapsed: false }} /> },
];

export const InspectorV2Page = () => <WorkbenchPage states={states} widths={[1200, 480, 320]} height={640} />;

// State-machine + break-ui workbench for step 2.7: the tool strip in each tool, and in a canvas too
// short for it (the strip scrolls; the canvas never grows).
import { createToolState, type ToolId } from '@/features/input/tool-state';
import { ToolStrip } from '@/features/tools/tool-strip';
import { WorkbenchPage, type WorkbenchState } from './workbench';

const strip = (id: ToolId, height = 320) => () => (
  <div className="relative bg-(--color-canvas-ground)" style={{ height }}>
    <div className="absolute start-2 top-1/2 flex max-h-[calc(100%-1rem)] -translate-y-1/2">
      <ToolStrip state={createToolState(id)} />
    </div>
  </div>
);

const states = (): WorkbenchState[] => [
  { id: 'select', label: 'Select (the default)', group: 'Tool', render: strip('select') },
  { id: 'hand', label: 'Hand', group: 'Tool', render: strip('hand') },
  { id: 'zoom', label: 'Zoom', group: 'Tool', render: strip('zoom') },
  { id: 'short', label: 'A canvas 80 px tall: the strip scrolls', group: 'Break', render: strip('zoom', 80) },
];

export const ToolStripPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={360} />;

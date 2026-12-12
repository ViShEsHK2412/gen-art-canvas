// Workbenches for the paste flow and the resizable layout (state-machine + break-ui).
import { useState } from 'react';
import { App } from '@/app/app';
import { AddLayerDialog } from '@/features/presets/layer-dialogs';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const OP_SKETCH = `i=0
s=100
draw=_=>{
  i||createCanvas(W=400, W, WEBGL, Z=stroke)
  background(0)
  rotateY(i/3)
  for(z=-s; z<s; z+=5){
    for(x=-s; x<s; x+=5){
      Z(W)
      if(noise(x/s,i,z/s)>.5){ point(x,-s,z); point(x,s,z); Z(W, 33); line(x,-s,z,x,s,z) }
    }
  }
  i+=.015
}`;
const CANVAS_SKETCH = `export function draw({ ctx, t, width, height }) {\n  ctx.fillStyle = '#070707';\n  ctx.fillRect(0, 0, width, height);\n}\n`;

export function Dialog({ code }: { code?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="grid place-items-center p-6">
      <button type="button" className="button" onClick={() => setOpen(true)}>
        Open again
      </button>
      <AddLayerDialog open={open} pastedCode={code} onClose={() => setOpen(false)} onAdd={() => {}} />
    </div>
  );
}

function dialogStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const huge = Array.from({ length: 4000 }, (_, i) => `  line(${i}, 0, ${i}, height);`).join('\n');
  return [
    { id: 'presets', label: 'Presets', group: 'Mode', render: () => <Dialog /> },
    { id: 'paste-empty', label: 'Paste tab, empty', group: 'Paste', render: () => <Dialog code=" " /> },
    { id: 'paste-p5', label: worst ? 'Paste, 4,000 lines' : 'Paste, OpenProcessing sketch', group: 'Paste', render: () => <Dialog code={worst ? `function draw() {\n${huge}\n}` : OP_SKETCH} /> },
    { id: 'paste-canvas', label: 'Paste, Canvas 2D detected', group: 'Paste', render: () => <Dialog code={CANVAS_SKETCH} /> },
    {
      id: 'paste-problem',
      label: worst ? 'Problem in a 2,000-character line' : 'Paste with a problem',
      group: 'Paste',
      render: () => <Dialog code={worst ? `const x = '${'a'.repeat(2000)}\nfunction draw() {}` : `${OP_SKETCH}\n  noStroke();\n}`} />,
    },
  ];
}

/** The real App, with panel sizes seeded through its own storage seam before it mounts. */
function LayoutApp({ sizes }: { sizes: { left: number; right: number; bottom: number } }) {
  useState(() => localStorage.setItem('gen-art-canvas.layout.v1', JSON.stringify(sizes)));
  return <App />;
}

function layoutStates(): WorkbenchState[] {
  return [
    { id: 'default', label: 'Default sizes', group: 'Panels', render: () => <LayoutApp sizes={{ left: 248, right: 280, bottom: 240 }} /> },
    { id: 'collapsed', label: 'All panels collapsed', group: 'Panels', render: () => <LayoutApp sizes={{ left: 0, right: 0, bottom: 0 }} /> },
    { id: 'max', label: 'All panels at maximum', group: 'Panels', render: () => <LayoutApp sizes={{ left: 480, right: 560, bottom: 720 }} /> },
    { id: 'min', label: 'All panels at minimum', group: 'Panels', render: () => <LayoutApp sizes={{ left: 200, right: 240, bottom: 120 }} /> },
  ];
}

export const AddLayerDialogPage = () => <WorkbenchPage states={dialogStates} widths={[960]} height={720} />;
export const LayoutPage = () => <WorkbenchPage states={layoutStates} widths={[1600, 1280, 1024]} height={900} />;

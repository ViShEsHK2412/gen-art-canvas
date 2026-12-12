// State-machine + break-ui workbench for the canvas HUD: every line at its extremes.
import { Hud } from '@/features/canvas/hud';
import type { HudInput } from '@/features/canvas/hud-format';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const MB = 1024 * 1024;
const LONG = 'flow-field-study-with-trails-glow-and-forty-thousand-particles-'.repeat(4).slice(0, 200);
const base: HudInput = { fps: 60, playing: true, slowest: { name: 'Flow field', ms: 4.2 }, compositeMs: 1.3, density: 1, cursor: { x: 512, y: 288 }, rgba: [245, 245, 245, 255], contexts: 2, bitmapBytes: 9.3 * MB, cacheBytes: 0 };

/** The HUD over a canvas-coloured box, fed one fixed set of facts. */
function Stage({ input }: { input: HudInput }) {
  const read = () => input;
  return (
    <div className="canvas-frame relative h-[320px] w-full border border-line-subtle">
      <Hud read={read} />
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const s = (id: string, label: string, group: string, input: Partial<HudInput>): WorkbenchState => ({ id, label, group, render: () => <Stage key={`${id}-${data}`} input={{ ...base, ...input }} /> });
  return [
    s('playing', 'Playing', 'Speed', worst ? { fps: 999, slowest: { name: LONG, ms: 212.6 } } : {}),
    s('paused', 'Paused', 'Speed', { playing: false, fps: 0, slowest: null }),
    s('stalled', '0 fps', 'Speed', { fps: 0, slowest: { name: worst ? LONG : 'Flow field', ms: 4000 } }),
    s('off-canvas', 'Cursor off the canvas', 'Pointer', { cursor: null, rgba: null }),
    s('far', 'Cursor at −100,000', 'Pointer', { cursor: { x: -100000, y: -100000 }, rgba: null }),
    s('transparent', 'Over transparency', 'Pointer', { rgba: [0, 0, 0, 0] }),
    s('contexts', '16 contexts (warning)', 'Resources', { contexts: 16 }),
    s('memory', '9,999 MB of bitmaps', 'Resources', { bitmapBytes: 9999 * MB, cacheBytes: worst ? 2048 * MB : 0 }),
  ];
}

export function HudPage() {
  return <WorkbenchPage states={states} widths={[640, 320]} height={360} />;
}

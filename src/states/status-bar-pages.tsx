// State-machine + break-ui workbench for the status bar: playback states, the pacing note and project notes.
import { paceNote, StatusBar } from '@/components/status-bar';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const LONG = 'flow-field-study-final-final-v12-with-trails-and-glow-approved-by-everyone';

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const art = worst ? { width: 16384, height: 16384 } : { width: 1080, height: 1080 };
  const layers = worst ? 1234 : 3;
  const bar = (p: Partial<Parameters<typeof StatusBar>[0]>) => () => <StatusBar status={{ kind: 'paused' }} artboard={art} layerCount={layers} {...p} />;
  const slowP5 = paceNote(worst ? 2 : 28, { name: worst ? LONG : 'Noise grid', ms: worst ? 1840 : 34, p5: true });
  const slowPixi = paceNote(40, { name: worst ? LONG : 'Swarm (Pixi)', ms: 24, p5: false });
  return [
    { id: 'empty', label: 'No layers', group: 'Playback', render: () => <StatusBar status={{ kind: 'empty' }} artboard={art} layerCount={0} /> },
    { id: 'paused', label: 'Paused', group: 'Playback', render: bar({}) },
    { id: 'playing', label: 'Playing at 60 fps', group: 'Playback', render: bar({ status: { kind: 'running', fps: 60 } }) },
    { id: 'slow-p5', label: 'Slow p5 layer', group: 'Pace', render: bar({ status: { kind: 'running', fps: worst ? 2 : 28 }, pace: slowP5 }) },
    { id: 'slow-pixi', label: 'Slow Pixi layer', group: 'Pace', render: bar({ status: { kind: 'running', fps: 40 }, pace: slowPixi }) },
    { id: 'slow-note', label: 'Slow, with a project note', group: 'Pace', render: bar({ status: { kind: 'running', fps: 28 }, pace: slowP5, note: { tone: 'info', text: worst ? `Saved to the folder "${LONG}" at 10:42.` : 'Saved to the folder "Flow study" at 10:42.' } }) },
    { id: 'error-note', label: 'Autosave failed', group: 'Notes', render: bar({ note: { tone: 'error', text: 'Autosave failed: the browser refused storage. Save the project to a folder to keep it.' } }) },
  ];
}

export const StatusBarPage = () => <WorkbenchPage states={states} widths={[1600, 960, 360]} height={120} />;

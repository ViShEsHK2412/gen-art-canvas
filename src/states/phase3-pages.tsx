// State-machine + break-ui workbench for Phase 3: the Export dialog in every state.
import { useState } from 'react';
import { ExportDialog, type ExportPhase } from '@/features/export/export-dialog';
import type { ExportFormat } from '@/features/export/encode';
import { emptyDocument, type DocumentState } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import type { RenderFrames, RenderSvg } from '@/lib/render-types';
import { layer } from './fixtures';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

/** The workbench never renders: a render that waits forever keeps "running" states on screen. */
const idle: RenderFrames = () => new Promise(() => {});
const idleSvg: RenderSvg = () => new Promise(() => {});

function Open(props: { doc: DocumentState; artboard: { width: number; height: number }; name: string; phase?: ExportPhase; format?: ExportFormat; scale?: number }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="p-4">
      <button type="button" className="button" onClick={() => setOpen(true)}>
        Open again
      </button>
      <ExportDialog open={open} onClose={() => setOpen(false)} doc={props.doc} render={idle} renderSvg={idleSvg} artboard={props.artboard} frame={754} projectName={props.name} initial={{ phase: props.phase, format: props.format, scale: props.scale }} />
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const name = worst ? 'Generative study for the spring exhibition, final final v12 (approved)' : 'Flow study';
  const layers = worst ? PRESETS.map(p => layer(p)).concat(PRESETS.map(p => layer(p))) : [layer(PRESETS[0]!)];
  const doc: DocumentState = { ...emptyDocument(), layers, duration: worst ? 36000 : 600 };
  const art = worst ? { width: 3840, height: 2160 } : { width: 1080, height: 1080 };
  const hidden: DocumentState = { ...doc, layers: layers.map(l => ({ ...l, visible: false })) };
  const o = (p: Omit<Parameters<typeof Open>[0], 'doc' | 'artboard' | 'name'> & { doc?: DocumentState }) => () => <Open doc={p.doc ?? doc} artboard={art} name={name} {...p} />;
  const longError = worst
    ? `Spiral (very long layer name that keeps going and going) failed: Cannot read properties of undefined (reading '${'x'.repeat(180)}') (line 4123)`
    : 'Flow field failed: Cannot read properties of undefined (reading \'x\') (line 12)';
  return [
    { id: 'mp4', label: 'MP4 settings', group: 'Settings', render: o({ format: 'mp4' }) },
    { id: 'gif', label: 'GIF settings', group: 'Settings', render: o({ format: 'gif', scale: 0.5 }) },
    { id: 'png', label: 'One PNG frame', group: 'Settings', render: o({ format: 'png' }) },
    { id: 'png-sequence', label: 'PNG sequence', group: 'Settings', render: o({ format: 'png-sequence' }) },
    { id: 'svg', label: 'SVG', group: 'SVG', render: o({ format: 'svg' }) },
    {
      id: 'svg-pixi',
      label: 'SVG with a PixiJS layer',
      group: 'SVG',
      render: o({ format: 'svg', doc: { ...doc, layers: [...layers, ...PRESETS.filter(p => p.runtime === 'pixi').map(p => ({ ...layer(p), name: worst ? 'Particle swarm with a very long name for the opening sequence, take three' : 'Swarm' }))] } }),
    },
    { id: 'svg-recording', label: 'SVG, recording', group: 'SVG', render: o({ format: 'svg', phase: { kind: 'running', done: 0, total: 1, eta: 'Running the sketches to this frame and recording their shapes' } }) },
    {
      id: 'svg-done',
      label: 'SVG, saved with notes',
      group: 'SVG',
      render: o({
        format: 'svg',
        phase: {
          kind: 'done',
          result: {
            name: worst ? 'generative-study-for-the-spring-exhibit-final-final-v12-approved.svg' : 'flow-study.svg',
            bytes: worst ? 412_812_345 : 1_481_205,
            frames: 1,
            shapes: worst ? 1_234_567 : 8097,
            notes: worst
              ? [
                  'Grain (a very long layer name that keeps going and going for the opening sequence): images and other canvases, gradients and patterns (drawn grey), clipping (shapes drawn unclipped) could not be saved as vectors',
                  'Pencil study: left out, it draws with WebGL',
                  'Flow field: stopped at 400,000 shapes, so later shapes are missing',
                  `Typography: ${'pixel edits, '.repeat(20)}could not be saved as vectors`,
                ]
              : ['Grain: images and other canvases could not be saved as vectors'],
          },
        },
      }),
    },
    { id: 'svg-clean', label: 'SVG, saved', group: 'SVG', render: o({ format: 'svg', phase: { kind: 'done', result: { name: 'flow-study.svg', bytes: 120_311, frames: 1, shapes: 2878, notes: [] } } }) },
    {
      id: 'svg-error',
      label: 'SVG, nothing recordable',
      group: 'SVG',
      render: o({ format: 'svg', phase: { kind: 'error', message: worst ? `Nothing could be saved as shapes. ${'Pencil study (a very long layer name): left out, it draws with WebGL. '.repeat(6)}` : 'Nothing could be saved as shapes. Pencil study: left out, it draws with WebGL.' } }),
    },
    { id: 'html', label: 'Web page', group: 'Web page', render: o({ format: 'html' }) },
    { id: 'html-packing', label: 'Web page, packing', group: 'Web page', render: o({ format: 'html', phase: { kind: 'running', done: 0, total: 1, eta: 'Packing the sketches and their libraries' } }) },
    { id: 'html-done', label: 'Web page, saved', group: 'Web page', render: o({ format: 'html', phase: { kind: 'done', result: { name: worst ? 'generative-study-for-the-spring-exhibit.html' : 'flow-study.html', bytes: worst ? 48_812_345 : 1_481_205, frames: 0 } } }) },
    { id: 'html-error', label: 'Web page, failed', group: 'Web page', render: o({ format: 'html', phase: { kind: 'error', message: worst ? `The page could not be made: Could not read /vendor/p5@2.4.0/p5.min.js (404). ${'Retry later. '.repeat(12)}` : 'The page could not be made: Could not read /vendor/p5@2.4.0/p5.min.js (404).' } }) },
    { id: 'too-big', label: 'Size the codec cannot encode', group: 'Problems', render: o({ format: 'mp4', scale: 4 }) },
    { id: 'nothing', label: 'Every layer hidden', group: 'Problems', render: o({ doc: hidden }) },
    { id: 'error', label: 'Export failed', group: 'Problems', render: o({ phase: { kind: 'error', message: longError } }) },
    { id: 'cancelled', label: 'Cancelled', group: 'Problems', render: o({ phase: { kind: 'form', note: 'Export cancelled. Nothing was saved.' } }) },
    { id: 'starting', label: 'Starting', group: 'Running', render: o({ phase: { kind: 'running', done: 0, total: worst ? 36000 : 600, eta: 'Starting the sketches…' } }) },
    { id: 'running', label: 'Rendering', group: 'Running', render: o({ phase: { kind: 'running', done: worst ? 14402 : 240, total: worst ? 36000 : 600, eta: worst ? 'About 52 min 8 s left' : 'About 6 s left' } }) },
    { id: 'done', label: 'Saved', group: 'Done', render: o({ phase: { kind: 'done', result: { name: worst ? 'generative-study-for-the-spring-exhibit.mp4' : 'flow-study.mp4', bytes: worst ? 4_812_345_678 : 3_081_205, frames: worst ? 36000 : 600 } } }) },
  ];
}

export const ExportDialogPage = () => <WorkbenchPage states={states} widths={[1280, 640, 360]} height={760} />;

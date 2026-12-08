// Fixtures for the SketchViewport workbench. Every state the component's code branches on, fed
// through its real props (status, frames, name). Two datasets: demo (typical) and worst (break-ui).
import type { FrameListener, FrameSource, SketchStatus } from '@/lib/sketch-types';

export type DataSet = 'demo' | 'worst';

export interface ViewportState {
  id: string;
  label: string;
  group: 'Sketch' | 'Problems' | 'Artboard';
  status: SketchStatus;
  /** Canvas size of the mock frame; null renders no picture (nothing has drawn yet). */
  frame: { w: number; h: number } | null;
  name: string;
  /** A paused change shown at once while the exact frame is replayed behind it. */
  refining?: boolean;
}

/** A still picture from a "sketch": draws once, delivered on subscribe, never resolves further. */
export function mockFrames(w: number, h: number): FrameSource {
  return {
    subscribe(listener: FrameListener) {
      let live = true;
      const c = new OffscreenCanvas(w, h);
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#070707';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(245,245,245,0.35)';
        const step = Math.max(4, Math.round(Math.min(w, h) / 24));
        for (let y = step; y < h; y += step) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 4) ctx.lineTo(x, y + Math.sin(x * 0.01 + y * 0.03) * step * 0.4);
          ctx.stroke();
        }
      }
      void createImageBitmap(c).then(bmp => (live ? listener(bmp, { frame: 0, timeMs: 0, width: w, height: h }) : bmp.close()));
      return () => {
        live = false;
      };
    },
  };
}

const SQUARE = { w: 1080, h: 1080 };

export function states(data: DataSet): ViewportState[] {
  const worst = data === 'worst';
  const name = worst ? 'flow-field-study-final-final-v12-with-trails-and-glow-approved-by-me' : 'Flow field';
  return [
    { id: 'empty', label: 'No sketch', group: 'Sketch', status: { kind: 'empty' }, frame: null, name },
    { id: 'booting', label: 'Starting', group: 'Sketch', status: { kind: 'booting' }, frame: null, name },
    { id: 'paused', label: 'Paused on first frame', group: 'Sketch', status: { kind: 'paused' }, frame: SQUARE, name },
    { id: 'running', label: 'Playing', group: 'Sketch', status: { kind: 'running', fps: 60 }, frame: SQUARE, name },
    { id: 'refining', label: 'Paused, refining a change', group: 'Sketch', status: { kind: 'paused' }, frame: SQUARE, name, refining: true },
    {
      id: 'error-syntax',
      label: 'Syntax error',
      group: 'Problems',
      status: worst
        ? { kind: 'error', phase: 'load', name: 'SyntaxError', message: "Identifier 'particlesThatFollowTheNoiseFieldAndLeaveTrailsBehindThem' has already been declared" }
        : { kind: 'error', phase: 'load', name: 'SyntaxError', message: "Unexpected token '{'" },
      frame: null,
      name,
    },
    {
      id: 'error-library',
      label: 'Library missing',
      group: 'Problems',
      status: { kind: 'error', phase: 'load', name: 'Error', message: "Could not load p5@2.4.0/p5.min.js. Failed to execute 'importScripts' on 'WorkerGlobalScope': The script at 'http://localhost:5173/vendor/p5@2.4.0/p5.min.js' failed to load." },
      frame: null,
      name,
    },
    {
      id: 'error-setup',
      label: 'Error in setup()',
      group: 'Problems',
      status: worst
        ? { kind: 'error', phase: 'setup', name: 'TypeError', message: "Cannot read properties of undefined (reading 'loadPixelsFromTheOffscreenBufferBeforeTheFirstFrame')", line: 10482, column: 117 }
        : { kind: 'error', phase: 'setup', name: 'ReferenceError', message: 'undefinedThing is not defined', line: 3, column: 3 },
      frame: null,
      name,
    },
    {
      id: 'error-draw',
      label: 'Error in draw(), last frame kept',
      group: 'Problems',
      status: worst
        ? { kind: 'error', phase: 'draw', name: 'RangeError', message: 'Maximum call stack size exceeded\n    at branch (sketch.js:41:7)\n    at branch (sketch.js:44:5)', line: 41, column: 7 }
        : { kind: 'error', phase: 'draw', name: 'ReferenceError', message: 'nope is not defined', line: 3, column: 23 },
      frame: SQUARE,
      name,
    },
    { id: 'hung-setup', label: 'Stopped while starting', group: 'Problems', status: { kind: 'hung', phase: 'setup', afterMs: 10_000 }, frame: null, name },
    { id: 'hung-draw', label: 'Stopped while playing', group: 'Problems', status: { kind: 'hung', phase: 'draw', afterMs: 5_000 }, frame: SQUARE, name },
    { id: 'portrait', label: 'Portrait 1080 × 1920', group: 'Artboard', status: { kind: 'paused' }, frame: { w: 1080, h: 1920 }, name },
    { id: 'tiny', label: worst ? 'Tiny 1 × 1' : 'Small 64 × 64', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 1, h: 1 } : { w: 64, h: 64 }, name },
    { id: 'panorama', label: worst ? 'Strip 8192 × 256' : 'Wide 3840 × 1080', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 8192, h: 256 } : { w: 3840, h: 1080 }, name },
    { id: 'tall', label: worst ? 'Column 256 × 8192' : 'Tall 1080 × 3840', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 256, h: 8192 } : { w: 1080, h: 3840 }, name },
  ];
}

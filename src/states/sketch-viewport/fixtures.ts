// Fixtures for the SketchViewport workbench. Every state the component's code branches on, fed
// through its real props (status, frames, name). Two datasets: demo (typical) and worst (break-ui).
import type { FrameListener, FrameSource, SketchStatus } from '@/lib/sketch-types';

export type DataSet = 'demo' | 'worst';

export interface ViewportState {
  id: string;
  label: string;
  group: 'Sketch' | 'Problems' | 'Artboard' | 'Camera' | 'Display' | 'View' | 'Present' | 'Compare';
  status: SketchStatus;
  /** Canvas size of the mock frame; null renders no picture (nothing has drawn yet). */
  frame: { w: number; h: number } | null;
  name: string;
  /** A paused change shown at once while the exact frame is replayed behind it. */
  refining?: boolean;
  /** Camera states: the artboard (default 1080²), the zoom (default: fitted), layer count and offset. */
  artboard?: { width: number; height: number };
  zoom?: number;
  layers?: number;
  /** Moves the (only) layer this far right of the artboard, in artboard pixels. */
  offsetX?: number;
  /** Saves under this view key; 'corrupt' first writes a broken camera there, which must fall back to fit. */
  viewKey?: string;
  /** The picture: the default waves, 1 px lines every 3 px, a pixel pattern, or waves on transparency. */
  pattern?: Pattern;
  /** View menu options saved for this state before it opens. */
  view?: Record<string, unknown>;
  /** Present mode shown inside the page: idle (cursor and transport hidden) or the pointer just moved. */
  present?: 'idle' | 'moved';
  /** Snapshots taken as the picture shows, then split at a fraction or held. */
  compare?: { take: number; split?: number; hold?: boolean; otherSize?: boolean };
  /** The artboard label's name (the project's), when not the default. */
  projectName?: string;
}

export type Pattern = 'waves' | 'lines' | 'pixels' | 'transparent';

/** A still picture from a "sketch": draws once, delivered on subscribe, never resolves further. */
export function mockFrames(w: number, h: number, pattern: Pattern = 'waves'): FrameSource {
  return {
    subscribe(listener: FrameListener) {
      let live = true;
      const c = new OffscreenCanvas(w, h);
      const ctx = c.getContext('2d');
      if (ctx) draw(ctx, w, h, pattern);
      void createImageBitmap(c).then(bmp => (live ? listener(bmp, { frame: 0, timeMs: 0, width: w, height: h }) : bmp.close()));
      return () => {
        live = false;
      };
    },
  };
}

function draw(ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, pattern: Pattern) {
  if (pattern === 'lines' || pattern === 'pixels') {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = pattern === 'lines' ? (x % 3 === 0 || y % 3 === 0 ? 245 : 7) : ((x * 7 + y * 13) % 5) * 60;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
    return;
  }
  // Waves; on 'transparent' nothing fills behind them, so the checkerboard shows through.
  if (pattern === 'waves') {
    ctx.fillStyle = '#070707';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.strokeStyle = 'rgba(245,245,245,0.35)';
  ctx.lineWidth = pattern === 'transparent' ? 6 : 1;
  const step = Math.max(4, Math.round(Math.min(w, h) / 24));
  for (let y = step; y < h; y += step) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 4) ctx.lineTo(x, y + Math.sin(x * 0.01 + y * 0.03) * step * 0.4);
    ctx.stroke();
  }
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
    {
      id: 'error-long',
      label: 'Three-line error over the canvas',
      group: 'Problems',
      status: { kind: 'error', phase: 'draw', name: 'TypeError', message: "Cannot read properties of undefined (reading 'x')\n    at Particle.update (sketch.js:88:21)\n    at draw (sketch.js:142:9)", line: 88, column: 21 },
      frame: SQUARE,
      name,
    },
    { id: 'hung-setup', label: 'Stopped while starting', group: 'Problems', status: { kind: 'hung', phase: 'setup', afterMs: 10_000 }, frame: null, name },
    { id: 'hung-draw', label: 'Stopped while playing', group: 'Problems', status: { kind: 'hung', phase: 'draw', afterMs: 5_000 }, frame: SQUARE, name },
    { id: 'portrait', label: 'Portrait 1080 × 1920', group: 'Artboard', status: { kind: 'paused' }, frame: { w: 1080, h: 1920 }, name },
    { id: 'tiny', label: worst ? 'Tiny 1 × 1' : 'Small 64 × 64', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 1, h: 1 } : { w: 64, h: 64 }, name },
    { id: 'panorama', label: worst ? 'Strip 8192 × 256' : 'Wide 3840 × 1080', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 8192, h: 256 } : { w: 3840, h: 1080 }, name },
    { id: 'tall', label: worst ? 'Column 256 × 8192' : 'Tall 1080 × 3840', group: 'Artboard', status: { kind: 'paused' }, frame: worst ? { w: 256, h: 8192 } : { w: 1080, h: 3840 }, name },
    { id: 'cam-1px', label: 'Artboard 1 × 1', group: 'Camera', status: { kind: 'paused' }, frame: { w: 64, h: 64 }, name, artboard: { width: 1, height: 1 } },
    { id: 'cam-huge', label: 'Artboard 16384²', group: 'Camera', status: { kind: 'paused' }, frame: { w: 2048, h: 2048 }, name, artboard: { width: 16384, height: 16384 } },
    { id: 'cam-50', label: '50 layers', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, layers: 50 },
    { id: 'cam-far', label: 'Layer 100,000 px off the artboard', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, offsetX: 100_000 },
    { id: 'art-long-name', label: 'Project name of 200 characters', group: 'Artboard', status: { kind: 'paused' }, frame: SQUARE, name, projectName: 'Flow field study for the gallery wall, final version with trails, glow and the warm palette, approved after the third review, exported at 4K and printed on cotton rag paper for the spring show'.slice(0, 200) },
    { id: 'cam-1', label: 'Zoom 1%', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, zoom: 0.01 },
    { id: 'cam-100', label: 'Zoom 100%', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, zoom: 1 },
    { id: 'cam-6400', label: 'Zoom 6400%', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, zoom: 64 },
    { id: 'cam-corrupt', label: 'Saved camera corrupt (fits)', group: 'Camera', status: { kind: 'paused' }, frame: SQUARE, name, viewKey: 'states-corrupt' },
    { id: 'q-lines', label: '1 px lines at 33% (mipmaps)', group: 'Display', status: { kind: 'paused' }, frame: SQUARE, name, zoom: 1 / 3, pattern: 'lines' },
    { id: 'q-pixels', label: 'Pixels at 800% (sharp)', group: 'Display', status: { kind: 'paused' }, frame: SQUARE, name, zoom: 8, pattern: 'pixels' },
    { id: 'q-transparent', label: 'Transparent background', group: 'Display', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'transparent' },
    { id: 'v-dim', label: 'Dim, layer past the edge', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, offsetX: 700, zoom: 0.3, view: { outside: 'dim' } },
    { id: 'v-clip', label: 'Clip, layer past the edge', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, offsetX: 700, zoom: 0.3, view: { outside: 'clip' } },
    { id: 'v-grey', label: 'Grey ground', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'transparent', view: { ground: 'grey' } },
    { id: 'v-light', label: 'Light ground', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'transparent', view: { ground: 'light' } },
    { id: 'v-nocheck', label: 'Checkerboard off', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'transparent', view: { checkerboard: false } },
    { id: 'p-entering', label: 'Entering (still starting)', group: 'Present', status: { kind: 'booting' }, frame: null, name, present: 'moved' },
    { id: 'p-idle', label: 'Idle: no cursor, no transport', group: 'Present', status: { kind: 'paused' }, frame: SQUARE, name, present: 'idle', offsetX: worst ? 700 : 0, view: worst ? { outside: 'dim', hud: true } : undefined },
    { id: 'p-moved', label: 'Pointer moved: transport', group: 'Present', status: { kind: 'running', fps: 60 }, frame: SQUARE, name, present: 'moved', refining: worst },
    { id: 'p-tiny', label: '1 × 1 artboard', group: 'Present', status: { kind: 'paused' }, frame: { w: 1, h: 1 }, name, present: 'moved', artboard: { width: 1, height: 1 } },
    { id: 'p-huge', label: '16384 × 16384 artboard', group: 'Present', status: { kind: 'paused' }, frame: SQUARE, name, present: 'moved', artboard: { width: 16384, height: 16384 } },
    { id: 'c-none', label: 'No snapshots', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, compare: { take: 0 } },
    { id: 'c-one', label: 'One, held (F5)', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'pixels', compare: { take: 1, hold: true } },
    { id: 'c-full', label: '8 (ring full), split 50%', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, compare: { take: worst ? 12 : 8, split: 0.5 } },
    { id: 'c-split-0', label: 'Split at 0%', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, compare: { take: 1, split: 0 } },
    { id: 'c-split-100', label: 'Split at 100%', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, compare: { take: 1, split: 1 } },
    { id: 'c-huge', label: '16384² (capped at 4096)', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, artboard: { width: 16384, height: 16384 }, compare: { take: 1, split: 0.5 } },
    { id: 'c-other', label: 'Different size, held', group: 'Compare', status: { kind: 'paused' }, frame: SQUARE, name, compare: { take: 1, hold: true, otherSize: true } },
    { id: 'v-light-dim', label: 'Light ground, Dim, no checks', group: 'View', status: { kind: 'paused' }, frame: SQUARE, name, pattern: 'transparent', offsetX: 700, zoom: 0.3, view: { ground: 'light', outside: 'dim', checkerboard: false } },
  ];
}

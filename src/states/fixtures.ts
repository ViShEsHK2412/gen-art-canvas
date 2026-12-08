// Product-shaped document fixtures for the Phase 1 workbenches. Built through the real document code
// (layerFromPreset, analyzeSketch), so every layer is one the app could actually hold.
import { layerFromPreset, type Layer } from '@/lib/document';
import { analyzeSketch, mergeValues } from '@/lib/params';
import { BLANK, PRESETS, type Preset } from '@/lib/presets';
import type { SketchStatus } from '@/lib/sketch-types';
import type { DataSet } from './workbench';

export function layer(preset: Preset, patch: Partial<Layer> = {}, others: Layer[] = []): Layer {
  return { ...layerFromPreset(preset, others, 4127), ...patch };
}

/** A layer whose code is the given text (params re-read from it). */
export function layerWithCode(name: string, code: string, patch: Partial<Layer> = {}): Layer {
  const a = analyzeSketch(code);
  if (!a.ok) throw new Error(`fixture ${name}: ${a.problem.message}`);
  const base = layer(BLANK.p5);
  return { ...base, name, code, draft: code, runnable: a.runnable, params: a.params, values: mergeValues(a.params, {}), ...patch };
}

export const NAMES: Record<DataSet, string[]> = {
  demo: ['Flow field', 'Orbits', 'Noise grid', 'Waves'],
  worst: [
    'flow-field-study-final-final-v12-with-trails-and-glow-approved',
    'Ł',
    'Ölçek ağı — Đặng Thị Ngọc Hân',
    'شبكة الضوضاء',
    '🦊 Fox trails',
    'Rings, very long name that keeps going until it has to truncate somewhere',
  ],
};

export function stack(data: DataSet, count?: number): Layer[] {
  const names = NAMES[data];
  const n = count ?? names.length;
  const out: Layer[] = [];
  for (let i = 0; i < n; i++) out.push(layer(PRESETS[i % PRESETS.length]!, { name: names[i % names.length]! + (count && count > names.length ? ` ${i + 1}` : '') }, out));
  return out;
}

export const ERROR_STATUS: SketchStatus = { kind: 'error', phase: 'draw', name: 'ReferenceError', message: 'nope is not defined', line: 29, column: 3 };
export const WORST_ERROR_STATUS: SketchStatus = {
  kind: 'error',
  phase: 'draw',
  name: 'TypeError',
  message: "Cannot read properties of undefined (reading 'particlesThatFollowTheNoiseFieldAndLeaveTrailsBehindThemForever')\n    at draw (sketch.js:10482:117)",
  line: 10482,
  column: 117,
};

/** Params at the edges: huge ranges, a min equal to max, a tiny step, long labels and options. */
export const WORST_PARAMS_CODE = `export const params = {
  particleCountForTheWholeFieldIncludingOffscreenOnes: { value: 1250000, min: 0, max: 5000000, step: 1 },
  negative: { value: -273.15, min: -1000000000, max: 1000000000, step: 0.01 },
  fixed: { value: 4, min: 4, max: 4 },
  tiny: { value: 0.0001, min: 0, max: 0.001, step: 0.0001 },
  unbounded: 12345678.9,
  mode: { value: 'Benachrichtigungseinstellungen', options: ['Benachrichtigungseinstellungen', 'Paramètres de confidentialité et de sécurité', 'x'] },
  caption: 'A 2,000-character caption is still one line in a text field, so it scrolls inside the field',
  short: '#fff',
  enabled: false,
};
function draw() {}
`;

export function manyParamsCode(n: number): string {
  const lines = Array.from({ length: n }, (_, i) => `  p${i + 1}: { value: ${i}, min: 0, max: ${n}, label: 'Parameter ${i + 1}' },`);
  return `export const params = {\n${lines.join('\n')}\n};\nfunction draw() {}\n`;
}

export function longFile(lines: number): string {
  const body = Array.from({ length: lines }, (_, i) => `  line(${i}, 0, ${i}, height); // ${'stroke '.repeat(i % 7)}`);
  return `export const params = { size: 200 };\n\nfunction setup() {\n  createCanvas(1080, 1080);\n}\n\nfunction draw() {\n  background(7);\n  stroke(245);\n${body.join('\n')}\n}\n`;
}

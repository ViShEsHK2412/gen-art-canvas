// oxlint-disable-next-line import/default -- Vite's ?raw import is the file's text
import geoTypes from '@/geo/geo.d.ts?raw';
import type { CodeCompletion } from '@/design-system/components/code-editor';
import type { Runtime } from '@/lib/presets';

/** geo's members, read from its type file so the list never falls behind the library. */
function geoMembers(): CodeCompletion[] {
  const body = /export interface Geo \{([\s\S]*?)\n\}/.exec(geoTypes)?.[1] ?? '';
  const out: CodeCompletion[] = [];
  for (const m of body.matchAll(/^ {2}(\w+)(\(.*\))?:\s*(.+);\r?$/gm)) {
    const [, name, args, ret] = m;
    out.push(args ? { label: `geo.${name}`, detail: `${args} → ${ret}`, type: 'function' } : { label: `geo.${name}`, detail: ret, type: 'constant' });
  }
  return out;
}

const GEO: CodeCompletion[] = [{ label: 'geo', info: 'Geometry: shapes, grids, noise, booleans, hatching. Type geo. to see it all.', type: 'namespace' }, ...geoMembers()];

/** What a Code node's code can use besides geo. */
const CODE_NODE: CodeCompletion[] = [
  { label: 'run', detail: '(inputs, { t, frame, width, height })', info: 'The function the node calls. Return { shapes } or the outputs you declared.', type: 'function' },
  { label: 'inputs', info: 'Declare wired inputs: export const inputs = { shapes: "shapes" }.', type: 'variable' },
  { label: 'outputs', info: 'Declare outputs: export const outputs = { shapes: "shapes" }.', type: 'variable' },
  { label: 'params', info: 'Declare sliders: export const params = { count: { value: 8, min: 1, max: 40 } }.', type: 'variable' },
  { label: 'shape', detail: '(path, closed = true)', info: 'Makes a shape from a list of points.', type: 'function' },
  { label: 'each', detail: '(shapes, (path, shape) => path)', info: 'Changes every shape\'s path, keeping its other fields.', type: 'function' },
  { label: 'flat', detail: '(shapes, shape => paths)', info: 'Turns each shape into any number of shapes.', type: 'function' },
  { label: 'allPoints', detail: '(shapes)', info: 'Every point of every shape, as one list.', type: 'function' },
  { label: 'box', detail: '({ x, y, width, height })', info: 'A box as [x0, y0, x1, y1].', type: 'function' },
  { label: 'DEG', detail: 'π / 180', info: 'Multiply degrees by DEG for radians.', type: 'constant' },
  { label: 'MATH', info: 'The Math node\'s operations: MATH.add(a, b), MATH.modulo(a, b) and the rest.', type: 'namespace' },
  { label: 'W', detail: 'number', info: 'The canvas width.', type: 'constant' },
  { label: 'H', detail: 'number', info: 'The canvas height.', type: 'constant' },
  { label: 't', detail: 'seconds', type: 'variable' },
  { label: 'frame', detail: 'number', type: 'variable' },
];

/** The arguments a canvas or Pixi sketch's draw() receives. */
const DRAW_ARGS: CodeCompletion[] = [
  { label: 'ctx', info: 'The 2D canvas context.', type: 'variable' },
  { label: 't', detail: 'seconds', info: 'Time since the start, in seconds.', type: 'variable' },
  { label: 'frame', detail: 'number', type: 'variable' },
  { label: 'width', detail: 'number', type: 'variable' },
  { label: 'height', detail: 'number', type: 'variable' },
  { label: 'params', info: 'The layer\'s slider values, by key.', type: 'variable' },
  { label: 'nodes', info: 'The node engine, in a node layer\'s code.', type: 'namespace' },
];

const fn = (label: string, detail: string): CodeCompletion => ({ label, detail, type: 'function' });

/** The p5 functions most sketches reach for. JavaScript's own completion adds the names in the file. */
const P5: CodeCompletion[] = [
  fn('setup', '()'), fn('draw', '()'), fn('createCanvas', '(w, h, renderer?)'), fn('background', '(gray | r, g, b, a?)'),
  fn('fill', '(gray | r, g, b, a?)'), fn('noFill', '()'), fn('stroke', '(gray | r, g, b, a?)'), fn('noStroke', '()'), fn('strokeWeight', '(w)'),
  fn('point', '(x, y)'), fn('line', '(x1, y1, x2, y2)'), fn('rect', '(x, y, w, h)'), fn('square', '(x, y, s)'), fn('ellipse', '(x, y, w, h?)'), fn('circle', '(x, y, d)'),
  fn('arc', '(x, y, w, h, start, stop)'), fn('triangle', '(x1, y1, x2, y2, x3, y3)'), fn('quad', '(x1, y1, … x4, y4)'),
  fn('beginShape', '(kind?)'), fn('vertex', '(x, y)'), fn('curveVertex', '(x, y)'), fn('bezierVertex', '(x2, y2, x3, y3, x4, y4)'), fn('endShape', '(CLOSE?)'),
  fn('push', '()'), fn('pop', '()'), fn('translate', '(x, y)'), fn('rotate', '(angle)'), fn('scale', '(s, sy?)'),
  fn('random', '(min?, max?)'), fn('randomSeed', '(seed)'), fn('noise', '(x, y?, z?)'), fn('noiseSeed', '(seed)'), fn('noiseDetail', '(octaves, falloff)'),
  fn('map', '(v, a1, a2, b1, b2, clamp?)'), fn('lerp', '(a, b, t)'), fn('constrain', '(v, lo, hi)'), fn('dist', '(x1, y1, x2, y2)'),
  fn('sin', '(a)'), fn('cos', '(a)'), fn('atan2', '(y, x)'), fn('radians', '(deg)'), fn('degrees', '(rad)'),
  fn('color', '(…)'), fn('lerpColor', '(c1, c2, t)'), fn('colorMode', '(RGB | HSB, max?)'), fn('blendMode', '(mode)'),
  fn('createVector', '(x, y, z?)'), fn('text', '(s, x, y)'), fn('textSize', '(size)'), fn('textAlign', '(h, v?)'),
  fn('frameRate', '(fps?)'), fn('noLoop', '()'), fn('loop', '()'), fn('pixelDensity', '(d?)'),
  ...['width', 'height', 'frameCount', 'mouseX', 'mouseY', 'params'].map(label => ({ label, type: 'variable' as const })),
  ...['PI', 'TWO_PI', 'HALF_PI', 'TAU', 'CLOSE', 'HSB', 'RGB', 'CENTER', 'CORNER', 'ADD', 'MULTIPLY', 'SCREEN', 'BLEND'].map(label => ({ label, type: 'constant' as const })),
];

const BY_RUNTIME: Record<Runtime, readonly CodeCompletion[]> = {
  p5: [...P5, ...GEO],
  canvas: [...DRAW_ARGS, ...GEO],
  pixi: [{ label: 'app', type: 'variable' }, { label: 'PIXI', type: 'namespace' }, ...DRAW_ARGS, ...GEO],
};

/** Names to offer in a layer's code. */
export const sketchCompletions = (runtime: Runtime): readonly CodeCompletion[] => BY_RUNTIME[runtime] ?? GEO;

/** Names to offer in a Code node. */
export const codeNodeCompletions: readonly CodeCompletion[] = [...CODE_NODE, ...GEO];

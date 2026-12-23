import { GEO_PRESETS } from './geo-presets';
import { detectLibraries, libraryById, libraryFits } from './libraries';
/** Starting points for a new layer. Presets are the no-code path: add one, then shape it with sliders. */
export type Runtime = 'p5' | 'canvas' | 'pixi';
/** How each runtime is named in the interface. */
export const RUNTIME_LABEL: Record<Runtime, string> = { p5: 'p5', canvas: 'Canvas 2D', pixi: 'PixiJS' };
/**
 * The library a p5 layer runs on: p5 2.x, p5 1.x (most sketches pasted from OpenProcessing and older
 * tutorials), or q5, a faster rewrite of the p5 API whose noise() and a few details differ.
 */
export type P5Major = '1' | '2' | 'q5';

export interface Preset {
  id: string;
  name: string;
  runtime: Runtime;
  /** Defaults to 2 (current p5). */
  p5?: P5Major;
  /** Add-on library ids the code needs (src/lib/libraries.json). */
  libraries?: string[];
  /** One line shown under the name when choosing. */
  description: string;
  code: string;
}

/** The seed of the starter project and of preset thumbnails: a preset added as picked looks like its card. */
export const PRESET_SEED = 4127;

/** Groups by look, in the order the preset picker shows them. */
export const CATEGORIES = ['Flow', 'Geometry', 'Growth', 'Cellular', 'Particles', 'Line', 'Loops'] as const;
export type Category = (typeof CATEGORIES)[number];

/** A preset in the catalogue: the picker groups, searches and explains it with these. */
export interface CatalogueEntry extends Preset {
  category: Category;
  /** Words the picker's search matches, besides the name. */
  tags: string[];
  /** "Shows: …", what the preset demonstrates. */
  shows: string;
  /** "Try this next: …", one thing to change first. */
  next: string;
  /** On a shelf instead of in the gallery: 'library' for the Library examples (Matter, Planck, Pixi). */
  shelf?: 'library';
}

type Meta = Omit<CatalogueEntry, keyof Preset>;

/** Catalogue data per preset id, in gallery order within each category. */
const META: Record<string, Meta> = {
  'geo-flow-lines': { category: 'Flow', tags: ['streamlines', 'noise', 'lines', 'field', 'particles', 'jobard-lefer'], shows: 'Evenly spaced streamlines through a noise field, coloured by direction.', next: 'Slide toward Chaos for curls, then switch Style to particles and play.' },
  'noise-grid': { category: 'Flow', tags: ['noise', 'grid', 'angles'], shows: 'A grid of shapes turned, sized and coloured by a noise field.', next: 'Raise Rotation, then try each Shape.' },
  'geo-subdivision': { category: 'Geometry', tags: ['grid', 'recursive', 'rectangles', 'mondrian', 'bauhaus'], shows: 'A square split again and again, filled from the palette with one rare accent.', next: 'Raise Split bias for uneven thirds, then switch Style to Bauhaus.' },
  'geo-voronoi-cells': { category: 'Geometry', tags: ['voronoi', 'cells', 'relax', 'lloyd', 'stained glass'], shows: 'Relaxed Voronoi cells as stained glass, with a few panes catching the light.', next: 'Raise Relax to even the panes out, then widen the lead.' },
  'geo-offset-rings': { category: 'Geometry', tags: ['offset', 'rings', 'blobs', 'contour', 'riso'], shows: 'Blobs gathered on the thirds, repeated inward as rings, every other one dashed.', next: 'Raise Rings and lower Spacing, then turn on March the dashes and play.' },
  'geo-stipple': { category: 'Geometry', tags: ['dots', 'poisson', 'stipple', 'points'], shows: 'Dots spread evenly with Poisson-disc sampling.', next: 'Lower the spacing until the dots form a texture.' },
  'geo-lsystem': { category: 'Growth', tags: ['plant', 'l-system', 'branches', 'tree', 'fern', 'wind'], shows: 'A named plant grown from a rewriting rule, swaying in the wind.', next: 'Try each Species, then raise Depth and Wind and play.' },
  'geo-life': { category: 'Cellular', tags: ['life', 'conway', 'cells', 'automaton', 'highlife', 'brain'], shows: 'Life and three of its relatives, cells coloured by how long they have lived.', next: "Switch Rule to Brian's Brain and play, then lower Density." },
  'geo-boids': { category: 'Particles', tags: ['flocking', 'boids', 'birds', 'simulation'], shows: 'Birds flocking with three simple rules, coloured by heading.', next: 'Raise Cohesion, then lower Separation.' },
  'geo-attractor': { category: 'Particles', tags: ['attractor', 'clifford', 'de jong', 'chaos', 'density', 'glow'], shows: 'A million jumps of one point, brightest where it lands most often.', next: 'Nudge a and b, then roll the seed for new c and d.' },
  'pencil-study': { category: 'Line', tags: ['pencil', 'hatching', 'sketch', 'drawing', 'still life', 'rough'], shows: 'A small still life drawn in pencil, shaded away from the light.', next: 'Change Objects and the pencil, then turn on Rough mode.' },
  'geo-joy': { category: 'Loops', tags: ['ridges', 'lines', 'joy division', 'pulsar', 'noise', 'bands', 'loop'], shows: 'Stacked ridge lines with noise peaks, each hiding the ones behind it.', next: 'Raise Peak and Chaos and play, then switch Style to bands.' },
  'geo-contours': { category: 'Line', tags: ['contours', 'topographic', 'marching squares', 'bands', 'map'], shows: 'A topographic map: filled bands with a heavier line every fifth level.', next: 'Lower Levels for broad bands, then turn on Drift and play.' },
  'falling-bodies': { category: 'Particles', tags: ['physics', 'matter', 'gravity', 'pile'], shows: 'Matter.js physics: bodies dropping into a pile.', next: 'Raise Bounce, then lower Gravity.', shelf: 'library' },
  'swinging-chains': { category: 'Particles', tags: ['physics', 'planck', 'box2d', 'chains'], shows: 'Planck.js (Box2D) physics: chains swinging from pins.', next: 'Change the start angle, then the gravity.', shelf: 'library' },
  'pixi-swarm': { category: 'Particles', tags: ['pixi', 'gpu', 'particles', 'swarm'], shows: 'PixiJS on the GPU: tens of thousands of particles.', next: 'Raise Count until the frame rate drops.', shelf: 'library' },
};

const SKETCH_PRESETS: readonly Preset[] = [
  {
    id: 'falling-bodies',
    name: 'Falling bodies',
    runtime: 'p5',
    libraries: ['matter'],
    description: 'Circles and boxes dropping into a pile, with Matter.js physics.',
    code: `export const params = {
  bodies: { value: 160, min: 10, max: 400, step: 10 },
  size: { value: 26, min: 6, max: 60 },
  gravity: { value: 1, min: 0, max: 3, step: 0.05 },
  bounce: { value: 0.3, min: 0, max: 0.95, step: 0.05 },
  every: { value: 4, min: 1, max: 30, label: 'Drop every (frames)' },
  fill: '#f5f5f5',
};

let engine;
let dropped = 0;
// The pile is rebuilt from the layer's seed whenever a setting changes, then stepped to the frame
// shown: the same settings, seed and frame always give the same pile, however it was reached.
let built = '';
let stepped = 0;

function drop(y) {
  const s = params.size * geo.rand(0.6, 1.4);
  const x = geo.rand(s, width - s);
  const opts = { restitution: params.bounce, friction: 0.1 };
  const body = geo.rand() < 0.5 ? Matter.Bodies.circle(x, y, s / 2, opts) : Matter.Bodies.rectangle(x, y, s, s, { ...opts, angle: geo.rand(TWO_PI) });
  Matter.Composite.add(engine.world, body);
  dropped++;
}

function buildPile() {
  engine = Matter.Engine.create();
  dropped = 0;
  const wall = { isStatic: true };
  Matter.Composite.add(engine.world, [
    Matter.Bodies.rectangle(width / 2, height + 40, width, 80, wall),
    Matter.Bodies.rectangle(-40, height / 2, 80, height * 2, wall),
    Matter.Bodies.rectangle(width + 40, height / 2, 80, height * 2, wall),
  ]);
  // The first few are already in the air, so frame 0 shows something.
  geo.withSeed(geo.seed, () => {
    for (let i = 0; i < min(24, params.bodies); i++) drop(geo.rand(height * 0.05, height * 0.6));
  });
}

function setup() {
  createCanvas(1080, 1080);
}

function draw() {
  const key = [params.bodies, params.size, params.gravity, params.bounce, params.every, geo.seed].join();
  // frameCount is frame + 1 in every draw (p5 counts before it draws), so frame 0 is one step in.
  const target = frameCount;
  if (key !== built || target < stepped) {
    buildPile();
    built = key;
    stepped = 0;
  }
  while (stepped < target) {
    stepped++;
    engine.gravity.y = params.gravity;
    if (dropped < params.bodies && stepped % params.every === 0) geo.withSeed(geo.seed * 31 + stepped, () => drop(-params.size));
    // A fixed step, so the same frame always shows the same pile.
    Matter.Engine.update(engine, 1000 / 60);
    geo.working(); // a new setting replays every step to the frame
  }

  background(7);
  noStroke();
  fill(params.fill);
  for (const b of Matter.Composite.allBodies(engine.world)) {
    if (b.isStatic) continue;
    beginShape();
    for (const v of b.vertices) vertex(v.x, v.y);
    endShape(CLOSE);
  }
}
`,
  },
  {
    id: 'swinging-chains',
    name: 'Swinging chains',
    runtime: 'canvas',
    libraries: ['planck'],
    description: 'Chains of links that fall from the side and swing, with Planck.js (Box2D) physics.',
    code: `export const params = {
  chains: { value: 5, min: 1, max: 12 },
  links: { value: 22, min: 4, max: 60 },
  length: { value: 22, min: 6, max: 40, label: 'Link length' },
  start: { value: 70, min: 0, max: 90, label: 'Start angle' },
  gravity: { value: 10, min: 0, max: 40, step: 0.5 },
  width: { value: 3, min: 1, max: 12, label: 'Line width', more: true },
  color: '#f5f5f5',
};

const SCALE = 30; // pixels per metre
let world = null;
let chains = [];
let built = '';
let stepped = -1;

function build(p, width, height) {
  world = new planck.World({ gravity: new planck.Vec2(0, p.gravity) });
  chains = [];
  const len = p.length / SCALE;
  const a = (p.start * Math.PI) / 180;
  for (let c = 0; c < p.chains; c++) {
    const anchor = new planck.Vec2((width * (c + 1)) / (p.chains + 1) / SCALE, (height * 0.12) / SCALE);
    const dir = new planck.Vec2(Math.sin(a) * (c % 2 ? -1 : 1), Math.cos(a));
    const pin = world.createBody({ position: anchor });
    let prev = pin;
    const links = [];
    for (let i = 0; i < p.links; i++) {
      const mid = new planck.Vec2(anchor.x + dir.x * len * (i + 0.5), anchor.y + dir.y * len * (i + 0.5));
      const body = world.createBody({ type: 'dynamic', position: mid, angle: Math.atan2(dir.y, dir.x), linearDamping: 0.05, angularDamping: 0.2 });
      body.createFixture(new planck.Box(len / 2, 0.06), { density: i === p.links - 1 ? 4 : 1, filterGroupIndex: -1 });
      const joint = new planck.Vec2(anchor.x + dir.x * len * i, anchor.y + dir.y * len * i);
      world.createJoint(new planck.RevoluteJoint({}, prev, body, joint));
      links.push(body);
      prev = body;
    }
    chains.push({ anchor, links });
  }
}

export function draw({ ctx, width, height, params: p, frame }) {
  // Rebuilt whenever a setting changes, then stepped to the frame shown (a fixed step): the same
  // settings and frame always give the same chains, however the frame was reached.
  const key = [p.chains, p.links, p.length, p.start, p.gravity, width, height].join();
  if (key !== built || frame < stepped) {
    build(p, width, height);
    built = key;
    stepped = -1;
  }
  while (stepped < frame) {
    world.step(1 / 60, 8, 3);
    stepped++;
    geo.working(); // a new setting replays every step to the frame
  }

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = p.color;
  ctx.fillStyle = p.color;
  ctx.lineWidth = p.width;
  ctx.lineJoin = 'round';
  const half = p.length / SCALE / 2;
  for (const { anchor, links } of chains) {
    ctx.beginPath();
    ctx.moveTo(anchor.x * SCALE, anchor.y * SCALE);
    for (const b of links) {
      const end = b.getWorldPoint(new planck.Vec2(half, 0));
      ctx.lineTo(end.x * SCALE, end.y * SCALE);
    }
    ctx.stroke();
    const last = links[links.length - 1].getWorldPoint(new planck.Vec2(half, 0));
    ctx.beginPath();
    ctx.arc(last.x * SCALE, last.y * SCALE, p.width * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
`,
  },
  {
    id: 'pencil-study',
    name: 'Pencil study',
    runtime: 'p5',
    libraries: ['p5-brush'],
    description: 'A pencil still life: a few objects on a table, outlined and hatched with p5.brush, or roughly in Rough mode.',
    code: `export const params = {
  palette: { palette: 'gac/ink-on-paper' },
  objects: { value: 3, min: 1, max: 5, step: 1, label: 'Objects' },
  pencil: { value: '2B', options: ['2B', 'HB', '2H', 'cpencil', 'charcoal', 'pen', 'rotring'] },
  hatch: { value: 9, min: 4, max: 30, step: 1, label: 'Hatch' }, // spacing of the shading lines
  roughness: { value: 1, min: 0, max: 6, step: 0.1, label: 'Roughness' },
  rough: { value: false, label: 'Rough mode' },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

const W = 1080, H = 1080;
let drawn = '';

// Objects are profiles: the half-width at height u (0 at the base, 1 at the top), as a share of the
// object's width. \`rim\`: an opening drawn as an ellipse at the top. aspect: height over width.
const KINDS = {
  bottle: { aspect: [2.6, 3.4], rim: false, profile: u => (u < 0.55 ? 0.5 : u < 0.72 ? 0.5 - (u - 0.55) / 0.17 * 0.34 : 0.16) },
  jar: { aspect: [1.1, 1.5], rim: true, profile: u => (u < 0.82 ? 0.5 : u < 0.9 ? 0.5 - (u - 0.82) / 0.08 * 0.12 : 0.38) },
  vase: { aspect: [1.6, 2.2], rim: true, profile: u => 0.22 + 0.28 * Math.sin(Math.PI * (0.15 + u * 0.8)) },
  bowl: { aspect: [0.4, 0.5], rim: true, profile: u => 0.28 + 0.22 * Math.sqrt(u) },
  fruit: { aspect: [0.92, 1], rim: false, profile: u => Math.sqrt(Math.max(0, u * (1 - u))) },
  cup: { aspect: [0.8, 1], rim: true, profile: u => 0.4 + 0.1 * u },
};

/** The outline of an object standing at (x, base), w wide and h tall: up the right side, down the left. */
function outline(kind, x, base, w, h) {
  const right = [], n = 28;
  for (let i = 0; i <= n; i++) right.push([x + KINDS[kind].profile(i / n) * w, base - (i / n) * h]);
  return [...right, ...right.reverse().map(([px, py]) => [2 * x - px, py])];
}

/** The part of a polygon right of the vertical line at x0: the side away from the light. */
function rightOf(poly, x0) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ina = a[0] >= x0, inb = b[0] >= x0;
    if (ina) out.push(a);
    if (ina !== inb) out.push([x0, a[1] + ((x0 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])]);
  }
  return out;
}

const ellipse = (cx, cy, rx, ry, n = 40) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * geo.TAU) * rx, cy + Math.sin((i / n) * geo.TAU) * ry]);

/**
 * A seeded still life: the objects stand on a tabletop whose front sits on the lower third line, the
 * tallest object on a vertical third line. The table's back edge runs behind them, its front edge below.
 */
function compose(n, m) {
  const box = { x0: m, x1: W - m, y0: m, y1: H - m };
  const bh = box.y1 - box.y0;
  const table = box.y0 + bh * (2 / 3);
  const back = box.y0 + bh * 0.56, front = box.y0 + bh * 0.9;
  const room = table - box.y0;
  const names = Object.keys(KINDS);
  const kinds = [];
  // The focal object is a tall one; the rest are picked without repeats.
  kinds.push(geo.pick(['bottle', 'vase', 'jar']));
  while (kinds.length < n) {
    const k = geo.pick(names.filter(name => !kinds.includes(name)));
    kinds.push(k);
  }
  const objs = kinds.map((kind, i) => {
    const h = room * (i === 0 ? geo.rand(0.62, 0.78) : geo.rand(0.2, 0.42));
    const a = KINDS[kind].aspect;
    return { kind, h, w: h / geo.rand(a[0], a[1]), back: i % 2 === 1 };
  });
  // Laid out left to right with small gaps, the focal object near a third line.
  const order = [...objs.slice(1)];
  const left = order.splice(0, Math.floor(order.length / 2));
  const row = [...left, objs[0], ...order];
  const gap = (box.x1 - box.x0) * 0.03;
  let total = row.reduce((s, o) => s + o.w, 0) + gap * (row.length - 1);
  // Too wide: everything shrinks to fit.
  const fit = Math.min(1, ((box.x1 - box.x0) * 0.9) / total);
  for (const o of row) { o.w *= fit; o.h *= fit; }
  total *= fit;
  let x = 0;
  for (const o of row) { o.x = x + o.w / 2; x += o.w + gap; }
  const focalX = box.x0 + (box.x1 - box.x0) * (geo.rand() < 0.5 ? 1 / 3 : 2 / 3);
  const shift = Math.min(box.x1 - total, Math.max(box.x0, focalX - objs[0].x));
  for (const o of row) {
    o.x += shift;
    o.base = table + (o.back ? -bh * 0.03 : 0); // back objects stand a little further up the table
  }
  // The back edge, broken where the objects stand in front of it.
  const spans = row.map(o => [o.x - o.w / 2 - gap * 0.3, o.x + o.w / 2 + gap * 0.3]).sort((a, b) => a[0] - b[0]);
  const backEdge = [];
  let from = box.x0;
  for (const [a, b] of spans) {
    if (a - from > gap * 2) backEdge.push([[from, back], [a, back]]); // no stubs in the gaps between objects
    from = Math.max(from, b);
  }
  if (box.x1 - from > gap * 2) backEdge.push([[from, back], [box.x1, back]]);
  return { box, backEdge, front: [[box.x0, front], [box.x1, front]], objs: row.sort((a, b) => Number(b.back) - Number(a.back)) };
}

function setup() {
  createCanvas(W, H, WEBGL);
  angleMode(DEGREES);
  brush.scaleBrushes(2.5);
}

function draw() {
  // Brush strokes are slow, so the drawing is redone only when a parameter changes. It is a still.
  const key = JSON.stringify(params);
  if (key === drawn) return;
  drawn = key;
  const pal = params.palette;
  const m = params.margin * Math.min(W, H);
  const seed = Math.floor(geo.seed);
  randomSeed(seed);
  noiseSeed(seed);
  const scene = geo.withSeed(seed, () => compose(params.objects, m));
  const shapes = [];
  for (const o of scene.objs) {
    const body = outline(o.kind, o.x, o.base, o.w, o.h);
    const rimW = KINDS[o.kind].profile(1) * o.w;
    shapes.push({
      body,
      rim: KINDS[o.kind].rim ? ellipse(o.x, o.base - o.h, rimW, rimW * 0.22) : null,
      shade: rightOf(body, o.x + o.w * 0.08),
      // The cast shadow: light from the upper left throws it right, along the table.
      shadow: ellipse(o.x + o.w * 0.55, o.base, o.w * 0.75, Math.max(6, o.w * 0.1)).filter(([px]) => px > o.x).map(([px, py]) => [Math.min(px, scene.box.x1), py]),
    });
  }
  background(pal.background);
  const k = Math.min(W, H) / 1080;
  if (params.rough) roughStudy(pal, scene, shapes, k);
  else brushStudy(pal, scene, shapes, k);
}

/** The pencil drawing, with p5.brush. */
function brushStudy(pal, scene, shapes, k) {
  push();
  translate(-W / 2, -H / 2);
  if (params.roughness > 0) brush.wiggle(params.roughness);
  else brush.noField();
  // Shadows first: dense crossed hatching, no outline.
  brush.noStroke();
  brush.hatch(params.hatch * 0.6, 30, { rand: 0.15 });
  brush.hatchStyle(params.pencil, pal.ink, 1.5 * k);
  for (const s of shapes) if (s.shadow.length > 2) brush.polygon(s.shadow);
  // Shaded sides: hatching at the light's angle.
  brush.hatch(params.hatch, 50, { rand: 0.1 });
  for (const s of shapes) if (s.shade.length > 2) brush.polygon(s.shade);
  brush.noHatch();
  // Outlines, then the table: a heavier line across the margin box.
  brush.set(params.pencil, pal.ink, 2.5 * k);
  for (const s of shapes) {
    brush.polygon(s.body);
    if (s.rim) brush.polygon(s.rim);
  }
  for (const [[ax, ay], [bx, by]] of scene.backEdge) brush.line(ax, ay, bx, by);
  brush.set(params.pencil, pal.ink, 2.5 * 1.8 * k);
  brush.line(scene.front[0][0], scene.front[0][1], scene.front[1][0], scene.front[1][1]);
  pop();
}

/** Rough mode: the Sketchy shapes look, lines that wobble like a quick marker drawing. */
function roughStudy(pal, scene, shapes, k) {
  const r = params.roughness * 2;
  const lines = [];
  for (const s of shapes) {
    if (s.shadow.length > 2) for (const h of geo.hatch(s.shadow, params.hatch * 0.6, -0.5)) lines.push(...geo.rough(h, { roughness: r * 0.5, passes: 1 }));
    if (s.shade.length > 2) for (const h of geo.hatch(s.shade, params.hatch, -0.9)) lines.push(...geo.rough(h, { roughness: r * 0.5, passes: 1 }));
  }
  const outlines = [];
  for (const s of shapes) {
    outlines.push(...geo.rough(s.body, { roughness: r, passes: 2, closed: true }));
    if (s.rim) outlines.push(...geo.rough(s.rim, { roughness: r * 0.6, passes: 2, closed: true }));
  }
  for (const e of scene.backEdge) outlines.push(...geo.rough(e, { roughness: r, passes: 2 }));
  const table = geo.rough(scene.front, { roughness: r, passes: 2 });
  push();
  translate(-W / 2, -H / 2);
  noFill();
  stroke(pal.ink);
  const trace = (paths, weight) => {
    strokeWeight(weight);
    for (const p of paths) {
      beginShape();
      for (const [x, y] of p) vertex(x, y);
      endShape();
    }
  };
  trace(lines, 1.5 * k);
  trace(outlines, 2.5 * k);
  trace(table, 2.5 * 1.8 * k);
  pop();
}
`,
  },
  {
    id: 'noise-grid',
    name: 'Noise grid',
    runtime: 'p5',
    description: 'A grid of squares rotated by noise.',
    code: `export const params = {
  palette: { palette: 'chromotome/tundra3' },
  cell: { value: 45, min: 10, max: 160, label: 'Cell size' },
  amount: { value: 1, min: 0, max: 3, step: 0.05, label: 'Rotation' },
  shape: { value: 'square', options: ['square', 'circle', 'line'] },
  outline: true,
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

function setup() {
  createCanvas(1080, 1080);
  rectMode(CENTER);
}

function draw() {
  const pal = params.palette;
  const k = min(width, height) / 1080;
  const m = params.margin * min(width, height);
  background(pal.background);
  // The noise picks each cell's colour too: calm cells the ink, busy ones the accents.
  const colours = [pal.ink, ...pal.accents];
  const s = params.cell * k;
  const cols = max(1, floor((width - m * 2) / s)), rows = max(1, floor((height - m * 2) / s));
  const ox = (width - cols * s) / 2 + s / 2, oy = (height - rows * s) / 2 + s / 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = ox + i * s, y = oy + j * s;
      const n = noise(x * 0.004 / k, y * 0.004 / k, frameCount * 0.01);
      const c = colours[min(colours.length - 1, floor(n * n * colours.length * 1.6))];
      push();
      translate(x, y);
      rotate(n * TWO_PI * params.amount);
      if (params.outline) { stroke(c); noFill(); } else { noStroke(); fill(c); }
      strokeWeight((1.5 + n * 1.5) * k);
      const d = s * 0.8 * n;
      if (params.shape === 'circle') circle(0, 0, d);
      else if (params.shape === 'line') line(-d / 2, 0, d / 2, 0);
      else rect(0, 0, d, d);
      pop();
    }
  }
}
`,
  },
  {
    id: 'pixi-swarm',
    name: 'Swarm (Pixi)',
    runtime: 'pixi',
    description: 'PixiJS on the GPU: tens of thousands of particles circling a drifting centre.',
    code: `// PixiJS. setup() and draw() get the app, the PIXI namespace, time in seconds and your params.
export const params = {
  count: { value: 12000, min: 1000, max: 60000, step: 1000 },
  speed: { value: 1, min: 0, max: 4, step: 0.05 },
  spread: { value: 380, min: 40, max: 540 },
  dot: { value: 3, min: 1, max: 12, step: 0.5, label: 'Dot size' },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

// One dot texture for the whole run, scaled to the dot size: destroying a texture the particles
// still draw with would break the next render.
const R = 24;
let field, dots = [], texture, made = '';

export function setup({ app, PIXI }) {
  field = new PIXI.ParticleContainer({ dynamicProperties: { position: true, color: false } });
  app.stage.addChild(field);
  app.stage.blendMode = 'add';
  texture = app.renderer.generateTexture(new PIXI.Graphics().circle(0, 0, R).fill(0xffffff));
}

function build(PIXI, params) {
  field.removeParticles();
  dots = [];
  const s = params.dot / R;
  // From the layer's seed, so a rebuild at any frame gives the same swarm.
  geo.withSeed(geo.seed, () => {
    for (let i = 0; i < params.count; i++) {
      const p = new PIXI.Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: s, scaleY: s, tint: params.color, alpha: 0.35 });
      p.a = Math.random() * Math.PI * 2;
      p.r = Math.sqrt(Math.random());
      p.w = 0.3 + Math.random() * 0.7;
      field.addParticle(p);
      dots.push(p);
    }
  });
}

export function draw({ app, PIXI, t, width, height, params }) {
  const key = [params.count, params.dot, params.color, geo.seed].join();
  if (key !== made) {
    build(PIXI, params);
    made = key;
  }
  const cx = width / 2 + Math.sin(t * 0.3) * 80;
  const cy = height / 2 + Math.cos(t * 0.23) * 80;
  for (const p of dots) {
    const a = p.a + t * params.speed * p.w;
    const r = p.r * params.spread * (0.85 + 0.15 * Math.sin(t * 2 + p.a * 3));
    p.x = cx + Math.cos(a) * r;
    p.y = cy + Math.sin(a * 1.02) * r;
  }
}
`,
  },
];

const ORDER = Object.keys(META);
/** The catalogue: every preset with its metadata, grouped by category in the picker's order. Flow lines is first (the starter). */
export const PRESETS: readonly CatalogueEntry[] = [...SKETCH_PRESETS, ...GEO_PRESETS]
  .map(p => {
    const meta = META[p.id];
    if (!meta) throw new Error(`No catalogue entry for preset ${p.id}`);
    return { ...p, ...meta };
  })
  .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

/** The gallery: presets by look, each category in order, without the shelf. */
export function galleryGroups(): { category: Category; items: CatalogueEntry[] }[] {
  return CATEGORIES.map(category => ({ category, items: PRESETS.filter(p => p.category === category && !p.shelf) })).filter(g => g.items.length > 0);
}

/** The Library examples shelf: presets that show an add-on library more than a look. */
export function libraryShelf(): CatalogueEntry[] {
  return PRESETS.filter(p => p.shelf === 'library');
}

/**
 * Code pasted from the p5 editor or OpenProcessing. A sketch that exports draw({ ctx, ... }) is plain
 * Canvas 2D; anything else is p5. Pasted p5 defaults to 1.x, which most published sketches target.
 */
export function pastedPreset(code: string, p5: P5Major = '1'): Preset {
  const exportsDraw = /export\s+(?:(?:async\s+)?function\s+draw\s*\(\s*\{|const\s+draw\s*=\s*\(\s*\{)([^}]*)/.exec(code);
  const pixi = !!exportsDraw && (/\bapp\b|\bPIXI\b/.test(exportsDraw[1] ?? '') || /\bPIXI\./.test(code));
  const runtime: Runtime = pixi ? 'pixi' : exportsDraw ? 'canvas' : 'p5';
  // Libraries the code calls come with it, when this layer can load them.
  const libraries = detectLibraries(code).filter(id => libraryFits(libraryById(id)!, runtime, p5));
  return { id: 'pasted', name: 'Pasted sketch', runtime, p5, description: 'Code you pasted.', code, libraries };
}

export const BLANK: Record<Runtime, Preset> = {
  p5: {
    id: 'blank-p5',
    name: 'Untitled sketch',
    runtime: 'p5',
    description: 'An empty p5 sketch.',
    code: `export const params = {
  size: { value: 200, min: 10, max: 800 },
};

function setup() {
  createCanvas(1080, 1080);
}

function draw() {
  background(7);
  noStroke();
  fill(245);
  circle(width / 2, height / 2, params.size);
}
`,
  },
  pixi: {
    id: 'blank-pixi',
    name: 'Untitled Pixi',
    runtime: 'pixi',
    description: 'An empty PixiJS sketch.',
    code: `export const params = {
  size: { value: 200, min: 10, max: 800 },
};

export const size = [1080, 1080];

let dot;

export function setup({ app, PIXI }) {
  dot = new PIXI.Graphics();
  app.stage.addChild(dot);
}

export function draw({ t, width, height, params }) {
  dot.clear().circle(width / 2, height / 2, params.size / 2).fill(0xf5f5f5);
}
`,
  },
  canvas: {
    id: 'blank-canvas',
    name: 'Untitled canvas',
    runtime: 'canvas',
    description: 'An empty Canvas 2D sketch.',
    code: `export const params = {
  size: { value: 200, min: 10, max: 800 },
};

export const size = [1080, 1080];

export function draw({ ctx, t, width, height, params }) {
  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, params.size / 2, 0, Math.PI * 2);
  ctx.fill();
}
`,
  },
};

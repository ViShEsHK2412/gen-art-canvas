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

export const PRESETS: readonly Preset[] = [
  {
    id: 'flow-field',
    name: 'Flow field',
    runtime: 'p5',
    description: 'Particles follow a noise field and leave trails.',
    code: `export const params = {
  count: { value: 1800, min: 100, max: 6000, step: 100 },
  speed: { value: 2.2, min: 0.2, max: 8, step: 0.1 },
  noiseScale: { value: 0.0035, min: 0.0005, max: 0.02, step: 0.0005 },
  trail: { value: 14, min: 1, max: 80, label: 'Trail fade' },
  stroke: '#f5f5f5',
};

let particles = [];
// The trails build up on the canvas, so a frame is the whole run up to it. When a setting changes the
// run starts again from the layer's seed and is replayed to this frame; drawing the same frame again
// changes nothing. So the same settings, seed and frame always give the same picture.
let built = '';
let stepped = 0;

function setup() {
  createCanvas(1080, 1080);
}

function startTrails() {
  background(7);
  particles = geo.withSeed(geo.seed, () => Array.from({ length: params.count }, () => createVector(geo.rand(width), geo.rand(height))));
}

function moveParticles(f) {
  noStroke();
  fill(7, params.trail);
  rect(0, 0, width, height);
  const c = color(params.stroke);
  c.setAlpha(70);
  stroke(c);
  strokeWeight(1.2);
  geo.withSeed(geo.seed * 31 + f, () => {
    for (const p of particles) {
      const a = noise(p.x * params.noiseScale, p.y * params.noiseScale, f * 0.002) * TWO_PI * 2;
      const q = p.copy();
      p.add(cos(a) * params.speed, sin(a) * params.speed);
      line(q.x, q.y, p.x, p.y);
      if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) p.set(geo.rand(width), geo.rand(height));
    }
  });
}

function draw() {
  const key = [params.count, params.speed, params.noiseScale, params.trail, params.stroke, geo.seed].join();
  // frameCount is frame + 1 in every draw (p5 counts before it draws), so frame 0 is one step in.
  const target = frameCount;
  if (key !== built || target < stepped) {
    startTrails();
    built = key;
    stepped = 0;
  }
  while (stepped < target) moveParticles(++stepped);
}
`,
  },
  {
    id: 'orbits',
    name: 'Orbits',
    runtime: 'p5',
    description: 'Rings of points turning at different speeds.',
    code: `export const params = {
  rings: { value: 14, min: 1, max: 30 },
  spacing: { value: 34, min: 8, max: 80 },
  speed: { value: 1, min: 0, max: 5, step: 0.05 },
  dot: { value: 5, min: 1, max: 20, label: 'Dot size' },
  fill: '#f5f5f5',
};

function setup() {
  createCanvas(1080, 1080);
}

function draw() {
  background(7);
  translate(width / 2, height / 2);
  noStroke();
  for (let r = 1; r <= params.rings; r++) {
    const n = r * 9;
    const c = color(params.fill);
    c.setAlpha(60 + (r / params.rings) * 195);
    fill(c);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TWO_PI + frameCount * 0.004 * params.speed * (params.rings + 1 - r) * (r % 2 ? 1 : -1);
      circle(cos(a) * r * params.spacing, sin(a) * r * params.spacing, params.dot + (r % 3));
    }
  }
}
`,
  },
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
  width: { value: 3, min: 1, max: 12, label: 'Line width' },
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
    id: 'voronoi-drift',
    name: 'Voronoi drift',
    runtime: 'p5',
    libraries: ['d3-delaunay'],
    description: 'Drifting points and the Voronoi cells between them, with d3-delaunay.',
    code: `export const params = {
  points: { value: 260, min: 10, max: 2000, step: 10 },
  speed: { value: 1, min: 0, max: 5, step: 0.05 },
  drift: { value: 120, min: 0, max: 400 },
  relax: { value: 1, min: 0, max: 5, label: 'Relax steps' },
  weight: { value: 1.5, min: 0.5, max: 6, step: 0.5, label: 'Line weight' },
  dots: true,
  color: '#f5f5f5',
};

const MAX = 2000;
let base = [];

function setup() {
  createCanvas(1080, 1080);
  for (let i = 0; i < MAX; i++) base.push([random(width), random(height), random(1000)]);
}

function centroid(poly) {
  let x = 0, y = 0;
  for (let i = 0; i < poly.length - 1; i++) { x += poly[i][0]; y += poly[i][1]; }
  return [x / (poly.length - 1), y / (poly.length - 1)];
}

function draw() {
  const t = frameCount * 0.004 * params.speed;
  // Each frame is computed from the frame number alone: no state carries over.
  let pts = base.slice(0, params.points).map(([x, y, s]) => [
    constrain(x + (noise(s, t) - 0.5) * params.drift * 2, 0, width),
    constrain(y + (noise(s + 50, t) - 0.5) * params.drift * 2, 0, height),
  ]);
  for (let k = 0; k < params.relax; k++) {
    const v = d3.Delaunay.from(pts).voronoi([0, 0, width, height]);
    pts = pts.map((p, i) => { const c = v.cellPolygon(i); return c ? centroid(c) : p; });
  }
  const voronoi = d3.Delaunay.from(pts).voronoi([0, 0, width, height]);

  background(7);
  noFill();
  stroke(params.color);
  strokeWeight(params.weight);
  for (let i = 0; i < pts.length; i++) {
    const cell = voronoi.cellPolygon(i);
    if (!cell) continue;
    beginShape();
    for (const [x, y] of cell) vertex(x, y);
    endShape(CLOSE);
  }
  if (params.dots) {
    noStroke();
    fill(params.color);
    for (const [x, y] of pts) circle(x, y, params.weight * 3);
  }
}
`,
  },
  {
    id: 'colour-bands',
    name: 'Colour bands',
    runtime: 'canvas',
    libraries: ['chroma'],
    description: 'Waving bands blended through three colours, with chroma.js scales.',
    code: `export const params = {
  from: '#0b1d51',
  mid: '#e0475b',
  to: '#f7c873',
  mode: { value: 'oklch', options: ['oklch', 'lab', 'lch', 'rgb'] },
  bands: { value: 28, min: 2, max: 120 },
  wave: { value: 50, min: 0, max: 200 },
  speed: { value: 1, min: 0, max: 5, step: 0.05 },
};

let scale = null;
let built = '';

export function draw({ ctx, t, width, height, params: p }) {
  const key = [p.from, p.mid, p.to, p.mode].join();
  if (key !== built) {
    scale = chroma.scale([p.from, p.mid, p.to]).mode(p.mode);
    built = key;
  }
  const step = height / p.bands;
  // Top band first; each one below covers the one above from its wavy edge down.
  for (let i = 0; i < p.bands; i++) {
    ctx.fillStyle = scale(p.bands === 1 ? 0 : i / (p.bands - 1)).hex();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 12) {
      const y = i * step + Math.sin(x * 0.006 + t * p.speed + i * 0.35) * p.wave * Math.sin(i * 0.2 + t * p.speed * 0.3);
      ctx.lineTo(x, i === 0 ? 0 : y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  }
}
`,
  },
  {
    id: 'oklch-rings',
    name: 'OKLCH rings',
    runtime: 'canvas',
    libraries: ['culori'],
    description: 'Concentric rings blended between two colours in OKLCH, with Culori.',
    code: `export const params = {
  from: '#ff4d6d',
  to: '#3a86ff',
  space: { value: 'oklch', options: ['oklch', 'oklab', 'lab', 'rgb'] },
  rings: { value: 14, min: 2, max: 160 },
  wobble: { value: 90, min: 0, max: 300 },
  speed: { value: 1, min: 0, max: 5, step: 0.05 },
  background: '#070707',
};

let mix = null;
let built = '';

export function draw({ ctx, t, width, height, params: p }) {
  const key = [p.from, p.to, p.space].join();
  if (key !== built) {
    mix = culori.interpolate([p.from, p.to], p.space);
    built = key;
  }
  ctx.fillStyle = p.background;
  ctx.fillRect(0, 0, width, height);
  const max = Math.min(width, height) * 0.46;
  // Outermost ring first, so each smaller one sits on top.
  for (let i = 0; i < p.rings; i++) {
    const f = p.rings === 1 ? 0 : i / (p.rings - 1);
    const r = max * (1 - f * 0.97);
    const a = t * p.speed + i * 0.22;
    ctx.fillStyle = culori.formatHex(culori.clampChroma(mix(f), 'oklch'));
    ctx.beginPath();
    ctx.arc(width / 2 + Math.cos(a) * p.wobble * f, height / 2 + Math.sin(a) * p.wobble * f, r, 0, Math.PI * 2);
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
    description: 'Hatched shapes in pencil, charcoal or ink on paper, with p5.brush.',
    code: `export const params = {
  shapes: { value: 12, min: 1, max: 60 },
  pencil: { value: '2B', options: ['2B', 'HB', '2H', 'cpencil', 'charcoal', 'pen', 'rotring', 'marker'] },
  hatch: { value: 7, min: 2, max: 40, label: 'Hatch spacing' },
  angle: { value: 45, min: 0, max: 180, label: 'Hatch angle' },
  wobble: { value: 1, min: 0, max: 6, step: 0.1 },
  ink: '#262626',
  paper: '#f2efe8',
};

let base = 0;
let drawn = '';

function setup() {
  createCanvas(1080, 1080, WEBGL);
  angleMode(DEGREES);
  brush.scaleBrushes(2.5);
  base = floor(random(1e9));
}

function draw() {
  // Brush strokes are slow, so the drawing is redone only when a parameter changes.
  const key = JSON.stringify(params);
  if (key === drawn) return;
  drawn = key;
  randomSeed(base);
  noiseSeed(base);
  background(params.paper);
  if (params.wobble > 0) brush.wiggle(params.wobble);
  else brush.noField();
  brush.set(params.pencil, params.ink, 1.6);
  brush.hatch(params.hatch, params.angle, { rand: 0.1 });
  const w = width * 0.4;
  for (let i = 0; i < params.shapes; i++) {
    const x = random(-w, w);
    const y = random(-w, w);
    const s = random(60, 220);
    if (random() < 0.5) brush.rect(x, y, s, s * random(0.5, 1.5), 'center');
    else brush.circle(x, y, s / 2);
  }
  brush.noHatch();
  brush.line(-w, w + 60, w, w + 60);
}
`,
  },
  {
    id: 'noise-grid',
    name: 'Noise grid',
    runtime: 'p5',
    description: 'A grid of squares rotated by noise.',
    code: `export const params = {
  cell: { value: 45, min: 10, max: 160, label: 'Cell size' },
  amount: { value: 1, min: 0, max: 3, step: 0.05, label: 'Rotation' },
  shape: { value: 'square', options: ['square', 'circle', 'line'] },
  outline: true,
};

function setup() {
  createCanvas(1080, 1080);
  rectMode(CENTER);
}

function draw() {
  background(7);
  const s = params.cell;
  for (let y = s; y < height; y += s) {
    for (let x = s; x < width; x += s) {
      const n = noise(x * 0.004, y * 0.004, frameCount * 0.01);
      push();
      translate(x, y);
      rotate(n * TWO_PI * params.amount);
      if (params.outline) { stroke(245); noFill(); } else { noStroke(); fill(245); }
      strokeWeight(0.5 + n * 2);
      const d = s * 0.6 * n;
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
  {
    id: 'canvas-waves',
    name: 'Waves (canvas)',
    runtime: 'canvas',
    description: 'Plain Canvas 2D, no library: stacked sine waves.',
    code: `// Plain Canvas 2D. draw() gets the context, time in seconds and your params.
export const params = {
  lines: { value: 40, min: 2, max: 160 },
  amplitude: { value: 60, min: 0, max: 300 },
  frequency: { value: 0.012, min: 0.001, max: 0.05, step: 0.001 },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

export function draw({ ctx, t, width, height, params }) {
  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = params.color;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < params.lines; i++) {
    const y0 = ((i + 0.5) / params.lines) * height;
    ctx.globalAlpha = 0.25 + 0.75 * (i / params.lines);
    ctx.beginPath();
    for (let x = 0; x <= width; x += 6) {
      const y = y0 + Math.sin(x * params.frequency + t * 1.5 + i * 0.35) * params.amplitude * Math.sin(i * 0.2 + t * 0.4);
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
`,
  },
  ...GEO_PRESETS,
];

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

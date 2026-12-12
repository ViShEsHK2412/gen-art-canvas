import type { Preset } from './presets';

/**
 * Presets built on geo, the geometry toolkit every sketch has as a global (src/geo/geo.js). Plain
 * Canvas 2D, so they export as SVG shape for shape. Each frame is a function of the params and the
 * time alone: expensive work is cached by its params and seeded with geo.withSeed, so a change while
 * paused, a seek and an export all give the same picture.
 */
export const GEO_PRESETS: readonly Preset[] = [
  {
    id: 'geo-stipple',
    name: 'Stipple',
    runtime: 'canvas',
    description: 'Evenly spread dots (Poisson sampling) sized by drifting noise.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  spacing: { value: 9, min: 4, max: 60, step: 0.5 },
  scale: { value: 0.004, min: 0.0005, max: 0.02, step: 0.0005, label: 'Noise scale' },
  speed: { value: 0.3, min: 0, max: 2, step: 0.05 },
  dot: { value: 4, min: 0.5, max: 20, step: 0.5, label: 'Dot size' },
  variation: { value: 1, min: 1, max: 99, step: 1 },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

let cache = { key: '', points: [] };

export function draw({ ctx, t, width, height, params }) {
  // Points depend only on these params, so they are made once and reused.
  const key = [params.spacing, params.variation, width, height].join();
  if (key !== cache.key) cache = { key, points: geo.withSeed(params.variation, () => geo.poisson(width, height, params.spacing)) };

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = params.color;
  ctx.beginPath();
  for (const [x, y] of cache.points) {
    const n = geo.noise(x * params.scale, y * params.scale, t * params.speed) * 0.5 + 0.5;
    const r = n * n * params.dot;
    if (r < 0.2) continue;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, geo.TAU);
  }
  ctx.fill();
}
`,
  },
  {
    id: 'geo-flow-lines',
    name: 'Flow lines',
    runtime: 'canvas',
    description: 'Evenly spaced streamlines through a noise field, coloured by direction; or particles drifting along it.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'chromotome/rag-taj' },
  chaos: { value: 0.3, min: 0, max: 1, step: 0.01, label: 'Calm ↔ Chaos' },
  spacing: { value: 14, min: 5, max: 60, step: 0.5, label: 'Spacing' },
  length: { value: 500, min: 20, max: 1500, label: 'Length' },
  weight: { value: 2.5, min: 0.5, max: 8, step: 0.25, label: 'Line weight' },
  style: { value: 'lines', options: ['lines', 'particles'] },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
  drawOn: { value: 0, min: 0, max: 20, step: 0.5, label: 'Draw on (s)', more: true },
};

export const size = [1080, 1080];

let cache = { key: '', lines: [], longest: 1, drawn: '' };

/** The palette colour for a direction: the accents share the half-turn by weight, so a rare one is a narrow band. */
function colourFor(path, pal) {
  const a = path[0], b = path[path.length - 1];
  const u = ((Math.atan2(b[1] - a[1], b[0] - a[0]) / Math.PI) % 1 + 1) % 1;
  const total = pal.weights.reduce((s, w) => s + w, 0);
  let edge = 0;
  for (let i = 0; i < pal.accents.length; i++) {
    edge += pal.weights[i] / total;
    if (u < edge) return pal.accents[i];
  }
  return pal.accents[pal.accents.length - 1];
}

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal, chaos, style } = params;
  const k = Math.min(width, height) / 1080; // sizes are set at 1080 and follow the canvas
  const m = params.margin * Math.min(width, height);
  const box = [m, m, width - m, height - m];
  const spacing = params.spacing * k;
  const key = [chaos, params.spacing, params.length, style, params.margin, width, height, geo.seed].join();
  if (key !== cache.key) {
    // Calm: broad, gentle turns. Chaos: tighter noise that turns further.
    const scale = (0.0012 + chaos * 0.006) / k;
    const turn = (0.4 + chaos * 3) * Math.PI;
    const field = (x, y) => geo.noise(x * scale, y * scale) * turn;
    const lines = geo.withSeed(geo.seed, () => {
      if (style === 'particles') {
        // Particles: seeded starts, each integrated once; frames show a moving slice of each path.
        const starts = geo.poisson(width - m * 2, height - m * 2, spacing * 2.5).map(([x, y]) => [x + m, y + m]);
        return geo.flowLines(field, starts, { step: 2 * k, steps: (params.length * k) / 2, gap: 0, box, both: false });
      }
      const all = geo.flowLines(field, geo.poisson(width, height, spacing), { step: 2 * k, steps: (params.length * k) / 2, gap: spacing, box });
      // Stubs squeezed between longer lines read as noise: keep lines at least three spacings long.
      return all.filter(l => l.length * 2 * k >= spacing * 3);
    });
    const longest = Math.max(1, ...lines.map(l => l.length));
    cache = { key, lines, longest, drawn: '' };
  }

  const weight = params.weight * k;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style === 'particles') {
    ctx.fillStyle = pal.background;
    ctx.fillRect(0, 0, width, height);
    cache.drawn = '';
    // A quarter of each path, sliding along it and wrapping: stateless, so any frame can be drawn alone.
    cache.lines.forEach((line, i) => {
      const n = line.length;
      if (n < 4) return;
      const tail = Math.max(2, Math.floor(n / 4));
      const head = Math.floor((t * 30 + i * 7.3) % n);
      const part = head >= tail ? line.slice(head - tail, head + 1) : line.slice(0, head + 1);
      if (part.length < 2) return;
      ctx.strokeStyle = colourFor(line, pal);
      ctx.lineWidth = weight;
      ctx.beginPath();
      geo.trace(ctx, part);
      ctx.stroke();
    });
    return;
  }

  const shown = params.drawOn > 0 ? Math.min(1, t / params.drawOn) : 1;
  // The canvas keeps its picture between frames: an unchanged picture is not stroked again (about a
  // thousand long lines, every frame, while playing).
  const look = [cache.key, shown, params.weight, pal.id, pal.background, pal.accents.join()].join();
  if (cache.drawn === look) return;
  cache.drawn = look;
  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  // Grouped by colour and weight, so there are a few strokes rather than one per line.
  const groups = new Map();
  for (const line of cache.lines) {
    const heavy = line.length > cache.longest * 0.7; // the longest lines carry the accent weight
    const id = colourFor(line, pal) + (heavy ? '|h' : '|n');
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(line);
  }
  for (const [id, lines] of groups) {
    const [colour, w] = id.split('|');
    ctx.strokeStyle = colour;
    ctx.lineWidth = w === 'h' ? weight * 1.8 : weight;
    ctx.beginPath();
    for (const line of lines) geo.trace(ctx, line.slice(0, Math.max(2, Math.round(line.length * shown))));
    ctx.stroke();
  }
}
`,
  },
  {
    id: 'geo-voronoi-cells',
    name: 'Voronoi cells',
    runtime: 'canvas',
    libraries: ['d3-delaunay'],
    description: 'Relaxed Voronoi cells, inset and rounded, drifting with noise.',
    code: `// geo is the geometry toolkit; geo.voronoi uses d3-delaunay (on in this layer's Libraries).
export const params = {
  points: { value: 220, min: 3, max: 3000, step: 1 },
  relax: { value: 2, min: 0, max: 10, step: 1, label: 'Relax steps' },
  drift: { value: 40, min: 0, max: 200, more: true },
  speed: { value: 0.2, min: 0, max: 2, step: 0.05, more: true },
  inset: { value: 6, min: 0, max: 40, step: 0.5 },
  rounding: { value: 2, min: 0, max: 4, step: 1, more: true },
  filled: false,
  weight: { value: 1.5, min: 0.25, max: 6, step: 0.25, label: 'Line weight' },
  variation: { value: 1, min: 1, max: 99, step: 1, more: true },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

let cache = { key: '', base: [] };

export function draw({ ctx, t, width, height, params }) {
  const box = [0, 0, width, height];
  const key = [params.points, params.relax, params.variation, width, height].join();
  if (key !== cache.key) {
    const base = geo.withSeed(params.variation, () => {
      const pts = Array.from({ length: params.points }, () => [geo.rand(width), geo.rand(height)]);
      return geo.relax(pts, box, params.relax);
    });
    cache = { key, base };
  }
  const k = t * params.speed;
  const pts = cache.base.map(([x, y], i) => [
    Math.min(width, Math.max(0, x + geo.noise(i * 0.37, k) * params.drift)),
    Math.min(height, Math.max(0, y + geo.noise(i * 0.37 + 40, k) * params.drift)),
  ]);

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  for (const cell of geo.voronoi(pts, box)) {
    let shape = cell.length > 2 ? geo.inset(cell, params.inset) : null;
    if (!shape) continue;
    if (params.rounding) shape = geo.smooth(shape, params.rounding, true);
    geo.trace(ctx, shape, true);
  }
  if (params.filled) {
    ctx.fillStyle = params.color;
    ctx.fill();
  } else {
    ctx.strokeStyle = params.color;
    ctx.lineWidth = params.weight;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}
`,
  },
  {
    id: 'geo-offset-rings',
    name: 'Offset rings',
    runtime: 'canvas',
    libraries: ['clipper'],
    description: 'Overlapping blobs merged into one shape, then outlined again and again inward.',
    code: `// geo.union and geo.offset use Clipper (on in this layer's Libraries).
export const params = {
  blobs: { value: 14, min: 1, max: 80, step: 1 },
  size: { value: 140, min: 20, max: 400, label: 'Blob size', more: true },
  rings: { value: 10, min: 1, max: 40, step: 1 },
  spacing: { value: 10, min: 2, max: 40, step: 0.5, label: 'Spacing' },
  dash: { value: 12, min: 0, max: 60, step: 1 }, // 0: solid
  speed: { value: 30, min: 0, max: 200, label: 'Dash speed', more: true },
  weight: { value: 1.5, min: 0.25, max: 6, step: 0.25, label: 'Line weight', more: true },
  variation: { value: 1, min: 1, max: 99, step: 1, more: true },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

let cache = { key: '', rings: [] };

export function draw({ ctx, t, width, height, params }) {
  const key = [params.blobs, params.size, params.rings, params.spacing, params.variation, width, height].join();
  if (key !== cache.key) {
    const blobs = geo.withSeed(params.variation, () =>
      Array.from({ length: params.blobs }, () => [geo.rand(width * 0.15, width * 0.85), geo.rand(height * 0.15, height * 0.85), geo.rand(0.4, 1) * params.size]),
    );
    // Offsets are the slow part, so they are made once per setting, each ring from the one outside it.
    let ring = geo.union(blobs.map(([x, y, r]) => geo.circle(x, y, r, Math.max(24, Math.round(r * 0.4)))));
    const rings = [...ring];
    for (let i = 1; i < params.rings && ring.length; i++) {
      ring = geo.offset(ring, -params.spacing).map(p => geo.simplify(p, 0.25)).filter(p => p.length > 2);
      rings.push(...ring);
    }
    cache = { key, rings };
  }

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = params.color;
  ctx.lineWidth = params.weight;
  ctx.lineJoin = 'round';
  ctx.setLineDash(params.dash > 0 ? [params.dash, params.dash * 0.6] : []);
  ctx.lineDashOffset = -t * params.speed;
  ctx.beginPath();
  geo.trace(ctx, cache.rings, true);
  ctx.stroke();
  ctx.setLineDash([]);
}
`,
  },
  {
    id: 'geo-lsystem',
    name: 'L-system plant',
    runtime: 'canvas',
    description: 'A plant grown from rewriting rules, swaying in the wind.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  plant: { value: 0, min: 0, max: 2, step: 1 }, // 0 bush, 1 fern, 2 weed
  depth: { value: 4, min: 1, max: 6, step: 1 },
  angle: { value: 22, min: 5, max: 90, step: 0.5, label: 'Angle' },
  sway: { value: 4, min: 0, max: 30, step: 0.5 },
  speed: { value: 1, min: 0, max: 4, step: 0.05, more: true },
  weight: { value: 1, min: 0.25, max: 6, step: 0.25, label: 'Line weight', more: true },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

const PLANTS = [
  { axiom: 'F', rules: { F: 'FF+[+F-F-F]-[-F+F+F]' } },
  { axiom: 'X', rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' } },
  { axiom: 'F', rules: { F: 'F[+F]F[-F]F' } },
];
const DEG = Math.PI / 180;
let cache = { key: '', commands: '', fit: null };

export function draw({ ctx, t, width, height, params }) {
  const plant = PLANTS[params.plant] ?? PLANTS[0];
  const key = [params.plant, params.depth, params.angle, width, height].join();
  if (key !== cache.key) {
    const commands = geo.lsystem(plant.axiom, plant.rules, params.depth);
    // Grow it once, still, to find the scale that fits it on the canvas.
    const [x0, y0, x1, y1] = geo.bounds(geo.turtle(commands, { angle: params.angle * DEG, step: 1 }));
    const s = Math.min((width * 0.9) / Math.max(1e-6, x1 - x0), (height * 0.9) / Math.max(1e-6, y1 - y0));
    cache = { key, commands, fit: { s, x: width / 2 - ((x0 + x1) / 2) * s, y: height * 0.95 - y1 * s } };
  }
  const wind = Math.sin(t * params.speed) * params.sway * DEG;
  const paths = geo.turtle(cache.commands, { angle: params.angle * DEG + wind * 0.5, heading: -Math.PI / 2 + wind * 0.3, step: cache.fit.s, x: cache.fit.x, y: cache.fit.y });

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = params.color;
  ctx.lineWidth = params.weight;
  ctx.lineCap = 'round';
  ctx.beginPath();
  geo.trace(ctx, paths);
  ctx.stroke();
}
`,
  },
  {
    id: 'geo-subdivision',
    name: 'Subdivided grid',
    runtime: 'canvas',
    description: 'A rectangle split again and again, each part outlined, filled or hatched.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  depth: { value: 6, min: 1, max: 12, step: 1 },
  smallest: { value: 40, min: 8, max: 300, label: 'Min size', more: true },
  split: { value: 0.8, min: 0, max: 1, step: 0.05, label: 'Split' },
  jitter: { value: 0.5, min: 0, max: 1, step: 0.05, more: true },
  gutter: { value: 10, min: 0, max: 60, step: 0.5 },
  hatch: { value: 8, min: 2, max: 40, step: 0.5, more: true },
  speed: { value: 0.3, min: 0, max: 3, step: 0.05, more: true },
  weight: { value: 1.25, min: 0.25, max: 6, step: 0.25, label: 'Line weight' },
  variation: { value: 1, min: 1, max: 99, step: 1, more: true },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

let cache = { key: '', cells: [] };

export function draw({ ctx, t, width, height, params }) {
  const m = 40;
  const key = [params.depth, params.smallest, params.split, params.jitter, params.variation, width, height].join();
  if (key !== cache.key) {
    const cells = geo.withSeed(params.variation, () =>
      geo.subdivide(m, m, width - m * 2, height - m * 2, { depth: params.depth, min: params.smallest, chance: params.split, jitter: params.jitter }).map(c => ({ ...c, look: Math.floor(geo.rand(4)) })),
    );
    cache = { key, cells };
  }

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ctx.fillStyle = params.color;
  ctx.lineWidth = params.weight;
  const g = params.gutter / 2;
  cache.cells.forEach((c, i) => {
    if (c.w <= params.gutter || c.h <= params.gutter) return;
    const box = geo.rect(c.x + g, c.y + g, c.w - g * 2, c.h - g * 2);
    ctx.beginPath();
    geo.trace(ctx, box, true);
    if (c.look === 2) return ctx.fill();
    ctx.stroke();
    if (c.look === 0) return;
    const turn = t * params.speed * (i % 2 ? 1 : -1);
    ctx.beginPath();
    geo.trace(ctx, geo.hatch(box, params.hatch, Math.PI / 4 + turn));
    if (c.look === 3) geo.trace(ctx, geo.hatch(box, params.hatch, -Math.PI / 4 + turn));
    ctx.stroke();
  });
}
`,
  },
  {
    id: 'geo-contours',
    name: 'Contour map',
    runtime: 'canvas',
    description: 'Topographic bands from the palette, with heavier index lines (marching squares).',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'wada/243' },
  levels: { value: 14, min: 3, max: 40, step: 1 },
  scale: { value: 1, min: 0.25, max: 4, step: 0.05, label: 'Scale' },
  fill: { value: true, label: 'Fill bands' },
  weight: { value: 2, min: 0.5, max: 8, step: 0.25, label: 'Line weight' },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
  drift: { value: 0, min: 0, max: 1, step: 0.05, label: 'Drift', more: true },
};

export const size = [1080, 1080];
/** With Drift on, the noise travels round a circle and is back where it started after 8 s. */
export const loop = 8;

let cache = { look: '' };

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal, levels } = params;
  const k = Math.min(width, height) / 1080;
  const m = Math.round(params.margin * Math.min(width, height));
  const w = width - m * 2, h = height - m * 2;
  const phase = ((t % loop) / loop) * geo.TAU;
  const ox = params.drift * 1.5 * Math.cos(phase), oy = params.drift * 1.5 * Math.sin(phase);
  const look = [params.drift > 0 ? phase : 0, levels, params.scale, params.fill, params.weight, params.margin, width, height, geo.seed, pal.id, pal.background, pal.ink, pal.accents.join()].join();
  // A still map is not drawn again while playing: the canvas keeps its picture.
  if (look === cache.look) return;
  cache.look = look;

  const s = 0.0026 / (params.scale * k);
  const field = (x, y) => geo.noise(x * s + ox, y * s + oy) + 0.45 * geo.noise(x * s * 2.3 + oy, y * s * 2.3 - ox + 17);

  // Sample once on a grid of small cells: the bands use the samples, and the levels span their range.
  const cell = 2.5 * k;
  const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
  const v = new Float32Array(cols * rows);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const f = field((i + 0.5) * cell, (j + 0.5) * cell);
      v[j * cols + i] = f;
      if (f < lo) lo = f;
      if (f > hi) hi = f;
    }
  const band = f => Math.min(levels - 1, Math.max(0, Math.floor(((f - lo) / (hi - lo || 1)) * levels)));

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  if (params.fill) {
    // Each band's colour is a seeded pick from the palette, never the same as the band below it.
    const colours = [pal.background, ...pal.accents];
    const weights = [1, ...pal.weights];
    const fills = geo.withSeed(geo.seed, () => {
      const out = [];
      for (let b = 0; b < levels; b++) {
        let c = geo.pick(colours, weights);
        for (let tries = 0; tries < 8 && c === out[b - 1]; tries++) c = geo.pick(colours, weights);
        out.push(c);
      }
      return out;
    });
    // Runs of one band along each row become rectangles, one path per colour (shapes in the SVG too).
    const paths = new Map();
    for (let j = 0; j < rows; j++) {
      let start = 0, cur = band(v[j * cols]);
      for (let i = 1; i <= cols; i++) {
        const b = i < cols ? band(v[j * cols + i]) : -1;
        if (b === cur) continue;
        const c = fills[cur];
        if (!paths.has(c)) paths.set(c, new Path2D());
        paths.get(c).rect(m + start * cell, m + j * cell, (i - start) * cell + 0.5, cell + 0.5);
        start = i;
        cur = b;
      }
    }
    for (const [c, p] of paths) {
      ctx.fillStyle = c;
      ctx.fill(p);
    }
  }

  // The lines at the same levels; every fifth one (an index contour) heavier.
  const at = i => lo + ((hi - lo) * i) / levels;
  const minor = [], index = [];
  for (let i = 1; i < levels; i++) (i % 5 === 0 ? index : minor).push(at(i));
  ctx.strokeStyle = pal.ink;
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [list, lw] of [[minor, params.weight * k], [index, params.weight * k * 1.8]]) {
    if (!list.length) continue;
    ctx.lineWidth = lw;
    ctx.beginPath();
    // Traced inside the margin box and moved into place, so nothing needs clipping (SVG export too).
    geo.trace(ctx, geo.contours(field, w, h, cell * 1.6, list).map(p => geo.translate(p, m, m)));
    ctx.stroke();
  }
}
`,
  },
  {
    id: 'geo-boids',
    name: 'Boids',
    runtime: 'canvas',
    description: 'A flock: each bird steers to keep apart, align and stay close to its neighbours.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  count: { value: 500, min: 10, max: 4000, step: 10 },
  speed: { value: 3, min: 0.5, max: 10, step: 0.1, more: true },
  vision: { value: 40, min: 10, max: 150, more: true },
  separation: { value: 1.5, min: 0, max: 4, step: 0.1 },
  alignment: { value: 1, min: 0, max: 4, step: 0.1 },
  cohesion: { value: 1, min: 0, max: 4, step: 0.1 },
  tail: { value: 10, min: 2, max: 40, label: 'Tail length', more: true },
  weight: { value: 1.5, min: 0.25, max: 6, step: 0.25, label: 'Line weight', more: true },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

const flock = [];
// The flock is rebuilt from the layer's seed whenever a setting changes, then stepped to the frame
// shown: the same settings, seed and frame always give the same picture, however it was reached.
let built = '';
let stepped = -1;

function reset(width, height, p) {
  flock.length = 0;
  geo.withSeed(geo.seed, () => {
    for (let i = 0; i < p.count; i++) flock.push({ x: geo.rand(width), y: geo.rand(height), vx: geo.rand(-1, 1), vy: geo.rand(-1, 1) });
  });
}

function step(width, height, p) {
  // Neighbours come from a grid of cells one vision radius wide.
  const cell = p.vision;
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  const grid = Array.from({ length: cols * rows }, () => []);
  for (const b of flock) grid[Math.min(rows - 1, Math.floor(b.y / cell)) * cols + Math.min(cols - 1, Math.floor(b.x / cell))].push(b);
  const v2 = p.vision * p.vision, near2 = v2 / 4;
  for (const b of flock) {
    let ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0, n = 0;
    const gx = Math.floor(b.x / cell), gy = Math.floor(b.y / cell);
    for (let y = gy - 1; y <= gy + 1; y++)
      for (let x = gx - 1; x <= gx + 1; x++) {
        for (const o of grid[((y + rows) % rows) * cols + ((x + cols) % cols)] ?? []) {
          if (o === b) continue;
          let dx = o.x - b.x, dy = o.y - b.y;
          if (dx > width / 2) dx -= width; else if (dx < -width / 2) dx += width;
          if (dy > height / 2) dy -= height; else if (dy < -height / 2) dy += height;
          const d2 = dx * dx + dy * dy;
          if (d2 > v2) continue;
          n++;
          ax += o.vx; ay += o.vy;
          cx += dx; cy += dy;
          if (d2 < near2) { sx -= dx / (d2 || 1); sy -= dy / (d2 || 1); }
        }
      }
    if (n) {
      b.vx += (ax / n - b.vx) * 0.05 * p.alignment + (cx / n) * 0.0015 * p.cohesion + sx * 0.6 * p.separation;
      b.vy += (ay / n - b.vy) * 0.05 * p.alignment + (cy / n) * 0.0015 * p.cohesion + sy * 0.6 * p.separation;
    }
    const s = Math.hypot(b.vx, b.vy) || 1;
    b.vx = (b.vx / s) * p.speed;
    b.vy = (b.vy / s) * p.speed;
    b.x = (b.x + b.vx + width) % width;
    b.y = (b.y + b.vy + height) % height;
  }
}

export function draw({ ctx, width, height, params, frame }) {
  const key = [params.count, params.speed, params.vision, params.separation, params.alignment, params.cohesion, width, height, geo.seed].join();
  if (key !== built || frame < stepped) {
    reset(width, height, params);
    built = key;
    stepped = -1;
  }
  while (stepped < frame) {
    step(width, height, params);
    stepped++;
  }
  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = params.color;
  ctx.lineWidth = params.weight;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const k = params.tail / params.speed;
  for (const b of flock) {
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * k, b.y - b.vy * k);
  }
  ctx.stroke();
}
`,
  },
  {
    id: 'geo-life',
    name: 'Game of Life',
    runtime: 'canvas',
    description: 'Conway’s cellular automaton on a wrapping grid, a set number of generations a second.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  cell: { value: 10, min: 4, max: 60, step: 1, label: 'Cell size' },
  density: { value: 0.3, min: 0.02, max: 0.9, step: 0.01, label: 'Density' },
  rate: { value: 10, min: 1, max: 30, step: 1 }, // generations a second
  gap: { value: 1, min: 0, max: 10, step: 0.5 },
  variation: { value: 1, min: 1, max: 99, step: 1 },
  color: '#f5f5f5',
};

export const size = [1080, 1080];

// The board at generation g depends only on the params and g, so seeking and exports match.
let life = { key: '', gen: 0, cols: 0, rows: 0, cells: new Uint8Array(0) };

function next({ cols, rows, cells }) {
  const out = new Uint8Array(cells.length);
  for (let y = 0; y < rows; y++) {
    const up = ((y + rows - 1) % rows) * cols, mid = y * cols, down = ((y + 1) % rows) * cols;
    for (let x = 0; x < cols; x++) {
      const l = x === 0 ? cols - 1 : x - 1, r = x === cols - 1 ? 0 : x + 1;
      const n = cells[up + l] + cells[up + x] + cells[up + r] + cells[mid + l] + cells[mid + r] + cells[down + l] + cells[down + x] + cells[down + r];
      out[mid + x] = n === 3 || (n === 2 && cells[mid + x]) ? 1 : 0;
    }
  }
  return out;
}

export function draw({ ctx, t, width, height, params }) {
  const cols = Math.max(1, Math.floor(width / params.cell)), rows = Math.max(1, Math.floor(height / params.cell));
  const key = [params.cell, params.density, params.variation, width, height].join();
  const target = Math.floor(t * params.rate);
  if (key !== life.key || target < life.gen) {
    const cells = geo.withSeed(params.variation, () => Uint8Array.from({ length: cols * rows }, () => (geo.rand() < params.density ? 1 : 0)));
    life = { key, gen: 0, cols, rows, cells };
  }
  while (life.gen < target) {
    life.cells = next(life);
    life.gen++;
  }

  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = params.color;
  const s = params.cell, g = Math.min(params.gap, s - 1);
  const ox = (width - cols * s) / 2, oy = (height - rows * s) / 2;
  ctx.beginPath();
  for (let i = 0; i < life.cells.length; i++) if (life.cells[i]) ctx.rect(ox + (i % cols) * s + g / 2, oy + Math.floor(i / cols) * s + g / 2, s - g, s - g);
  ctx.fill();
}
`,
  },
];

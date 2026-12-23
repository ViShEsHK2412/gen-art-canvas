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
  palette: { palette: 'chromotome/iiso-zeitung' },
  spacing: { value: 11, min: 4, max: 60, step: 0.5 },
  scale: { value: 0.004, min: 0.0005, max: 0.02, step: 0.0005, label: 'Noise scale' },
  speed: { value: 0.3, min: 0, max: 2, step: 0.05 },
  dot: { value: 5, min: 0.5, max: 20, step: 0.5, label: 'Dot size' },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];

let cache = { key: '', points: [] };

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  // Points depend only on these params and the seed, so they are made once and reused.
  const key = [params.spacing, params.margin, width, height, geo.seed].join();
  if (key !== cache.key) cache = { key, points: geo.withSeed(geo.seed, () => geo.poisson(width - m * 2, height - m * 2, params.spacing * k)) };

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  // The biggest dots take the ink, smaller ones the accents in turn.
  const colours = [...pal.accents, pal.ink];
  const dots = colours.map(() => []);
  for (const [px, py] of cache.points) {
    const x = px + m, y = py + m;
    const n = geo.noise(x * params.scale / k, y * params.scale / k, t * params.speed) * 0.5 + 0.5;
    const r = n * n * params.dot * k;
    if (r < 0.2) continue;
    dots[Math.min(colours.length - 1, Math.floor(n * n * colours.length * 1.2))].push(x, y, r);
  }
  // Real arcs, one path a colour, so an SVG export has every dot.
  colours.forEach((c, i) => {
    const d = dots[i];
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let j = 0; j < d.length; j += 3) {
      ctx.moveTo(d[j] + d[j + 2], d[j + 1]);
      ctx.arc(d[j], d[j + 1], d[j + 2], 0, geo.TAU);
    }
    ctx.fill();
  });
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
    name: 'Voronoi stained glass',
    runtime: 'canvas',
    libraries: ['d3-delaunay'],
    description: 'Relaxed Voronoi cells as stained glass: palette panes in thick dark lead, a few lit.',
    code: `// geo is the geometry toolkit; geo.voronoi uses d3-delaunay (on in this layer's Libraries).
export const params = {
  palette: { palette: 'chromotome/dale-night' },
  cells: { value: 160, min: 3, max: 1500, step: 1 },
  relax: { value: 3, min: 0, max: 10, step: 1, label: 'Relax' },
  inset: { value: 6, min: 0, max: 30, step: 0.5, label: 'Inset' },
  lead: { value: 7, min: 0, max: 24, step: 0.5, label: 'Lead width' },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];

let cache = { key: '', cells: [], look: '' };

/** A colour mixed toward white by t (0–1). */
function lighter(hex, t) {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * t));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

/**
 * The polygon moved inward by d. Cells often have tiny edges that would flip, where geo.inset gives
 * up: then the same without its short edges, and failing that, scaled toward its centre.
 */
function shrink(poly, d) {
  const direct = geo.inset(poly, d);
  if (direct) return direct;
  const simpler = geo.simplify([...poly, poly[0]], d).slice(0, -1);
  const again = simpler.length > 2 ? geo.inset(simpler, d) : null;
  if (again) return again;
  const r = Math.sqrt(Math.abs(geo.area(poly)) / Math.PI);
  const f = Math.max(0, 1 - d / Math.max(r, 1e-6));
  return f > 0.05 ? geo.scale(poly, f, f, geo.centroid(poly)) : null;
}

export function draw({ ctx, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const box = [m, m, width - m, height - m];
  // The relaxed cells depend on these alone: made once, so frame 0 is already settled.
  const key = [params.cells, params.relax, params.margin, width, height, geo.seed].join();
  if (key !== cache.key) {
    const cells = geo.withSeed(geo.seed, () => {
      const pts = Array.from({ length: params.cells }, () => [geo.rand(box[0], box[2]), geo.rand(box[1], box[3])]);
      const relaxed = geo.relax(pts, box, params.relax);
      return geo.voronoi(relaxed, box).map(shape => ({
        shape,
        colour: geo.pick(pal.accents, pal.weights),
        // A few panes catch the light.
        lit: geo.rand() < 0.07,
      }));
    });
    cache = { key, cells, look: '' };
  }
  const look = [key, params.inset, params.lead, pal.id, pal.background, pal.ink, pal.accents.join()].join();
  // A still picture is not drawn again while playing: the canvas keeps it.
  if (look === cache.look) return;
  cache.look = look;

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  // The lead: ink under the whole window; each pane is inset by half the lead width.
  ctx.fillStyle = pal.ink;
  ctx.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
  const half = (params.lead * k) / 2;
  const inner = params.inset * k;
  for (const { shape, colour, lit } of cache.cells) {
    if (shape.length < 3) continue;
    const pane = half > 0 ? shrink(shape, half) : shape;
    if (!pane || pane.length < 3) continue;
    const base = lit ? lighter(colour, 0.55) : colour;
    ctx.fillStyle = base;
    ctx.beginPath();
    geo.trace(ctx, geo.smooth(pane, 1, true), true);
    ctx.fill();
    // A lighter inner pane gives the glass some depth.
    const core = inner > 0 ? shrink(pane, inner) : null;
    if (!core || core.length < 3) continue;
    ctx.fillStyle = lighter(base, lit ? 0.35 : 0.18);
    ctx.beginPath();
    geo.trace(ctx, geo.smooth(core, 1, true), true);
    ctx.fill();
  }
}
`,
  },
  {
    id: 'geo-offset-rings',
    name: 'Offset rings',
    runtime: 'canvas',
    libraries: ['clipper'],
    description: 'Blobs placed on the thirds, merged and outlined again and again inward, alternate rings dashed.',
    code: `// geo.union and geo.offset use Clipper (on in this layer's Libraries).
export const params = {
  palette: { palette: 'gac/riso-two-ink' },
  blobs: { value: 9, min: 1, max: 40, step: 1 },
  rings: { value: 14, min: 1, max: 40, step: 1 },
  spacing: { value: 11, min: 3, max: 40, step: 0.5, label: 'Spacing' },
  dash: { value: 10, min: 0, max: 40, step: 1 }, // 0: every ring solid
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
  march: { value: false, label: 'March the dashes', more: true },
};

export const size = [1080, 1080];
/** With March on, the dashes move one dash and gap along every 6 s, then repeat. */
export const loop = 6;

let cache = { key: '', rings: [], look: '' };

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const key = [params.blobs, params.rings, params.spacing, params.margin, width, height, geo.seed].join();
  if (key !== cache.key) {
    const { blobs, inks } = geo.withSeed(geo.seed, () => {
      // Composed, not scattered: the blobs gather round one or two of the rule-of-thirds points.
      const thirds = [[1, 1], [2, 1], [1, 2], [2, 2]].map(([a, b]) => [m + ((width - m * 2) * a) / 3, m + ((height - m * 2) * b) / 3]);
      const first = Math.floor(geo.rand(4));
      const anchors = geo.rand() < 0.5 ? [thirds[first]] : [thirds[first], thirds[3 - first]];
      const blobs = [];
      for (let i = 0; i < params.blobs; i++) {
        const [ax, ay] = anchors[i % anchors.length];
        const spread = (Math.min(width, height) - m * 2) * 0.22;
        const a = geo.rand(geo.TAU), d = Math.sqrt(geo.rand()) * spread;
        const x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d;
        // Biggest first, and never past the margin.
        const want = (Math.min(width, height) - m * 2) * 0.16 * (1 - (i / params.blobs) * 0.6) * geo.rand(0.7, 1.1);
        const room = Math.min(x - m, y - m, width - m - x, height - m - y);
        if (room > 8 * k) blobs.push([x, y, Math.min(want, room)]);
      }
      // Odd rings take an ink picked by the palette's weights, so the rare one stays rare.
      const inks = Array.from({ length: params.rings }, (_, i) => (i % 2 ? geo.pick(pal.accents, pal.weights) : pal.ink));
      return { blobs, inks };
    });
    // Offsets are the slow part, so each ring is made once, from the one outside it.
    const rings = [];
    let ring = blobs.length ? geo.union(blobs.map(([x, y, r]) => geo.circle(x, y, r, Math.max(24, Math.round(r * 0.4))))) : [];
    for (let i = 0; i < params.rings && ring.length; i++) {
      rings.push({ i, paths: ring });
      ring = geo.offset(ring, -params.spacing * k).map(p => geo.simplify(p, 0.25)).filter(p => p.length > 2);
    }
    cache = { key, rings, inks, look: '' };
  }

  const dash = params.dash * k, gap = dash * 0.7;
  const phase = params.march && dash > 0 ? (t % loop) / loop : 0;
  const look = [key, params.dash, phase, pal.id, pal.background, pal.ink, pal.accents.join()].join();
  // A still picture is not drawn again while playing: the canvas keeps it.
  if (look === cache.look) return;
  cache.look = look;

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  ctx.lineJoin = 'round';
  const weight = 2.5 * k;
  for (const { i, paths } of cache.rings) {
    const dashed = i % 2 === 1 && dash > 0;
    ctx.strokeStyle = cache.inks[i];
    ctx.lineWidth = i === 0 ? weight * 1.8 : weight; // the outer ring carries the heavier weight
    ctx.setLineDash(dashed ? [dash, gap] : []);
    // One dash and gap per loop: at 6 s the offset is back to exactly 0.
    ctx.lineDashOffset = dashed ? -phase * (dash + gap) : 0;
    ctx.beginPath();
    geo.trace(ctx, paths, true);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
`,
  },
  {
    id: 'geo-lsystem',
    name: 'L-system plants',
    runtime: 'canvas',
    description: 'Named plants grown from rewriting rules (L-systems), tapering to coloured tips and swaying on a loop.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'wada/278' },
  species: { value: 'bush', options: ['bush', 'fern', 'weed', 'seaweed'] },
  depth: { value: 4, min: 1, max: 7, step: 1 },
  angle: { value: 24, min: 5, max: 60, step: 0.5, label: 'Angle' },
  wind: { value: 4, min: 0, max: 20, step: 0.5 },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];
/** The wind is periodic: the plant is back where it started after 6 s. */
export const loop = 6;

// Rewriting rules (from Prusinkiewicz and Lindenmayer, The Algorithmic Beauty of Plants).
const SPECIES = {
// \`extra\`: generations added to Depth, since some rules need more of them to fill out.
  bush: { axiom: 'F', rules: { F: 'FF+[+F-F-F]-[-F+F+F]' }, extra: 0 },
  fern: { axiom: 'X', rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' }, extra: 2 },
  weed: { axiom: 'F', rules: { F: 'F[+F]F[-F]F' }, extra: 1 },
  seaweed: { axiom: 'X', rules: { X: 'F[+X]F[-X]+X', F: 'FF' }, extra: 2 },
};
const DEG = Math.PI / 180;
/** Beyond this many segments the plant is grown one generation shallower, so a frame stays quick. */
const MAX_SEGMENTS = 20000;

let cache = { key: '', commands: '', jitter: null, fit: null, maxDepth: 1 };

/**
 * Walks the commands like a turtle, returning segments with their branch depth. Each branch's
 * seeded jitter is fixed by its index, so the wind moves the plant without reshaping it.
 */
function grow(commands, o) {
  const segs = [];
  const stack = [];
  let x = o.x, y = o.y, h = -Math.PI / 2, d = 0, branch = 0;
  for (const c of commands) {
    if (c === 'F') {
      const len = o.step * (1 + o.jitter[branch % o.jitter.length] * 0.25);
      const nx = x + Math.cos(h) * len, ny = y + Math.sin(h) * len;
      segs.push([x, y, nx, ny, d]);
      x = nx;
      y = ny;
    } else if (c === '+' || c === '-') {
      const j = o.jitter[(branch * 7 + 3) % o.jitter.length] * 0.3;
      h += (c === '+' ? 1 : -1) * o.angle * (1 + j);
    } else if (c === '[') {
      stack.push([x, y, h, d]);
      d++;
      branch++;
      h += o.sway(d); // once per branch, so the bend doesn't pile up along it
    } else if (c === ']') [x, y, h, d] = stack.pop();
  }
  return segs;
}

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const species = SPECIES[params.species] ?? SPECIES.bush;
  const key = [params.species, params.depth, params.angle, params.margin, width, height, geo.seed].join();
  if (key !== cache.key) {
    // One generation at a time, stopping before the plant gets too big to draw quickly.
    let commands = species.axiom;
    for (let n = 0; n < params.depth + species.extra; n++) {
      const next = geo.lsystem(commands, species.rules, 1);
      if ((next.match(/F/g) || []).length > MAX_SEGMENTS) break;
      commands = next;
    }
    const jitter = geo.withSeed(geo.seed, () => Float32Array.from({ length: 997 }, () => geo.rand(-1, 1)));
    // Grown once without wind to find the scale that fits the margin box, with room to sway.
    const still = grow(commands, { x: 0, y: 0, step: 1, angle: params.angle * DEG, jitter, sway: () => 0 });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, maxDepth = 1;
    for (const [ax, ay, bx, by, d] of still) {
      x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx);
      y0 = Math.min(y0, ay, by); y1 = Math.max(y1, ay, by);
      maxDepth = Math.max(maxDepth, d);
    }
    const ground = height - m - 40 * k;
    const s = Math.min(((width - m * 2) * 0.86) / Math.max(1e-6, x1 - x0), ((ground - m) * 0.92) / Math.max(1e-6, y1 - y0));
    cache = { key, commands, jitter, maxDepth, fit: { s, x: width / 2 - ((x0 + x1) / 2) * s, y: ground - y1 * s, ground } };
  }

  // Wind: a wave up the plant, stronger toward the tips, one cycle every 6 s. Shifted so it is 0 at
  // frame 0: the first frame is the still plant the fit was measured on.
  const phase = ((t % loop) / loop) * geo.TAU;
  const sway = d => (Math.sin(phase + d * 0.7) - Math.sin(d * 0.7)) * params.wind * DEG * (d / cache.maxDepth);
  const segs = grow(cache.commands, { x: cache.fit.x, y: cache.fit.y, step: cache.fit.s, angle: params.angle * DEG, jitter: cache.jitter, sway });

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  // The ground line, heavier.
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2.5 * k * 1.8;
  ctx.beginPath();
  ctx.moveTo(m, cache.fit.ground);
  ctx.lineTo(width - m, cache.fit.ground);
  ctx.stroke();
  // Thick dark stems, thinning toward the tips, which take the palette's accents.
  const colours = [pal.ink, ...pal.accents];
  const levels = Math.max(1, cache.maxDepth);
  for (let d = 0; d <= levels; d++) {
    const u = d / levels;
    ctx.strokeStyle = colours[Math.min(colours.length - 1, Math.floor(u * colours.length))];
    ctx.lineWidth = Math.max(0.75, 2.5 * k * (2.2 - u * 1.7));
    ctx.beginPath();
    // Segments that continue one another join into one line: far fewer pieces to stroke.
    let ex = NaN, ey = NaN;
    for (const [ax, ay, bx, by, sd] of segs) {
      if (sd !== d) continue;
      if (ax !== ex || ay !== ey) ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ex = bx;
      ey = by;
    }
    ctx.stroke();
  }
}
`,
  },
  {
    id: 'geo-subdivision',
    name: 'Recursive grid',
    runtime: 'canvas',
    description: 'A square split again and again with weighted ratios, in Mondrian or Bauhaus style.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'gac/bauhaus' },
  depth: { value: 6, min: 1, max: 10, step: 1 },
  bias: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Split bias' },
  gutter: { value: 12, min: 0, max: 40, step: 0.5 },
  style: { value: 'mondrian', options: ['mondrian', 'bauhaus'] },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];

let cache = { look: '' };

/** Splits a cell again and again: even halves at bias 0, thirds and quarters more often as it rises. */
function split(x, y, w, h, d, o, out) {
  const ratios = [0.5, 1 / 3, 2 / 3, 0.25, 0.75];
  const weights = [1, o.bias * 1.5, o.bias * 1.5, o.bias, o.bias];
  if (d >= o.depth || (w < o.min * 2 && h < o.min * 2) || (d > 1 && geo.rand() < d / (o.depth * 2.5))) {
    out.push({ x, y, w, h, d });
    return;
  }
  const r = geo.pick(ratios, weights);
  // Mostly across the longer side, so cells stay readable.
  const across = w > h ? geo.rand() < 0.8 : geo.rand() < 0.2;
  if (across && w >= o.min * 2) {
    const a = Math.max(o.min, Math.min(w - o.min, w * r));
    split(x, y, a, h, d + 1, o, out);
    split(x + a, y, w - a, h, d + 1, o, out);
  } else if (h >= o.min * 2) {
    const a = Math.max(o.min, Math.min(h - o.min, h * r));
    split(x, y, w, a, d + 1, o, out);
    split(x, y + a, w, h - a, d + 1, o, out);
  } else out.push({ x, y, w, h, d });
}

export function draw({ ctx, width, height, params }) {
  const { palette: pal, style } = params;
  const look = [params.depth, params.bias, params.gutter, style, params.margin, width, height, geo.seed, pal.id, pal.background, pal.ink, pal.accents.join()].join();
  // A still picture is not drawn again while playing: the canvas keeps it.
  if (look === cache.look) return;
  cache.look = look;

  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const g = params.gutter * k;
  // One accent is always rare: the last one gets a third of its weight.
  const last = pal.accents.length - 1;
  const accentWeights = pal.weights.map((w, i) => (i === last && last > 0 ? w * 0.35 : w));

  const { cells, fills, motifs } = geo.withSeed(geo.seed, () => {
    const cells = [];
    split(m, m, width - m * 2, height - m * 2, 0, { depth: params.depth, bias: params.bias, min: 36 * k }, cells);
    const fills = cells.map(() =>
      style === 'mondrian'
        ? geo.rand() < 0.28 ? geo.pick(pal.accents, accentWeights) : pal.background
        : geo.pick([pal.background, ...pal.accents, pal.ink], [1.2, ...accentWeights, 0.5]),
    );
    const motifs = cells.map(() => (style === 'bauhaus' ? geo.pick(['none', 'circle', 'half', 'quarter'], [2, 1, 1, 1]) : 'none'));
    return { cells, fills, motifs: motifs.map(kind => ({ kind, turn: Math.floor(geo.rand(4)) })) };
  });

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  if (style === 'mondrian') {
    // The gutters are the black lines: ink under the whole grid, cells inset by half a gutter.
    ctx.fillStyle = pal.ink;
    ctx.fillRect(m, m, width - m * 2, height - m * 2);
  }
  const contrast = c => {
    const options = [pal.background, ...pal.accents, pal.ink].filter(x => x !== c);
    return options[options.length > 1 ? 1 : 0];
  };
  cells.forEach((c, i) => {
    const x = c.x + g / 2, y = c.y + g / 2, w = c.w - g, h = c.h - g;
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = fills[i];
    ctx.fillRect(x, y, w, h);
    const { kind, turn } = motifs[i];
    if (kind === 'none') return;
    // Bauhaus motifs: a circle, a half circle on one edge, or a quarter circle in one corner.
    const r = Math.min(w, h) / 2;
    ctx.fillStyle = contrast(fills[i]);
    ctx.beginPath();
    if (kind === 'circle') ctx.arc(x + w / 2, y + h / 2, r * 0.8, 0, geo.TAU);
    else if (kind === 'half') {
      const a = (turn * Math.PI) / 2;
      const cx = x + w / 2 + Math.cos(a) * (w / 2), cy = y + h / 2 + Math.sin(a) * (h / 2);
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a + Math.PI / 2, a + Math.PI * 1.5);
    } else {
      const cx = turn & 1 ? x + w : x, cy = turn & 2 ? y + h : y;
      const start = [0, Math.PI / 2, -Math.PI / 2, Math.PI][turn];
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, Math.min(w, h), start, start + Math.PI / 2);
    }
    ctx.closePath();
    ctx.fill();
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
    description: 'A flock: each bird steers to keep apart, align and stay close to its neighbours, coloured by heading.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'chromotome/retro' },
  count: { value: 500, min: 10, max: 4000, step: 10 },
  separation: { value: 1.5, min: 0, max: 4, step: 0.1 },
  alignment: { value: 1, min: 0, max: 4, step: 0.1 },
  cohesion: { value: 1, min: 0, max: 4, step: 0.1 },
  speed: { value: 3, min: 0.5, max: 10, step: 0.1, more: true },
  vision: { value: 40, min: 10, max: 150, more: true },
  tail: { value: 10, min: 2, max: 40, label: 'Tail length', more: true },
  weight: { value: 2.5, min: 0.5, max: 6, step: 0.25, label: 'Line weight', more: true },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];

/** Steps flown before frame 0, so the first frame already shows a flock rather than a scatter. */
const WARM_UP = 240;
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
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  // The flock flies in the margin box, wrapping at its edges; it steps in 1080-scale units.
  const bw = (width - m * 2) / k, bh = (height - m * 2) / k;
  const key = [params.count, params.speed, params.vision, params.separation, params.alignment, params.cohesion, params.margin, width, height, geo.seed].join();
  const target = WARM_UP + frame;
  if (key !== built || target < stepped) {
    reset(bw, bh, params);
    built = key;
    stepped = 0;
  }
  while (stepped < target) {
    step(bw, bh, params);
    stepped++;
    geo.working(); // a new setting replays every step to the frame: seconds, not a hang
  }
  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  ctx.lineWidth = params.weight * k;
  ctx.lineCap = 'round';
  // Coloured by heading: each accent (and the ink) takes a share of the compass.
  const colours = [pal.ink, ...pal.accents];
  const paths = colours.map(() => new Path2D());
  const tail = params.tail / params.speed;
  for (const b of flock) {
    const i = Math.floor(((Math.atan2(b.vy, b.vx) + Math.PI) / geo.TAU) * colours.length) % colours.length;
    const x = m + b.x * k, y = m + b.y * k;
    // A tail that would cross the wrapped edge is cut at the box.
    const tx = Math.min(width - m, Math.max(m, x - b.vx * tail * k)), ty = Math.min(height - m, Math.max(m, y - b.vy * tail * k));
    paths[i].moveTo(x, y);
    paths[i].lineTo(tx, ty);
  }
  colours.forEach((c, i) => {
    ctx.strokeStyle = c;
    ctx.stroke(paths[i]);
  });
}
`,
  },
  {
    id: 'geo-life',
    name: 'Life & friends',
    runtime: 'canvas',
    description: 'Cellular automata (Life, HighLife, Brian’s Brain, Day & Night) on a wrapping grid, coloured by cell age.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'chromotome/revolucion' },
  rule: { value: 'Life', options: ['Life', 'HighLife', "Brian's Brain", 'Day & Night'] },
  density: { value: 0.3, min: 0.02, max: 0.9, step: 0.01, label: 'Density' },
  speed: { value: 8, min: 1, max: 30, step: 1, label: 'Speed' }, // generations a second
  cell: { value: 9, min: 4, max: 60, step: 1, label: 'Cell' },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];

const RULES = { Life: 'B3/S23', HighLife: 'B36/S23', "Brian's Brain": 'brain', 'Day & Night': 'B3678/S34678' };
/** Generations run before frame 0, so the first frame is already alive rather than random noise. */
const WARM_UP = 40;
/** The most cells across: past this a generation is too slow to keep frame 0 quick. */
const MOST = 270;

// The board at frame f is computed by stepping from the seed, so seeking, playing and exporting match.
let life = { key: '', gen: -1, cols: 0, rows: 0, cells: new Uint8Array(0), age: new Uint16Array(0) };

function step(rule) {
  const cells = geo.cellular(life.cells, life.cols, life.rows, rule);
  const age = life.age;
  for (let i = 0; i < cells.length; i++) age[i] = cells[i] === 1 ? Math.min(65535, age[i] + 1) : 0;
  life.cells = cells;
  life.gen++;
}

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const w = width - m * 2, h = height - m * 2;
  const s = Math.max(params.cell * k, Math.max(w, h) / MOST);
  const cols = Math.max(1, Math.floor(w / s)), rows = Math.max(1, Math.floor(h / s));
  const rule = RULES[params.rule] ?? RULES.Life;
  const key = [params.rule, params.density, params.cell, params.margin, width, height, geo.seed].join();
  const target = WARM_UP + Math.floor(t * params.speed);
  if (key !== life.key || target < life.gen) {
    const cells = geo.withSeed(geo.seed, () => Uint8Array.from({ length: cols * rows }, () => (geo.rand() < params.density ? 1 : 0)));
    life = { key, gen: 0, cols, rows, cells, age: Uint16Array.from(cells) };
  }
  while (life.gen < target) {
    step(rule);
    geo.working(); // a new setting replays every generation to the frame
  }

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  // Colour by age: newborn cells take the first accent, older ones the next, the oldest the ink.
  // In Brian's Brain the dying cells take the second accent.
  const colours = [...pal.accents.slice(0, 3), pal.ink];
  const paths = colours.map(() => new Path2D());
  const gap = s >= 6 * k ? Math.max(1, s * 0.12) : 0;
  const ox = m + (w - cols * s) / 2, oy = m + (h - rows * s) / 2;
  for (let i = 0; i < life.cells.length; i++) {
    const c = life.cells[i];
    if (!c) continue;
    const a = life.age[i];
    const bucket = c === 2 ? 1 : a <= 1 ? 0 : a <= 4 ? 1 : a <= 16 ? 2 : 3;
    paths[Math.min(bucket, colours.length - 1)].rect(ox + (i % cols) * s + gap / 2, oy + Math.floor(i / cols) * s + gap / 2, s - gap, s - gap);
  }
  colours.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fill(paths[i]);
  });
}
`,
  },
  {
    id: 'geo-attractor',
    name: 'Attractor dust',
    runtime: 'canvas',
    description: 'A strange attractor (Clifford or De Jong): a million jumps of one point, glowing where it lands most.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'chromotome/cako2' },
  attractor: { value: 'Clifford', options: ['Clifford', 'De Jong'] },
  a: { value: -1.4, min: -3, max: 3, step: 0.01 },
  b: { value: 1.6, min: -3, max: 3, step: 0.01 },
  points: { value: 1000000, min: 50000, max: 3000000, step: 50000, label: 'Points' },
  glow: { value: 1, min: 0.2, max: 3, step: 0.05, label: 'Glow' },
  drift: { value: false, label: 'Drift', more: true },
  margin: { value: 0.08, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];
/** With Drift on, a and b circle slowly and come back after 10 s; off, it is a still. */
export const loop = 10;

// Strange attractors (Clifford Pickover; Peter de Jong): one point jumps around for ever,
// and where it lands most often glows brightest.
const MAPS = {
  Clifford: (x, y, a, b, c, d) => [Math.sin(a * y) + c * Math.cos(a * x), Math.sin(b * x) + d * Math.cos(b * y)],
  'De Jong': (x, y, a, b, c, d) => [Math.sin(a * y) - Math.cos(b * x), Math.sin(c * x) - Math.cos(d * y)],
};
let cache = { key: '', cd: [0, 0], box: [0, 0, 1, 1] };

/**
 * The attractor's extent, measured from 20,000 jumps at the slider values and padded a little for
 * Drift. Measured once per setting, so drifting never jumps the framing.
 */
function extent(map, a, b, c, d) {
  let x = 0.1, y = 0.1, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 20000; i++) {
    [x, y] = map(x, y, a, b, c, d);
    if (i < 100) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const px = (x1 - x0) * 0.04 + 1e-3, py = (y1 - y0) * 0.04 + 1e-3;
  return [x0 - px, y0 - py, x1 + px, y1 + py];
}
let still = { key: '', image: null };

/**
 * The seed picks c and d. Some choices collapse to a few dots, so candidates are tried in a seeded
 * order until one spreads over enough of a coarse grid.
 */
function pickCD(map, a, b) {
  return geo.withSeed(geo.seed, () => {
    let best = [1, 0.7], most = -1;
    for (let tries = 0; tries < 24; tries++) {
      const c = geo.rand(-2, 2), d = geo.rand(-2, 2);
      const seen = new Set();
      let x = 0.1, y = 0.1;
      for (let i = 0; i < 4000; i++) {
        [x, y] = map(x, y, a, b, c, d);
        if (i > 100) seen.add(Math.floor((x + 3) * 8) * 64 + Math.floor((y + 3) * 8));
      }
      if (seen.size > most) { most = seen.size; best = [c, d]; }
      if (seen.size > 400) break;
    }
    return best;
  });
}

/** Colours from the background to the colour furthest from it, through the rest by contrast. */
function gradient(pal) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const bg = rgb(pal.background);
  const rest = [...new Set([pal.ink, ...pal.accents])].map(rgb).filter(c => Math.abs(lum(c) - lum(bg)) > 30);
  rest.sort((p, q) => Math.abs(lum(p) - lum(bg)) - Math.abs(lum(q) - lum(bg)));
  const stops = [bg, ...rest];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const u = (i / 255) * (stops.length - 1), j = Math.min(stops.length - 2, Math.floor(u)), f = u - j;
    for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = stops[j][ch] + (stops[j + 1][ch] - stops[j][ch]) * f;
  }
  return lut;
}

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const map = MAPS[params.attractor] ?? MAPS.Clifford;
  const cdKey = [params.attractor, params.a, params.b, geo.seed].join();
  if (cdKey !== cache.key) {
    const cd = pickCD(map, params.a, params.b);
    cache = { key: cdKey, cd, box: extent(map, params.a, params.b, cd[0], cd[1]) };
  }
  const [c, d] = cache.cd;
  // Drift: a and b move round a small circle, starting and ending at the slider values.
  // The phase is rounded: chaos turns a rounding error in t into a different picture, and the frame at
  // 10 s must be frame 0 exactly.
  const phase = params.drift ? ((Math.round((t / loop) * 1e6) % 1e6) / 1e6) * geo.TAU : 0;
  const a = params.a + (Math.cos(phase) - 1) * 0.06, b = params.b + Math.sin(phase) * 0.06;

  // Pixels of the real canvas, so a 4K export is as sharp as the preview.
  const pw = ctx.canvas.width, ph = ctx.canvas.height;
  const key = [cdKey, params.points, params.glow, params.margin, pw, ph, phase, pal.background, pal.ink, ...pal.accents].join();
  if (key === still.key && still.image) {
    ctx.putImageData(still.image, 0, 0);
    return;
  }
  const m = params.margin * Math.min(pw, ph);
  const [x0, y0, x1, y1] = cache.box;
  const s = Math.min((pw - 2 * m) / (x1 - x0), (ph - 2 * m) / (y1 - y0));
  const cx = pw / 2 - ((x0 + x1) / 2) * s, cy = ph / 2 - ((y0 + y1) / 2) * s;
  const density = new Float32Array(pw * ph);
  // More pixels need more points to look as dense: scaled by area from 1080².
  const n = Math.round(params.points * Math.max(1, (pw * ph) / (1080 * 1080)));
  let x = 0.1, y = 0.1, most = 0;
  const sa = Math.sin, co = Math.cos, de = params.attractor === 'De Jong';
  for (let i = 0; i < n; i++) {
    const nx = de ? sa(a * y) - co(b * x) : sa(a * y) + c * co(a * x);
    const ny = de ? sa(c * x) - co(d * y) : sa(b * x) + d * co(b * y);
    x = nx;
    y = ny;
    const px = (cx + x * s) | 0, py = (cy + y * s) | 0;
    if (px >= 0 && py >= 0 && px < pw && py < ph) {
      const v = ++density[py * pw + px];
      if (v > most) most = v;
    }
  }
  // Log density, so faint trails and dense cores both show; Glow lifts the faint end.
  const lut = gradient(pal);
  const image = ctx.createImageData(pw, ph);
  const out = image.data, norm = 1 / Math.log1p(most || 1), gamma = 1 / params.glow;
  for (let i = 0; i < density.length; i++) {
    const v = density[i] ? Math.pow(Math.log1p(density[i]) * norm, gamma) : 0;
    const j = ((v * 255) | 0) * 3, o = i * 4;
    out[o] = lut[j];
    out[o + 1] = lut[j + 1];
    out[o + 2] = lut[j + 2];
    out[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  still = { key, image };
}
`,
  },
  {
    id: 'geo-joy',
    name: 'Joy-division lines',
    runtime: 'canvas',
    description: 'Stacked ridge lines with noise peaks in the middle, each hiding the ones behind it; or palette bands.',
    code: `// geo is the geometry toolkit, a global in every sketch.
export const params = {
  palette: { palette: 'gac/ink-on-paper' },
  lines: { value: 60, min: 10, max: 140, step: 1, label: 'Lines' },
  peak: { value: 0.6, min: 0, max: 1.5, step: 0.01, label: 'Peak' },
  chaos: { value: 0.35, min: 0, max: 1, step: 0.01, label: 'Calm ↔ Chaos' },
  style: { value: 'lines', options: ['lines', 'bands'] },
  margin: { value: 0.1, min: 0, max: 0.2, step: 0.01, more: true },
};

export const size = [1080, 1080];
/** The noise travels round a circle, so the ridges move and come back every 8 s. */
export const loop = 8;

const STEPS = 100; // points across each line: the ridges are smooth, and fewer points draw faster

export function draw({ ctx, t, width, height, params }) {
  const { palette: pal } = params;
  const k = Math.min(width, height) / 1080;
  const m = params.margin * Math.min(width, height);
  const n = Math.max(2, Math.round(params.lines));
  // The highest a peak can lift (env, a² × 1.8 and the fine ripple all at most 1) sets the room
  // above the first line, so no peak leaves the box; the lines share the rest.
  const box = height - 2 * m;
  const most = params.peak * box * 0.26;
  const ripple = 0.35 * (1.3 + params.chaos);
  const top = m + Math.min(box * 0.6, most + (ripple * box) / n), bottom = height - m;
  const gap = (bottom - top) / (n - 1);
  const rise = most / 1.8;
  const x0 = m + (width - 2 * m) * 0.08, x1 = width - m - (width - 2 * m) * 0.08;
  const [ox, oy] = geo.withSeed(geo.seed, () => [geo.rand(100), geo.rand(100)]);
  // The phase is rounded so the frame at 8 s is frame 0 exactly.
  const phase = ((Math.round((t / loop) * 1e6) % 1e6) / 1e6) * geo.TAU;
  const ring = 0.6, freq = 2 + params.chaos * 9;

  ctx.fillStyle = pal.background;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  // Bands: background and the palette's colours in turn; Lines: every line hides those behind it.
  const inks = [...new Set([pal.ink, ...pal.accents])].filter(c => c !== pal.background);
  const accentLine = Math.round((n - 1) * (2 / 3));
  // Back to front: the top line is furthest away, so it is drawn first.
  for (let i = 0; i < n; i++) {
    const base = top + i * gap;
    const pts = [];
    for (let s = 0; s <= STEPS; s++) {
      const u = s / STEPS;
      // Peaks gather in the middle; the edges stay nearly flat.
      const env = Math.exp(-(((u - 0.5) / 0.17) ** 2));
      const a = geo.noise(ox + u * freq + Math.cos(phase) * ring, oy + i * 0.21 + Math.sin(phase) * ring, i * 0.37) * 0.5 + 0.5;
      const fine = geo.noise(ox + u * freq * 4, oy + i * 0.5, 7 + Math.sin(phase) * ring) * 0.5 + 0.5;
      const lift = rise * env * a ** 2 * 1.8 + gap * 0.35 * fine * (0.3 + params.chaos);
      pts.push([x0 + u * (x1 - x0), base - lift]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    const line = new Path2D();
    line.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts) line.lineTo(x, y);
    // Filled down to just below its own base, covering everything behind it.
    const below = params.style === 'bands' ? base + gap + 1 : base + 1;
    ctx.lineTo(x1, below);
    ctx.lineTo(x0, below);
    ctx.closePath();
    ctx.fillStyle = params.style === 'bands' ? (i % 2 ? inks[(i >> 1) % inks.length] : pal.background) : pal.background;
    ctx.fill();
    ctx.strokeStyle = params.style === 'bands' ? pal.background : pal.ink;
    ctx.lineWidth = 2.5 * k * (i === accentLine ? 1.8 : 1);
    ctx.stroke(line);
  }
}
`,
  },
];

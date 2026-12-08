/** Starting points for a new layer. Presets are the no-code path: add one, then shape it with sliders. */
export type Runtime = 'p5' | 'canvas';
/** p5 major version for p5 layers. 1.x matters for sketches pasted from OpenProcessing and older tutorials. */
export type P5Major = '1' | '2';

export interface Preset {
  id: string;
  name: string;
  runtime: Runtime;
  /** Defaults to 2 (current p5). */
  p5?: P5Major;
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

function setup() {
  createCanvas(1080, 1080);
  background(7);
}

function draw() {
  while (particles.length < params.count) particles.push(createVector(random(width), random(height)));
  particles.length = params.count;
  noStroke();
  fill(7, params.trail);
  rect(0, 0, width, height);
  const c = color(params.stroke);
  c.setAlpha(70);
  stroke(c);
  strokeWeight(1.2);
  for (const p of particles) {
    const a = noise(p.x * params.noiseScale, p.y * params.noiseScale, frameCount * 0.002) * TWO_PI * 2;
    const q = p.copy();
    p.add(cos(a) * params.speed, sin(a) * params.speed);
    line(q.x, q.y, p.x, p.y);
    if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) p.set(random(width), random(height));
  }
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
];

/**
 * Code pasted from the p5 editor or OpenProcessing. A sketch that exports draw({ ctx, ... }) is plain
 * Canvas 2D; anything else is p5. Pasted p5 defaults to 1.x, which most published sketches target.
 */
export function pastedPreset(code: string, p5: P5Major = '1'): Preset {
  const canvas = /export\s+(?:function\s+draw\s*\(\s*\{|const\s+draw\s*=\s*\(\s*\{)/.test(code);
  return { id: 'pasted', name: 'Pasted sketch', runtime: canvas ? 'canvas' : 'p5', p5, description: 'Code you pasted.', code };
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

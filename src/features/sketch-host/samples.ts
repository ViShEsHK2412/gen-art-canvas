/** Built-in p5 sketches. Plain p5 global mode, exactly as you would paste from the p5 editor. */
export interface Sample {
  id: 'flow-field' | 'orbits' | 'grid-noise';
  name: string;
  code: string;
}

export const SAMPLES: readonly Sample[] = [
  {
    id: 'flow-field',
    name: 'Flow field',
    code: `// Particles follow a noise field and leave trails.
let particles = [];

function setup() {
  createCanvas(1080, 1080);
  background(7);
  for (let i = 0; i < 1800; i++) particles.push(createVector(random(width), random(height)));
}

function draw() {
  noStroke();
  fill(7, 14);
  rect(0, 0, width, height);
  stroke(245, 70);
  strokeWeight(1.2);
  for (const p of particles) {
    const a = noise(p.x * 0.0035, p.y * 0.0035, frameCount * 0.002) * TWO_PI * 2;
    const q = p.copy();
    p.add(cos(a) * 2.2, sin(a) * 2.2);
    line(q.x, q.y, p.x, p.y);
    if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) p.set(random(width), random(height));
  }
}
`,
  },
  {
    id: 'orbits',
    name: 'Orbits',
    code: `// Rings of points turning at different speeds.
function setup() {
  createCanvas(1080, 1080);
}

function draw() {
  background(7);
  translate(width / 2, height / 2);
  noStroke();
  for (let r = 1; r <= 14; r++) {
    const n = r * 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TWO_PI + frameCount * 0.004 * (15 - r) * (r % 2 ? 1 : -1);
      fill(245, 60 + r * 12);
      circle(cos(a) * r * 34, sin(a) * r * 34, 5 + (r % 3));
    }
  }
}
`,
  },
  {
    id: 'grid-noise',
    name: 'Noise grid',
    code: `// A grid of squares rotated by noise.
function setup() {
  createCanvas(1080, 1080);
  rectMode(CENTER);
}

function draw() {
  background(7);
  stroke(245);
  noFill();
  const s = 45;
  for (let y = s; y < height; y += s) {
    for (let x = s; x < width; x += s) {
      const n = noise(x * 0.004, y * 0.004, frameCount * 0.01);
      push();
      translate(x, y);
      rotate(n * TWO_PI);
      strokeWeight(0.5 + n * 2);
      rect(0, 0, s * 0.6 * n, s * 0.6 * n);
      pop();
    }
  }
}
`,
  },
];

export const P5_VERSION = __P5_VERSION__;
export const P5_URL = `/vendor/p5@${P5_VERSION}/p5.min.js`;

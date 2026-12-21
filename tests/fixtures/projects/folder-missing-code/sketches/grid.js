export const params = {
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

// S8 for the select tool's overlay (2.8–2.10): its outlines, bounds, marquee and handle squares land on
// device pixels at every common DPR, so no edge pixel is a 50 % grey smear (V4 checks the 1.15 overlay).
import { Application, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawSelection, type SelectionDraw } from './selection';

const W = 320, H = 240;
const boxLine = (x: number, y: number, w: number, h: number) => ({ xy: [x, y, x + w, y, x + w, y + h, x, y + h], closed: true });

async function render(dpr: number, d: SelectionDraw) {
  const app = new Application();
  await app.init({ width: W, height: H, resolution: dpr, background: 0x000000, antialias: true, preference: 'webgl', autoStart: false, preserveDrawingBuffer: true });
  const g = new Graphics();
  app.stage.addChild(g);
  drawSelection(g, d, dpr, { ink: '#ffffff', fill: '#000000' });
  app.render();
  const c = document.createElement('canvas');
  c.width = app.canvas.width;
  c.height = app.canvas.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(app.canvas, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  app.destroy({ removeView: true }, { children: true });
  return { data, w: c.width, h: c.height };
}

// Fractional positions on purpose: a selection rarely sits on whole pixels.
const DRAW: SelectionDraw = {
  hover: [boxLine(20.3, 20.7, 60.45, 40.2)],
  selected: [boxLine(110.62, 30.18, 80.37, 50.91), boxLine(210.4, 40.55, 70.2, 60.33)],
  bounds: { x: 110.62, y: 30.18, w: 170.0, h: 70.7 },
  preview: [],
  marquee: { x: 30.25, y: 140.75, w: 150.5, h: 70.33, touch: false },
  artboard: null,
  handles: {
    corners: [
      [110.62, 30.18],
      [280.62, 30.18],
      [280.62, 100.88],
      [110.62, 100.88],
    ],
    squares: [
      { x: 110.62, y: 30.18 },
      { x: 280.62, y: 30.18 },
      { x: 280.62, y: 100.88 },
      { x: 110.62, y: 100.88 },
    ],
    pivot: null,
  },
};

describe('S8: the selection overlay lands on device pixels', () => {
  for (const dpr of [1, 1.25, 1.5, 2])
    it(`at DPR ${dpr} no lit pixel is between 35% and 65% grey`, async () => {
      const { data, w, h } = await render(dpr, DRAW);
      let lit = 0, mid = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const v = data[(y * w + x) * 4]!;
          if (v < 8) continue;
          lit++;
          if (v > 0.35 * 255 && v < 0.65 * 255) mid++;
        }
      expect(lit).toBeGreaterThan(600 * dpr);
      expect(mid, `${mid} of ${lit} lit pixels are half grey`).toBe(0);
    });
});

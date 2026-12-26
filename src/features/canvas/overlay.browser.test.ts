import { Application, Container, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { CROSS, layout, type Point } from './handles';
import { createCameraWorld } from './display';
import { createOverlay } from './overlay';

const W = 320, H = 240;
const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/** Renders the overlay at `dpr` and returns the canvas's device pixels (white ink on black). */
async function render(dpr: number, corners: Point[], anchor: Point) {
  const app = new Application();
  await app.init({ width: W, height: H, resolution: dpr, background: 0x000000, antialias: true, preference: 'webgl', autoStart: false, preserveDrawingBuffer: true });
  const overlay = createOverlay({ Container, Graphics });
  app.stage.addChild(overlay.container);
  const l = layout(corners, anchor, dpr);
  overlay.show(l, { ink: '#ffffff', fill: '#000000' });
  app.render();
  const c = document.createElement('canvas');
  c.width = app.canvas.width;
  c.height = app.canvas.height;
  const g = c.getContext('2d')!;
  g.drawImage(app.canvas, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height).data;
  app.destroy({ removeView: true }, { children: true });
  return { data, w: c.width, h: c.height, l };
}

describe('V4: overlay lines land on device pixels', () => {
  for (const dpr of [1, 1.25, 1.5, 2])
    it(`at DPR ${dpr} no line pixel is between 35% and 65% grey`, async () => {
      const { data, w, h, l } = await render(dpr, box(40.37, 60.81, 201.13, 120.42), [140.2, 120.6]);
      let lit = 0, mid = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const v = data[(y * w + x) * 4]!;
          if (v < 8) continue;
          const cx = x / dpr, cy = y / dpr;
          // The round knob is antialiased by design; the anchor cross is drawn at 60%.
          if (Math.hypot(cx - l.knob.x, cy - l.knob.y) <= l.knob.r + 2) continue;
          if (Math.abs(cx - l.anchor[0]) <= CROSS + 1 && Math.abs(cy - l.anchor[1]) <= CROSS + 1) continue;
          lit++;
          if (v > 0.35 * 255 && v < 0.65 * 255) mid++;
        }
      expect(lit).toBeGreaterThan(400 * dpr);
      expect(mid, `${mid} of ${lit} lit pixels are half grey`).toBe(0);
    });
});

describe('V5: handle size and line width on screen', () => {
  for (const dpr of [1, 2])
    it(`at DPR ${dpr}: corner squares are 8 ± 0.5 px and the box edge is 1 device pixel`, async () => {
      const { data, w, l } = await render(dpr, box(60.2, 70.6, 180, 100), [150, 120]);
      const at = (x: number, y: number) => data[(y * w + x) * 4]!;
      // Along a row through the first corner square's middle: from its left outline pixel to its right one.
      const sq = l.corners[0]!;
      // Two px below the middle: the box's top edge runs through the middle row itself.
      const row = Math.round((sq.y + sq.size / 2 + 2) * dpr);
      let first = -1, last = -1;
      for (let x = Math.round((sq.x - 3) * dpr); x < Math.round((sq.x + sq.size + 3) * dpr); x++)
        if (at(x, row) > 128) {
          if (first < 0) first = x;
          last = x;
        }
      expect(Math.abs((last - first + 1) / dpr - 8)).toBeLessThanOrEqual(0.5);
      // Down a column through the top edge, halfway between corners: exactly one lit device pixel.
      const col = Math.round(((l.box[0]![0] + l.box[1]![0]) / 2) * dpr);
      let lit = 0;
      for (let y = 0; y < Math.round((l.box[0]![1] + 20) * dpr); y++) if (at(col, y) > 128) lit++;
      // The stem crosses the edge's middle: step aside from it.
      let lit2 = 0;
      for (let y = 0; y < Math.round((l.box[0]![1] + 20) * dpr); y++) if (at(col + Math.round(20 * dpr), y) > 128) lit2++;
      expect(lit2).toBe(1);
      expect(lit).toBeGreaterThanOrEqual(1);
    });
});

describe('render groups (2.5)', () => {
  it('the overlay is a render group; the camera container is not (its screen-space masks need it plain)', () => {
    const world = createCameraWorld({ Container });
    const overlay = createOverlay({ Container, Graphics });
    expect(world.isRenderGroup).toBe(false);
    expect(world.label).toBe('camera');
    expect(overlay.container.isRenderGroup).toBe(true);
  });
});

import pixelmatch from 'pixelmatch';
import { Application, Graphics, Rectangle } from 'pixi.js';
import { afterAll, describe, expect, it } from 'vitest';
import { contextAt } from '@/features/document/resolve';
import { unpack } from '@/features/geometry/pack';
import { fixed, stroke } from '@/test/shape-docs';
import { circle, star } from '../../../tests/fixtures/shapes/awkward';
import { compileStyle, type CompiledItem } from './compile';

const W = 256, H = 256;

function canvasPixels(items: CompiledItem[]): Uint8ClampedArray {
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  for (const item of items) {
    const p = new Path2D();
    for (const u of unpack(item.paths)) {
      p.moveTo(u.start[0], u.start[1]);
      for (const s of u.segments) p.bezierCurveTo(...s);
      if (u.closed) p.closePath();
    }
    ctx.fillStyle = '#fff';
    ctx.fill(p, item.fillRule);
  }
  return ctx.getImageData(0, 0, W, H).data;
}

let app: Application | null = null;
async function pixiPixels(items: CompiledItem[]): Promise<Uint8ClampedArray> {
  if (!app) {
    app = new Application();
    await app.init({ width: W, height: H, background: 0x000000, antialias: true, preference: 'webgl', autoStart: false, resolution: 1 });
  }
  app.stage.removeChildren().forEach(c => c.destroy());
  for (const item of items) {
    // Every compiled outline is its own closed shape (dashes and slices do not overlap).
    for (const u of unpack(item.paths)) {
      const g = new Graphics();
      g.moveTo(u.start[0], u.start[1]);
      for (const s of u.segments) g.bezierCurveTo(...s);
      g.closePath();
      g.fill(0xffffff);
      app.stage.addChild(g);
    }
  }
  app.render();
  return app.renderer.extract.pixels({ target: app.stage, frame: new Rectangle(0, 0, W, H) }).pixels as Uint8ClampedArray;
}

/** Pixels that differ beyond pixelmatch's 0.1 threshold, and how many pixels the stroke covers. */
async function compare(items: CompiledItem[]) {
  const a = canvasPixels(items);
  const b = await pixiPixels(items);
  // Pixi's extract leaves the background transparent outside what it drew: compare on black.
  for (let i = 0; i < b.length; i += 4) if (b[i + 3] === 0) b.set([0, 0, 0, 255], i);
  const differ = pixelmatch(a, b, undefined, W, H, { threshold: 0.1 });
  let covered = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i]! > 127) covered++;
  return { differ, covered };
}

afterAll(() => app?.destroy());

describe('a compiled stroke looks the same in Canvas 2D and Pixi', () => {
  const at = contextAt(0, 'o');
  const cases: [string, CompiledItem[]][] = [
    ['dashed circle', compileStyle([circle(128, 128, 90)], { items: [stroke(6, { dash: { array: [14, 8], offset: fixed(0), alignToCorners: false } })], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] }, at)],
    ['dashed star, round caps', compileStyle([star(128, 128, 100)], { items: [stroke(5, { cap: 'round', join: 'round', dash: { array: [20, 10], offset: fixed(3), alignToCorners: false } })], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] }, at)],
  ];
  for (const [name, items] of cases)
    it(name, async () => {
      expect(items[0]!.kind).toBe('fill');
      const { differ, covered } = await compare(items);
      expect(covered).toBeGreaterThan(1000);
      // Only edge pixels may differ (the two antialias differently): under 2% of the stroke.
      expect(differ / covered, `${differ} of ${covered} pixels differ`).toBeLessThan(0.02);
    });
});


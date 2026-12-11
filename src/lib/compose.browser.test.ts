import { describe, expect, it } from 'vitest';
import { compose } from './compose';

async function solid(w: number, h: number, colour: string): Promise<ImageBitmap> {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
  return createImageBitmap(c);
}

describe('compose (real canvas)', () => {
  it('draws layers bottom to top on the background', async () => {
    const out = new OffscreenCanvas(4, 4).getContext('2d', { willReadFrequently: true })!;
    compose(out, [{ bitmap: await solid(4, 4, '#ff0000'), opacity: 1, blend: 'normal' }, { bitmap: await solid(4, 4, '#0000ff'), opacity: 0.5, blend: 'normal' }], 'black');
    const [r, g, b, a] = out.getImageData(1, 1, 1, 1).data;
    expect(a).toBe(255);
    expect(g).toBe(0);
    expect(Math.abs(r! - 128)).toBeLessThanOrEqual(1);
    expect(Math.abs(b! - 128)).toBeLessThanOrEqual(1);
  });

  it('leaves a transparent background transparent', async () => {
    const out = new OffscreenCanvas(4, 4).getContext('2d', { willReadFrequently: true })!;
    compose(out, [{ bitmap: await solid(4, 4, '#ffffff'), opacity: 0, blend: 'normal' }], 'transparent');
    expect(out.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  });
});

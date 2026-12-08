import type { BlendMode } from '@/lib/document';

/** The preview's blend modes as 2D canvas compositing operations (the same formulas Pixi uses). */
const OPERATION: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
  add: 'lighter',
  screen: 'screen',
  multiply: 'multiply',
  overlay: 'overlay',
  difference: 'difference',
  lighten: 'lighten',
  darken: 'darken',
};

export interface ComposeItem {
  bitmap: ImageBitmap;
  opacity: number;
  blend: BlendMode;
}

export type Background = 'black' | 'transparent';

/**
 * Draws layers bottom to top onto `ctx`, each fitted inside the frame and centred, exactly as the
 * viewport places them on the artboard.
 */
export function compose(ctx: OffscreenCanvasRenderingContext2D, items: readonly ComposeItem[], background: Background): void {
  const { width: W, height: H } = ctx.canvas;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  if (background === 'black') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
  } else ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const { bitmap, opacity, blend } of items) {
    if (opacity <= 0 || !bitmap.width || !bitmap.height) continue;
    const s = Math.min(W / bitmap.width, H / bitmap.height);
    const w = bitmap.width * s;
    const h = bitmap.height * s;
    ctx.globalAlpha = Math.min(1, opacity);
    ctx.globalCompositeOperation = OPERATION[blend];
    ctx.drawImage(bitmap, (W - w) / 2, (H - h) / 2, w, h);
  }
  ctx.restore();
}

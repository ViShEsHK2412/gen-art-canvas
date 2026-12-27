import type { BlendMode } from '@/lib/document';
import { IDENTITY, placement, type LayerTransform, type Matrix } from '@/lib/transform';

/** The preview's blend modes as 2D canvas compositing operations (the same formulas Pixi uses). */
export const OPERATION: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
  add: 'lighter',
  screen: 'screen',
  multiply: 'multiply',
  overlay: 'overlay',
  difference: 'difference',
  lighten: 'lighten',
  darken: 'darken',
  'color-dodge': 'color-dodge',
  'color-burn': 'color-burn',
  'hard-light': 'hard-light',
  'soft-light': 'soft-light',
  exclusion: 'exclusion',
};

/** CSS mix-blend-mode for each blend, as SVG writes it ('add' is the canvas's lighter). */
export const CSS_BLEND: Record<BlendMode, string> = { normal: '', add: 'plus-lighter', screen: 'screen', multiply: 'multiply', overlay: 'overlay', difference: 'difference', lighten: 'lighten', darken: 'darken', 'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light', 'soft-light': 'soft-light', exclusion: 'exclusion' };

export interface ComposeItem {
  bitmap: ImageBitmap;
  opacity: number;
  blend: BlendMode;
  /** Where it sits on the artboard (default: fitted and centred). */
  transform?: LayerTransform;
  /** The layer above that masks it. */
  mask?: { bitmap: ImageBitmap; transform?: LayerTransform; inverted: boolean } | null;
}

export type Background = 'black' | 'transparent';

/**
 * Keeps `layer`'s pixels where `mask` is light (red × alpha, as the viewport's masks do), or where it
 * is dark when inverted. Both are RGBA of the same size. Self-contained: the web page export reuses it.
 */
export function applyMask(layer: Uint8ClampedArray, mask: Uint8ClampedArray, inverted: boolean): void {
  for (let i = 0; i < layer.length; i += 4) {
    let m = (mask[i]! * mask[i + 3]!) / 65025;
    if (inverted) m = 1 - m;
    layer[i + 3] = layer[i + 3]! * m;
  }
}

/** The layer's matrix on an output of W × H for an artboard of AW × AH. */
export function outputMatrix(bitmap: { width: number; height: number }, W: number, H: number, AW: number, AH: number, t: LayerTransform = IDENTITY): Matrix {
  const u = W / AW;
  const v = H / AH;
  const m = placement(bitmap.width, bitmap.height, AW, AH, t);
  return [m[0] * u, m[1] * v, m[2] * u, m[3] * v, m[4] * u, m[5] * v];
}

let scratch: [OffscreenCanvas, OffscreenCanvas] | null = null;
function scratchOf(W: number, H: number): [OffscreenCanvasRenderingContext2D, OffscreenCanvasRenderingContext2D] {
  if (!scratch || scratch[0].width !== W || scratch[0].height !== H) scratch = [new OffscreenCanvas(W, H), new OffscreenCanvas(W, H)];
  const a = scratch[0].getContext('2d', { willReadFrequently: true })!;
  const b = scratch[1].getContext('2d', { willReadFrequently: true })!;
  return [a, b];
}

/**
 * Draws layers bottom to top onto `ctx`, each placed on the artboard as the viewport places it:
 * fitted and centred, then moved, scaled and rotated; masked layers through their mask.
 * `artboard` is the artboard size in sketch units; the output may be larger (2× or 4× export).
 */
export function compose(ctx: OffscreenCanvasRenderingContext2D, items: readonly ComposeItem[], background: Background, artboard?: { width: number; height: number }): void {
  const { width: W, height: H } = ctx.canvas;
  const AW = artboard?.width ?? W;
  const AH = artboard?.height ?? H;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  if (background === 'black') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
  } else ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const { bitmap, opacity, blend, transform, mask } of items) {
    if (opacity <= 0 || !bitmap.width || !bitmap.height) continue;
    const m = outputMatrix(bitmap, W, H, AW, AH, transform);
    if (!mask || !mask.bitmap.width) {
      ctx.globalAlpha = Math.min(1, opacity);
      ctx.globalCompositeOperation = OPERATION[blend];
      ctx.setTransform(...m);
      ctx.drawImage(bitmap, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      continue;
    }
    // Masked: the layer and its mask, each placed on a scratch canvas, combined, then composited.
    const [a, b] = scratchOf(W, H);
    for (const c of [a, b]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, W, H);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
    }
    a.setTransform(...m);
    a.drawImage(bitmap, 0, 0);
    b.setTransform(...outputMatrix(mask.bitmap, W, H, AW, AH, mask.transform));
    b.drawImage(mask.bitmap, 0, 0);
    const layerPx = a.getImageData(0, 0, W, H);
    applyMask(layerPx.data, b.getImageData(0, 0, W, H).data, mask.inverted);
    a.putImageData(layerPx, 0, 0);
    ctx.globalAlpha = Math.min(1, opacity);
    ctx.globalCompositeOperation = OPERATION[blend];
    ctx.drawImage(a.canvas, 0, 0);
  }
  ctx.restore();
}

// Crisp replay's canvas side (1.16), loaded with Pixi rather than with the page. One crisp pass: for each layer on the canvas, the
// density the zoom needs; the live picture again when it is enough (exact at 100%), a cached crisp
// picture when there is one, otherwise a replay. See crisp.ts for when a pass runs.
import type { ImageSource as PixiImageSource, Sprite as PixiSprite, Texture as PixiTexture } from 'pixi.js';
import { owned } from '@/lib/perf';
import { crispDensity } from './crisp';
import { crispKey, pictureCache } from './picture-cache';

export interface CrispSlot {
  sprite: unknown;
  w: number;
  h: number;
  density: number;
  frame: number;
  version: number;
  crisp: string | null;
  base: ImageBitmap | null;
}

export interface CrispScene<S extends CrispSlot> {
  slots: Map<string, S>;
  setPicture(slot: S, bitmap: ImageBitmap, crisp: string | null): void;
  showBase(slot: S): void;
  requestRender(): void;
}

/** One crisp replay, for the timing tests: when the zoom last moved, when the replay started and ended. */
export interface CrispRun {
  asked: number;
  started: number;
  done: number;
  layers: { id: string; density: number; frame: number }[];
}

export interface CrispPass {
  k: number;
  dpr: number;
  asked: number;
  replay: (layerId: string, frame: number, density: number, signal: AbortSignal) => Promise<ImageBitmap>;
  signal: AbortSignal;
  /** False once the canvas plays or is gone: an answer then is dropped. */
  current: () => boolean;
}

/** Runs one pass; resolves when its replays are done, or null when nothing needed replaying. */
export function crispPass<S extends CrispSlot>(sc: CrispScene<S>, o: CrispPass): Promise<CrispRun> | null {
  const jobs: { id: string; slot: S; d: number; key: string; version: number; frame: number }[] = [];
  for (const [id, slot] of sc.slots) {
    if (!slot.sprite || !slot.w) continue;
    const d = crispDensity(o.k, o.dpr, slot.w, slot.h);
    if (d === slot.density) continue;
    // Zoomed back out to where the live picture is enough: it is shown again, so 100% stays exact.
    if (slot.crisp && slot.base && d === slot.base.width / slot.w) {
      sc.showBase(slot);
      continue;
    }
    // A live picture at least this sharp (no crisp needed).
    if (!slot.crisp && d <= slot.density) continue;
    // The slot's version changes with every live picture: a new value or frame is another picture.
    const key = crispKey(`${id}#${slot.version}`, slot.frame, d);
    const hit = pictureCache.get(key);
    if (hit) sc.setPicture(slot, hit.bitmap, key);
    else jobs.push({ id, slot, d, key, version: slot.version, frame: slot.frame });
  }
  sc.requestRender();
  if (!jobs.length) return null;
  const run: CrispRun = { asked: o.asked, started: performance.now(), done: 0, layers: jobs.map(j => ({ id: j.id, density: j.d, frame: j.frame })) };
  return Promise.allSettled(
    jobs.map(async j => {
      const bitmap = await o.replay(j.id, j.frame, j.d, o.signal);
      // Stale: the zoom moved on, the layer has a newer picture, or the canvas plays.
      if (o.signal.aborted || !o.current() || j.slot.version !== j.version || !j.slot.sprite) {
        bitmap.close();
        return;
      }
      pictureCache.set(j.key, bitmap);
      sc.setPicture(j.slot, bitmap, j.key);
      sc.requestRender();
    }),
  ).then(() => {
    run.done = performance.now();
    return run;
  });
}

/** A canvas layer's sprite and picture, as `slotPictures` changes them. */
export interface PictureSlot {
  sprite: PixiSprite | null;
  w: number;
  pw: number;
  ph: number;
  density: number;
  mips: boolean;
  crisp: string | null;
  base: ImageBitmap | null;
}

/**
 * Shows a picture on a layer's sprite on a new texture (its size or density changed). The same sprite
 * keeps its place, blend and mask. A crisp picture is the cache's (held while shown); the live one is
 * kept under it, and shown again by `showBase`.
 */
export function slotPictures<S extends PictureSlot>(pixi: { Texture: typeof PixiTexture; ImageSource: typeof PixiImageSource; Sprite: typeof PixiSprite }, fit: (slot: S) => void) {
  const swap = (slot: S, bitmap: ImageBitmap): ImageBitmap | undefined => {
    const texture = new pixi.Texture({ source: new pixi.ImageSource({ resource: bitmap, scaleMode: 'linear' }) });
    const sp = slot.sprite;
    if (!sp) {
      slot.sprite = new pixi.Sprite(texture);
      return undefined;
    }
    const old = sp.texture;
    const was = old.source.resource as ImageBitmap | undefined;
    sp.texture = texture;
    // Detached first: the bitmap's owner (the slot or the picture cache) closes it, not Pixi.
    old.source.resource = null as unknown as ImageBitmap;
    old.destroy(true);
    return was;
  };
  const measured = (slot: S, bitmap: ImageBitmap) => {
    slot.pw = bitmap.width;
    slot.ph = bitmap.height;
    slot.density = slot.w > 0 ? bitmap.width / slot.w : 1;
    slot.mips = false;
    fit(slot);
  };
  return {
    showBase(slot: S) {
      const base = slot.base;
      if (!base || !slot.crisp) return;
      swap(slot, base);
      pictureCache.release(slot.crisp);
      slot.crisp = null;
      slot.base = null;
      measured(slot, base);
    },
    setPicture(slot: S, bitmap: ImageBitmap, crisp: string | null) {
      const was = swap(slot, bitmap);
      if (slot.crisp) {
        // Off a crisp picture: the cache keeps it; a new live picture replaces the one kept under it.
        pictureCache.release(slot.crisp);
        if (!crisp && slot.base) {
          owned.remove(slot.base.width, slot.base.height);
          slot.base.close();
          slot.base = null;
        }
      } else if (crisp) {
        // Onto a crisp picture: the live one is kept under it.
        slot.base = was ?? null;
      } else if (was) {
        was.close();
        owned.remove(slot.pw, slot.ph);
      }
      slot.crisp = crisp;
      if (crisp) pictureCache.hold(crisp);
      else owned.add(bitmap.width, bitmap.height);
      measured(slot, bitmap);
    },
  };
}

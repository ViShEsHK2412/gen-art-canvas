// The settled layer's vector runs (1.15): one sprite per run the evaluator drew, placed over the world
// rect it covers and slotted between the sketch sprites in document order. The picture cache owns the
// bitmaps; a sprite only borrows one, and is remade when its run's picture changes.
import type { Container, ImageSource as PixiImageSource, Sprite as PixiSprite, Texture as PixiTexture } from 'pixi.js';
import type { Rect } from './display';

export interface RunView {
  cacheKey: string;
  /** The sketch layer the run sits directly above, or null at the bottom. */
  after: string | null;
  rect: Rect;
}

interface PixiParts {
  Sprite: typeof PixiSprite;
  Texture: typeof PixiTexture;
  ImageSource: typeof PixiImageSource;
}

export interface SettledLayer {
  /** Makes one sprite per run (reusing those whose picture is unchanged); returns true if any changed. */
  sync(runs: readonly RunView[]): boolean;
  /** The run sprites that sit directly above `after` (null: below every sketch layer), bottom to top. */
  above(after: string | null): PixiSprite[];
  /** Every run sprite, bottom to top. */
  all(): PixiSprite[];
  destroy(): void;
}

export function createSettledLayer(pixi: PixiParts, picture: (key: string) => ImageBitmap | undefined): SettledLayer {
  let runs: { view: RunView; sprite: PixiSprite }[] = [];

  const make = (view: RunView, bitmap: ImageBitmap) => {
    const sprite = new pixi.Sprite(new pixi.Texture({ source: new pixi.ImageSource({ resource: bitmap, scaleMode: 'linear' }) }));
    sprite.label = `run ${view.cacheKey}`;
    return sprite;
  };
  const place = (sprite: PixiSprite, r: Rect) => {
    sprite.position.set(r.x, r.y);
    sprite.width = r.w;
    sprite.height = r.h;
  };
  const drop = (sprite: PixiSprite) => {
    (sprite.parent as Container | null)?.removeChild(sprite);
    // The bitmap belongs to the picture cache: free the GPU copy, leave the bitmap to its owner.
    sprite.texture.source.resource = null as unknown as ImageBitmap;
    sprite.destroy({ texture: true, textureSource: true });
  };

  return {
    sync(next) {
      const old = new Map(runs.map(r => [r.view.cacheKey, r]));
      let changed = next.length !== runs.length;
      const out: typeof runs = [];
      for (const view of next) {
        const had = old.get(view.cacheKey);
        if (had) {
          old.delete(view.cacheKey);
          if (had.view.after !== view.after) changed = true;
          had.view = view;
          place(had.sprite, view.rect);
          out.push(had);
          continue;
        }
        const bitmap = picture(view.cacheKey);
        if (!bitmap) continue;
        const sprite = make(view, bitmap);
        place(sprite, view.rect);
        out.push({ view, sprite });
        changed = true;
      }
      for (const r of old.values()) drop(r.sprite);
      runs = out;
      return changed;
    },
    above: after => runs.filter(r => r.view.after === after).map(r => r.sprite),
    all: () => runs.map(r => r.sprite),
    destroy() {
      for (const r of runs) drop(r.sprite);
      runs = [];
    },
  };
}

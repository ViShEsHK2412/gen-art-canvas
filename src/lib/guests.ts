import type { Layer } from './document';
import type { P5Major } from './presets';

/** Versions of the vendored guest libraries (scripts/vendor.mjs copies them unmodified to /vendor). */
export const P5_VERSIONS = { '2': __P5_VERSION__, '1': __P5_V1_VERSION__, q5: __Q5_VERSION__ } as const;
export const P5_VERSION = P5_VERSIONS['2'];
export const p5Url = (major: P5Major) => (major === 'q5' ? `/vendor/q5@${__Q5_VERSION__}/q5.js` : `/vendor/p5@${P5_VERSIONS[major]}/p5.min.js`);
export const PIXI_URL = `/vendor/pixi.js@${__PIXI_VERSION__}/pixi.min.js`;
/** The guest library a layer loads before its code: p5 (or q5), Pixi, or none for Canvas 2D. */
export const guestUrl = (layer: Pick<Layer, 'runtime' | 'p5'>) => (layer.runtime === 'p5' ? p5Url(layer.p5) : layer.runtime === 'pixi' ? PIXI_URL : '');

/// <reference types="vite/client" />

/** p5 version from node_modules, injected by vite.config.ts. */
declare const __P5_VERSION__: string;
/** p5 1.x version (installed as p5-v1), injected by vite.config.ts. */
declare const __P5_V1_VERSION__: string;
/** Pixi version, for the vendored browser build the Pixi sketch runtime loads. */
declare const __PIXI_VERSION__: string;
/** q5 version, offered as a faster alternative to p5 on p5 layers. */
declare const __Q5_VERSION__: string;
/** Installed version of each add-on library package (src/lib/libraries.json), injected by vite.config.ts. */
declare const __LIBRARY_VERSIONS__: Record<string, string>;

/** gifenc ships without types: the parts the GIF export uses. */
declare module 'gifenc' {
  export type Palette = number[][];
  export interface Encoder {
    writeFrame(index: Uint8Array, width: number, height: number, opts?: { palette?: Palette; delay?: number; repeat?: number; transparent?: boolean }): void;
    finish(): void;
    bytes(): Uint8Array;
  }
  export function GIFEncoder(): Encoder;
  export function quantize(rgba: Uint8ClampedArray | Uint8Array, maxColors: number, opts?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }): Palette;
  export function applyPalette(rgba: Uint8ClampedArray | Uint8Array, palette: Palette, format?: 'rgb565' | 'rgb444' | 'rgba4444'): Uint8Array;
  /** The index of the palette colour nearest `pixel` ([r, g, b]), by squared RGB distance. */
  export function nearestColorIndex(colors: Palette, pixel: number[]): number;
}

/** pixi.js's advanced blend modes: a side-effect module with no types, imported for its effect. */
declare module 'pixi.js/advanced-blend-modes';

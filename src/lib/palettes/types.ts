/** Where a palette comes from: a vendored library, or our own few. */
export type PaletteSource = 'chromotome' | 'wada' | 'riso' | 'gac';

/**
 * A palette as sketches read it: `params.palette.background`, `.ink`, `.accents` and `.weights`.
 * Accents are picked by weight, so a small weight makes a rare colour. Colours are `#rrggbb`.
 */
export type Palette = {
  id: string;
  name: string;
  background: string;
  ink: string;
  accents: string[];
  weights: number[];
  source: PaletteSource;
  licence: string;
};

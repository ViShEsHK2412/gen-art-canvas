import { clampChroma, formatHex, wcagContrast, type Oklch } from '@/design-system/culori';
import type { Palette } from './types';

export type Scheme = 'analogous' | 'complementary' | 'triad' | 'accent';

export const SCHEMES: readonly { value: Scheme; label: string }[] = [
  { value: 'analogous', label: 'Analogous' },
  { value: 'complementary', label: 'Complementary' },
  { value: 'triad', label: 'Triad' },
  { value: 'accent', label: 'One accent' },
];

// Hue offsets in degrees from the base hue, per scheme.
const HUES: Record<Scheme, number[]> = {
  analogous: [-30, 0, 30],
  complementary: [0, 180, 20],
  triad: [0, 120, 240],
  accent: [0],
};

const hex = (l: number, c: number, h: number) => formatHex(clampChroma({ mode: 'oklch', l, c, h: ((h % 360) + 360) % 360 } satisfies Oklch, 'oklch'));

/**
 * A palette in OKLCH from a base hue (0–360). Light paper with dark ink, or the other way round
 * when `dark`. Accents keep a lightness that reads on the paper; the last accent is rarer. The ink
 * always has a contrast of at least 4.5:1 with the background.
 */
export function generatePalette(scheme: Scheme, hue: number, dark = false): Palette {
  const background = dark ? hex(0.2, 0.02, hue) : hex(0.96, 0.015, hue);
  let ink = dark ? hex(0.95, 0.02, hue) : hex(0.24, 0.03, hue);
  // The chroma clamp can shift lightness a little: fall back to near-black or near-white.
  if (wcagContrast(ink, background) < 4.5) ink = dark ? '#f5f5f5' : '#151515';
  const accents = HUES[scheme].map((o, i) => hex(dark ? 0.74 : 0.62, 0.15 - i * 0.02, hue + o));
  const weights = accents.map((_, i) => (i === accents.length - 1 && accents.length > 1 ? 0.4 : 1));
  const name = `${SCHEMES.find(s => s.value === scheme)!.label} ${Math.round(hue)}°${dark ? ' dark' : ''}`;
  return { id: `gac/generated-${scheme}-${Math.round(hue)}${dark ? '-dark' : ''}`, name, background, ink, accents, weights, source: 'gac', licence: 'MIT' };
}

import type { Artboard } from './document';

/** The artboard size choices, in the order the inspector lists them. */
export const ARTBOARD_SIZES = [
  { value: 'auto', label: 'Match bottom layer' },
  { value: '1080x1080', label: 'Square · 1080 × 1080' },
  { value: '1080x1350', label: 'Portrait 4:5 · 1080 × 1350' },
  { value: '1080x1920', label: 'Story 9:16 · 1080 × 1920' },
  { value: '1920x1080', label: 'HD · 1920 × 1080' },
  { value: '3840x2160', label: '4K · 3840 × 2160' },
  { value: '2560x1440', label: 'Wallpaper · 2560 × 1440' },
  { value: '2480x3508', label: 'A4 · 2480 × 3508' },
  { value: '3508x4961', label: 'A3 · 3508 × 4961' },
  { value: '1500x500', label: 'Banner · 1500 × 500' },
  { value: 'custom', label: 'Custom' },
] as const;
export type ArtboardChoice = (typeof ARTBOARD_SIZES)[number]['value'];

export const SIDE_MIN = 1;
export const SIDE_MAX = 16384;

/** The choice that names this artboard: a preset, "auto", or Custom for any other size (old 800² projects). */
export function choiceFor(artboard: Artboard): ArtboardChoice {
  if (artboard === 'auto') return 'auto';
  const key = `${artboard.width}x${artboard.height}`;
  return ARTBOARD_SIZES.find(s => s.value === key)?.value ?? 'custom';
}

/** The size a preset stands for; null for auto and Custom. */
export function sizeOf(choice: ArtboardChoice): { width: number; height: number } | null {
  const m = /^(\d+)x(\d+)$/.exec(choice);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

/** A typed side as a whole number within 1–16384, and whether it had to be changed to fit. */
export function clampSide(n: number): { value: number; clamped: boolean } {
  const whole = Math.round(n);
  const value = Math.min(SIDE_MAX, Math.max(SIDE_MIN, Number.isFinite(whole) ? whole : SIDE_MIN));
  return { value, clamped: value !== whole };
}

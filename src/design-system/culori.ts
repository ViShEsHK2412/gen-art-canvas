import { converter, formatHex, formatHex8, interpolate, modeA98, modeHsl, modeHwb, modeLab, modeLab65, modeLch, modeLch65, modeLrgb, modeOklab, modeOklch, modeP3, modeProphoto, modeRec2020, modeRgb, modeXyz50, modeXyz65, parse, useMode as registerMode, clampChroma, wcagContrast } from 'culori/fn';

// culori's main entry registers every colour space it knows (cubehelix, okhsv, itp…), about 15 KB gzip
// on first load. This registers the CSS Color 4 spaces only, so `parse` still reads anything a person
// can type in CSS (hex, names, rgb, hsl, hwb, lab, lch, oklab, oklch, color(display-p3 …), …).
for (const mode of [modeRgb, modeLrgb, modeHsl, modeHwb, modeLab, modeLab65, modeLch, modeLch65, modeOklab, modeOklch, modeXyz50, modeXyz65, modeP3, modeA98, modeProphoto, modeRec2020]) registerMode(mode);

export const oklch = converter('oklch');
export { clampChroma, formatHex, formatHex8, interpolate, parse, wcagContrast };
export type { Oklch } from 'culori/fn';

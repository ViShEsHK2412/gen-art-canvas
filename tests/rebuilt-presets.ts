/**
 * Presets rebuilt to the preset rules (phase-0.md, "Preset rules for steps 0.16–0.23"), in the order
 * steps 0.21–0.23 rebuild them. The shared rule test and the preset goldens cover exactly these.
 */
export const REBUILT_PRESETS: readonly string[] = ['geo-flow-lines', 'geo-contours', 'geo-subdivision', 'geo-voronoi-cells', 'geo-offset-rings', 'geo-lsystem', 'geo-life', 'pencil-study', 'geo-boids', 'geo-stipple', 'noise-grid', 'geo-attractor', 'geo-joy'];

/** Values that make a looping preset move, so its loop check compares two different-looking frames. */
export const LOOP_VALUES: Readonly<Record<string, Record<string, number | boolean | string>>> = {
  'geo-contours': { drift: 1 },
  'geo-offset-rings': { march: true },
  'geo-lsystem': {},
  'geo-attractor': { drift: true },
  'geo-joy': {},
};

/**
 * Presets that change for ever by design (simulations), so neither loop nor still. Their check is
 * instead that a frame reached by jumping to it equals the same frame reached by playing. The value
 * is the last frame checked: every frame up to it is drawn twice, so slower presets check less far.
 */
export const EVOLVING: Readonly<Record<string, number>> = { 'geo-life': 500, 'geo-boids': 200, 'geo-stipple': 200, 'noise-grid': 200 };

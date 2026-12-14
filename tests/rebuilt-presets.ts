/**
 * Presets rebuilt to the preset rules (phase-0.md, "Preset rules for steps 0.16–0.23"), in the order
 * steps 0.21–0.23 rebuild them. The shared rule test and the preset goldens cover exactly these.
 */
export const REBUILT_PRESETS: readonly string[] = ['geo-flow-lines', 'geo-contours', 'geo-subdivision', 'geo-voronoi-cells', 'geo-offset-rings', 'geo-lsystem'];

/** Values that make a looping preset move, so its loop check compares two different-looking frames. */
export const LOOP_VALUES: Readonly<Record<string, Record<string, number | boolean | string>>> = {
  'geo-contours': { drift: 1 },
  'geo-offset-rings': { march: true },
  'geo-lsystem': {},
};

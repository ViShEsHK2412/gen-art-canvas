/** A document with one still canvas layer, for the display-quality tests. */
export function stillDoc(name: string, body: string, opts: { alpha?: string; x?: number } = {}) {
  const code = `export const size = [1080, 1080];
export function draw({ ctx, width, height }) {
  const img = ctx.createImageData(width, height);
  const d = img.data;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const v = ${body};
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = ${opts.alpha ?? '255'};
  }
  ctx.putImageData(img, 0, 0);
}`;
  return {
    format: 'gen-art-canvas',
    version: 1,
    name,
    savedAt: '2026-12-12T00:00:00.000Z',
    artboard: { width: 1080, height: 1080 },
    duration: 600,
    loop: true,
    tracks: [],
    layers: [{ id: 'still', name, runtime: 'canvas', p5: '2', code, seed: 1, visible: true, locked: false, opacity: 1, blend: 'normal', values: {}, transform: { x: opts.x ?? 0, y: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 } }],
  };
}

/** 1 px white lines every 3 px, both ways: at exactly 1/3 zoom, unfiltered sampling flickers as it pans. */
export const LINES = stillDoc('Lines', '(x % 3 === 0 || y % 3 === 0) ? 255 : 0');
/** Every art pixel a different grey from its neighbours: for checking sharp pixels when zoomed in. */
export const PIXELS = stillDoc('Pixels', '((x * 7 + y * 13) % 5) * 60');

/** Solid white moved half off the artboard to the right: for Clip versus Dim. */
export const HALF_OFF = stillDoc('Half off', '255', { x: 540 });
/** White squares on transparency: for the checkerboard. */
export const SPOTS = stillDoc('Spots', '255', { alpha: '((x >> 5) + (y >> 5)) % 2 ? 255 : 0' });
/** One solid grey (200): the HUD's colour readout must say exactly that. */
export const SOLID = stillDoc('Solid', '200');

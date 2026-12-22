// Design tokens as colours Pixi can read.

/**
 * A colour token as #rrggbb: Pixi cannot read oklch(), so the browser converts it on a 1 px canvas. Read
 * on `el` for tokens a container sets (the canvas frame's ink follows its ground).
 */
export function cssColor(name: string, el: Element = document.documentElement): string {
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  const c = new OffscreenCanvas(1, 1).getContext('2d');
  if (!c || !raw) return '#000000';
  c.fillStyle = raw;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map(v => v!.toString(16).padStart(2, '0')).join('')}`;
}

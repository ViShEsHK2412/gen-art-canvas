// Cursors that turn with the selection (2.10): a resize arrow along any angle and a rotate arrow round
// any corner, drawn as small SVGs (black with a white edge, as system cursors are).

const svg = (body: string, deg: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><g transform='rotate(${deg.toFixed(1)} 12 12)'>${body}</g></svg>`)}") 12 12`;

const ARROW = `<path d='M3 12l4-4v3h10V8l4 4-4 4v-3H7v3z' fill='black' stroke='white' stroke-width='1.2' stroke-linejoin='round'/>`;
const TURN = `<path d='M6 18V11a5 5 0 0 1 5-5h3V3l5 4.5-5 4.5V9h-3a2 2 0 0 0-2 2v7z' fill='black' stroke='white' stroke-width='1.2' stroke-linejoin='round'/>`;

/** A two-way resize arrow along `deg` (0: left–right). */
export const resizeCursor = (deg: number) => `${svg(ARROW, deg)}, ${fallback(deg)}`;
/** A rotate arrow turned by `deg`. */
export const rotateCursor = (deg: number) => `${svg(TURN, deg)}, grab`;

function fallback(deg: number): string {
  const a = ((Math.round(deg / 45) % 4) + 4) % 4;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][a]!;
}

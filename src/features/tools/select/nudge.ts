// Arrow-key nudges for the whole selection (2.9). Held repeats make one undo step: the entry stays
// open until 1 s after the last nudge or 250 ms after the key comes up (Penpot), whichever is first.

export const NUDGE_MERGE_MS = 1000;
const KEY_UP_GAP_MS = 250;

/** The art px an arrow moves: 1, or 10 with Shift; null for any other key. */
export function nudgeDelta(code: string, shift: boolean): [number, number] | null {
  const d = shift ? 10 : 1;
  switch (code) {
    case 'ArrowLeft':
      return [-d, 0];
    case 'ArrowRight':
      return [d, 0];
    case 'ArrowUp':
      return [0, -d];
    case 'ArrowDown':
      return [0, d];
    default:
      return null;
  }
}

/** The merge key for each nudge: a new one once the arrows have been up for 250 ms. */
export function createNudgeMerge(now: () => number = () => performance.now()) {
  let run = 0;
  let upAt: number | null = null;
  return {
    key(ids: readonly string[]): string {
      if (upAt !== null && now() - upAt > KEY_UP_GAP_MS) run++;
      upAt = null;
      return `nudge:${run}:${ids.join(',')}`;
    },
    keyUp() {
      upAt = now();
    },
  };
}

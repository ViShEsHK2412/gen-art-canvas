/** How many seeds the dice remember per layer. */
export const SEED_HISTORY = 20;

export type SeedHistory = { seeds: readonly number[]; at: number };

/**
 * The seeds a layer's dice have visited this session, and where it stands among them. Rolling drops
 * anything after the current place (like undo) and keeps the last 20. Not saved with the project.
 */
export function rolled(h: SeedHistory | undefined, current: number, next: number): SeedHistory {
  const base = h && h.seeds[h.at] === current ? h.seeds.slice(0, h.at + 1) : [...(h ? h.seeds.slice(0, h.at + 1) : []), current];
  const seeds = [...base, next].slice(-SEED_HISTORY);
  return { seeds, at: seeds.length - 1 };
}

/** One step back (-1) or forward (+1), or null at either end. */
export function stepped(h: SeedHistory | undefined, by: -1 | 1): SeedHistory | null {
  if (!h) return null;
  const at = h.at + by;
  return at < 0 || at >= h.seeds.length ? null : { seeds: h.seeds, at };
}

const store = new Map<string, SeedHistory>();
const listeners = new Set<() => void>();

/** The session store, one history per layer id. */
export const seedHistories = {
  get: (id: string) => store.get(id),
  set(id: string, h: SeedHistory) {
    store.set(id, h);
    for (const l of listeners) l();
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

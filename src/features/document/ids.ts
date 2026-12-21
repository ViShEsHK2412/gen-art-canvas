// Ids for new things in a v2 document. Objects keep their v1 ids when migrated; anything made after
// that gets `<prefix>-<time36>-<seq36>`: the time keeps ids from two sessions apart, the sequence
// keeps ids from one millisecond apart.

/** What an id names: o object, k key, x extra, s style item, p path, m modifier. */
export type IdPrefix = 'o' | 'k' | 'x' | 's' | 'p' | 'm';

let seq = 0;

/** A new id, unique in this session and practically unique across sessions. */
export function newId(prefix: IdPrefix = 'o', now = Date.now()): string {
  seq += 1;
  return `${prefix}-${now.toString(36)}-${seq.toString(36)}`;
}

/** An id not yet in `taken`: for pasted or duplicated objects whose ids may clash. */
export function freshId(taken: { has(id: string): boolean }, prefix: IdPrefix = 'o'): string {
  let id = newId(prefix);
  while (taken.has(id)) id = newId(prefix);
  return id;
}

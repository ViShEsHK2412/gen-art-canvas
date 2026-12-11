// Shared test helpers. Not imported by app code.

/** FNV-1a over the bytes: a stable fingerprint of a picture, for "same pixels" checks. */
export function hashPixels(data: ArrayLike<number>): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i]!;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

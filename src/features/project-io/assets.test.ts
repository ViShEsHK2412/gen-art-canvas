import { describe, expect, it } from 'vitest';
import { assetFileName, getAsset, hashOf, putAsset, type AssetDir } from './assets';

/** An in-memory directory, shaped like the File System Access handles assets use. */
function memoryDir(): AssetDir & { files: Map<string, Blob> } {
  const files = new Map<string, Blob>();
  const dir = (prefix: string): AssetDir => ({
    getDirectoryHandle: async name => dir(`${prefix}${name}/`),
    getFileHandle: async (name, o) => {
      const key = `${prefix}${name}`;
      if (!files.has(key) && !o?.create) throw new DOMException('missing', 'NotFoundError');
      return {
        getFile: async () => files.get(key)!,
        createWritable: async () => ({ write: async (b: Blob) => void files.set(key, b), close: async () => {} }),
      };
    },
  });
  return Object.assign(dir(''), { files });
}

describe('assets as files', () => {
  it('the hash is the SHA-256 of the bytes, stable, and the same blob is stored once', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    expect(await hashOf(blob)).toBe('9f64a747e1b97f131fabb6b447296c9b6f0201e79fb3c5356e6c77e89b6a806a');
    const root = memoryDir();
    const a = await putAsset(root, blob, 'dots.png');
    const b = await putAsset(root, new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }), 'again.png');
    expect(a.hash).toBe(b.hash);
    expect(root.files.size).toBe(1);
    expect([...root.files.keys()]).toEqual([`assets/${assetFileName(a)}`]);
    expect(a).toMatchObject({ mime: 'image/png', bytes: 4, name: 'dots.png' });
    expect(await (await getAsset(root, a))!.arrayBuffer()).toEqual(await blob.arrayBuffer());
    expect(await getAsset(root, { hash: 'f'.repeat(64), mime: 'image/png' })).toBeNull();
  });
});

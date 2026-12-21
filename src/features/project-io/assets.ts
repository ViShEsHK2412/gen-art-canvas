// Assets as files (Phase 1, 1.6): an image or font is stored once, named by the SHA-256 of its bytes,
// under `assets/<sha256>.<ext>`: in the browser's private file system (OPFS) while editing, and copied
// into a project folder on save. The document keeps only `{hash, name, mime, bytes}` (AssetRef).
import type { AssetRef } from '@/features/document/types';

/** The part of a directory handle assets need (a FileSystemDirectoryHandle, or a test double). */
export interface AssetDir {
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<AssetDir>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ getFile(): Promise<Blob>; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> }>;
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'font/woff2': 'woff2',
  'font/woff': 'woff',
  'font/ttf': 'ttf',
  'font/otf': 'otf',
};

/** The file name of an asset inside `assets/`. */
export const assetFileName = (ref: Pick<AssetRef, 'hash' | 'mime'>) => `${ref.hash}.${EXT[ref.mime] ?? 'bin'}`;

/** SHA-256 of the bytes, as 64 lowercase hex digits. */
export async function hashOf(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function exists(dir: AssetDir, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/** Stores a blob once (by its hash) under `root/assets/`, and returns its reference. */
export async function putAsset(root: AssetDir, blob: Blob, name: string): Promise<AssetRef> {
  const hash = await hashOf(blob);
  const mime = blob.type || 'application/octet-stream';
  const ref: AssetRef = { hash, name: name.slice(0, 120) || hash.slice(0, 12), mime, bytes: blob.size };
  const dir = await root.getDirectoryHandle('assets', { create: true });
  const file = assetFileName(ref);
  if (!(await exists(dir, file))) {
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(blob);
    await w.close();
  }
  return ref;
}

/** An asset's bytes, or null when `root/assets/` does not have it. */
export async function getAsset(root: AssetDir, ref: Pick<AssetRef, 'hash' | 'mime'>): Promise<Blob | null> {
  try {
    const dir = await root.getDirectoryHandle('assets');
    return await (await dir.getFileHandle(assetFileName(ref))).getFile();
  } catch {
    return null;
  }
}

/**
 * Copies the document's assets from one place to another (OPFS → a project folder on save, and back
 * on open). Returns the names of those `from` does not have, for the open/save note.
 */
export async function copyAssets(from: AssetDir, to: AssetDir, refs: readonly AssetRef[]): Promise<string[]> {
  const missing: string[] = [];
  for (const ref of refs) {
    const blob = await getAsset(from, ref);
    if (blob) await putAsset(to, new Blob([blob], { type: ref.mime }), ref.name);
    else missing.push(ref.name);
  }
  return missing;
}

/** The editing copy of assets: the browser's private file system. */
export const editingAssets = async (): Promise<AssetDir> => (await navigator.storage.getDirectory()) as unknown as AssetDir;

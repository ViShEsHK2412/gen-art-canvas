// Where projects live: project folders on disk through the File System Access API (Chrome, Edge), and
// single files through browser-fs-access (a save dialog where there is one, a download and a file
// input elsewhere). Everything is saved as version 2 (1.6); version 1 files still open, through the
// migration. Opening and the autosave run in the project worker (1.20: project-load.ts,
// autosave-worker.ts); this file keeps the pickers and the saves the user asks for.
import { fileOpen, fileSave } from 'browser-fs-access';
import { toProjectV2 } from '@/features/document/project-v2';
import type { DocumentV2 } from '@/features/document/types';
import { ProjectError } from '@/lib/project-file';
import { copyAssets, editingAssets, type AssetDir } from './assets';

export type { Opened } from './project-load';

type DirHandle = FileSystemDirectoryHandle;
interface PickerWindow {
  showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<DirHandle>;
}
export const canUseFolders = () => typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function';

// ---- project folders -------------------------------------------------------------------------
async function writeText(dir: DirHandle, path: string, text: string) {
  const parts = path.split('/');
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
  const w = await (await d.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

export async function pickFolder(): Promise<DirHandle> {
  return (window as unknown as PickerWindow).showDirectoryPicker!({ mode: 'readwrite', id: 'gen-art-canvas-project' });
}

/**
 * project.json (version 2), one readable .js file per sketch, and the document's assets. Returns the
 * names of assets the editing copy no longer has (they could not be saved).
 */
export async function saveToFolder(dir: DirHandle, doc: DocumentV2, name: string): Promise<string[]> {
  const { project, files } = toProjectV2(doc, { inline: false, name });
  for (const [path, code] of Object.entries(files)) await writeText(dir, path, code);
  const missing = Object.keys(doc.assets).length ? await copyAssets(await editingAssets(), dir as unknown as AssetDir, Object.values(doc.assets)) : [];
  await writeText(dir, 'project.json', `${JSON.stringify(project, null, 2)}\n`);
  return missing;
}

// ---- single file -------------------------------------------------------------------------------
const fileName = (name: string) => `${name.replace(/[^\w -]+/g, '').trim() || 'project'}.gac.json`;

/** One .gac.json file with the code inline. A project with assets needs a folder (a zip comes in Phase 6). */
export async function saveSingleFile(doc: DocumentV2, name: string): Promise<void> {
  if (Object.keys(doc.assets).length) throw new ProjectError('This project has images or fonts, which a single file cannot hold. Save it to a folder instead (Chrome or Edge).');
  const blob = new Blob([`${JSON.stringify(toProjectV2(doc, { inline: true, name }).project, null, 2)}\n`], { type: 'application/json' });
  await fileSave(blob, { fileName: fileName(name), extensions: ['.json'], description: 'gen-art-canvas project' });
}

/** Asks for a .gac.json file (opened by the project worker). */
export const pickProjectFile = (): Promise<File> => fileOpen({ extensions: ['.json'], mimeTypes: ['application/json'], description: 'gen-art-canvas project' });

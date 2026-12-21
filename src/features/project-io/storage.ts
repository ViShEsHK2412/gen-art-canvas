// Where projects live: autosave in the browser's private file system (OPFS), project folders on disk
// through the File System Access API (Chrome, Edge), and single files through browser-fs-access
// (a save dialog where there is one, a download and a file input elsewhere). Everything is saved as
// version 2 (1.6); version 1 files still open, through the migration.
import { fileOpen, fileSave } from 'browser-fs-access';
import type { Migrated } from '@/features/document/migrate';
import { fromProject, toProjectV2 } from '@/features/document/project-v2';
import type { DocumentV2 } from '@/features/document/types';
import { ProjectError } from '@/lib/project-file';
import { copyAssets, editingAssets, type AssetDir } from './assets';

const AUTOSAVE = 'autosave.gac.json';

type DirHandle = FileSystemDirectoryHandle;
interface PickerWindow {
  showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<DirHandle>;
}
export const canUseFolders = () => typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function';

/** What opening gives: the document and its session, the project's name, and what was repaired. */
export type Opened = Migrated & { name: string };
const opened = (m: Migrated): Opened => ({ ...m, name: m.doc.name || 'Untitled project' });

const noCode = (message: string) => () => Promise.reject(new ProjectError(message));

// ---- autosave --------------------------------------------------------------------------------
export async function writeAutosave(doc: DocumentV2, name: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const file = await root.getFileHandle(AUTOSAVE, { create: true });
  const w = await file.createWritable();
  await w.write(JSON.stringify(toProjectV2(doc, { inline: true, name }).project));
  await w.close();
}

/** The last autosave (version 1 or 2), or null when there is none or it cannot be read. */
export async function readAutosave(): Promise<Opened | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const file = await (await root.getFileHandle(AUTOSAVE)).getFile();
    return opened(await fromProject(JSON.parse(await file.text()), noCode('inline')));
  } catch {
    return null; // no autosave yet, or unreadable: start fresh
  }
}

export async function clearAutosave(): Promise<void> {
  try {
    await (await navigator.storage.getDirectory()).removeEntry(AUTOSAVE);
  } catch {
    // nothing to clear
  }
}

// ---- project folders -------------------------------------------------------------------------
async function writeText(dir: DirHandle, path: string, text: string) {
  const parts = path.split('/');
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
  const w = await (await d.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}

async function readText(dir: DirHandle, path: string): Promise<string> {
  const parts = path.split('/').filter(Boolean);
  if (parts.some(p => p === '..')) throw new ProjectError(`${path} points outside the project folder.`);
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  return (await (await d.getFileHandle(parts.at(-1)!)).getFile()).text();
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

export async function openFolder(dir: DirHandle): Promise<Opened> {
  let json: string;
  try {
    json = await readText(dir, 'project.json');
  } catch {
    throw new ProjectError(`The folder "${dir.name}" has no project.json. Choose a folder saved by gen-art-canvas.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new ProjectError('project.json is not valid JSON. It may have been edited by hand; check it in a text editor.');
  }
  const m = opened(await fromProject(raw, path => readText(dir, path)));
  // The folder's assets become the editing copy.
  const refs = Object.values(m.doc.assets);
  if (refs.length) {
    const missing = await copyAssets(dir as unknown as AssetDir, await editingAssets(), refs);
    if (missing.length) m.problems.push(`These files are missing from the folder's assets: ${missing.join(', ')}.`);
  }
  return m;
}

// ---- single file -------------------------------------------------------------------------------
const fileName = (name: string) => `${name.replace(/[^\w -]+/g, '').trim() || 'project'}.gac.json`;

/** One .gac.json file with the code inline. A project with assets needs a folder (a zip comes in Phase 6). */
export async function saveSingleFile(doc: DocumentV2, name: string): Promise<void> {
  if (Object.keys(doc.assets).length) throw new ProjectError('This project has images or fonts, which a single file cannot hold. Save it to a folder instead (Chrome or Edge).');
  const blob = new Blob([`${JSON.stringify(toProjectV2(doc, { inline: true, name }).project, null, 2)}\n`], { type: 'application/json' });
  await fileSave(blob, { fileName: fileName(name), extensions: ['.json'], description: 'gen-art-canvas project' });
}

/** Asks for a .gac.json file and opens it. */
export async function openSingleFile(): Promise<Opened & { fileName: string }> {
  const file = await fileOpen({ extensions: ['.json'], mimeTypes: ['application/json'], description: 'gen-art-canvas project' });
  return { ...(await openProjectFile(file)), fileName: file.name };
}

export async function openProjectFile(file: File): Promise<Opened> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new ProjectError(`${file.name} is not a project file (it is not JSON).`);
  }
  return opened(await fromProject(raw, noCode('This single-file project is missing code for a layer.')));
}

// Reading and writing projects where the project worker runs them (1.20): no DOM, no pickers. The
// autosave is a project folder of its own in the browser's private file system (OPFS):
//   autosave/project.json        version 2, code by `file` path
//   autosave/sketches/<slug>.js  each sketch's code, written only when it changed
// Assets are not copied: the editing copy already keeps them by hash (assets.ts).
import type { Migrated } from '@/features/document/migrate';
import { fromProject, toProjectV2 } from '@/features/document/project-v2';
import type { DocumentV2 } from '@/features/document/types';
import { ProjectError } from '@/lib/project-file';
import { copyAssets, editingAssets, type AssetDir } from './assets';

type DirHandle = FileSystemDirectoryHandle;

/** What opening gives: the document and its session, the project's name, and what was repaired. */
export type Opened = Migrated & { name: string };
export const opened = (m: Migrated): Opened => ({ ...m, name: m.doc.name || 'Untitled project' });

export const AUTOSAVE_DIR = 'autosave';
/** Phase 0 to 1.19's autosave: one file with the code inline. Migrated once, then kept as a backup. */
export const OLD_AUTOSAVE = 'autosave.gac.json';
export const OLD_AUTOSAVE_BACKUP = 'autosave.v1.bak.json';

const noCode = (message: string) => () => Promise.reject(new ProjectError(message));

export async function readText(dir: DirHandle, path: string): Promise<string> {
  const parts = path.split('/').filter(Boolean);
  if (parts.some(p => p === '..')) throw new ProjectError(`${path} points outside the project folder.`);
  let d = dir;
  for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  return (await (await d.getFileHandle(parts.at(-1)!)).getFile()).text();
}

// ---- opening -------------------------------------------------------------------------------------
export async function openFolderIn(dir: DirHandle): Promise<Opened> {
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

export async function openFileIn(file: File): Promise<Opened> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new ProjectError(`${file.name} is not a project file (it is not JSON).`);
  }
  return opened(await fromProject(raw, noCode('This single-file project is missing code for a layer.')));
}

// ---- the autosave --------------------------------------------------------------------------------
const encoder = new TextEncoder();

/** Writes a whole file through a sync access handle (dedicated workers only): no stream, no copy. */
async function writeSync(dir: DirHandle, name: string, text: string): Promise<void> {
  const handle = await (await dir.getFileHandle(name, { create: true })).createSyncAccessHandle();
  try {
    const bytes = encoder.encode(text);
    handle.truncate(0);
    handle.write(bytes, { at: 0 });
    handle.flush();
  } finally {
    handle.close();
  }
}

/**
 * Writes the autosave folder. `written` holds each sketch file's text as last written, so a save only
 * writes the code that changed; files of objects no longer there are removed. project.json goes last.
 */
export async function writeAutosaveIn(doc: DocumentV2, name: string, written: Map<string, string>): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(AUTOSAVE_DIR, { create: true });
  const { project, files } = toProjectV2(doc, { inline: false, name });
  const sketches = await dir.getDirectoryHandle('sketches', { create: true });
  for (const [path, code] of Object.entries(files)) {
    if (written.get(path) === code) continue;
    await writeSync(sketches, path.replace(/^sketches\//, ''), code);
    written.set(path, code);
  }
  for (const path of written.keys()) {
    if (path in files) continue;
    await sketches.removeEntry(path.replace(/^sketches\//, '')).catch(() => {});
    written.delete(path);
  }
  await writeSync(dir, 'project.json', JSON.stringify(project));
}

/**
 * The last autosave, or null when there is none or it cannot be read. An autosave from before 1.20
 * (one inline file) is migrated once: written in the new layout, then kept as autosave.v1.bak.json.
 * `written` is filled with the sketch files as they are on disk.
 */
export async function readAutosaveIn(written: Map<string, string>): Promise<Opened | null> {
  const root = await navigator.storage.getDirectory();
  try {
    const dir = await root.getDirectoryHandle(AUTOSAVE_DIR);
    const raw = JSON.parse(await readText(dir, 'project.json'));
    return opened(
      await fromProject(raw, async path => {
        const code = await readText(dir, path);
        written.set(path, code);
        return code;
      }),
    );
  } catch {
    // No autosave in the new layout (or an unreadable one): an old one, if any.
  }
  let text: string;
  try {
    text = await (await (await root.getFileHandle(OLD_AUTOSAVE)).getFile()).text();
  } catch {
    return null; // no autosave yet: start fresh
  }
  try {
    const m = opened(await fromProject(JSON.parse(text), noCode('inline')));
    await writeAutosaveIn(m.doc, m.name, written);
    await writeSync(root, OLD_AUTOSAVE_BACKUP, text);
    await root.removeEntry(OLD_AUTOSAVE);
    return m;
  } catch {
    return null; // unreadable: start fresh, and leave the old file where it is
  }
}

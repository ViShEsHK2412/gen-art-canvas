// Where projects live: autosave in the browser's private file system (OPFS), and project folders on
// disk through the File System Access API (Chrome, Edge). Browsers without it save and open one file.
import type { DocumentState } from '@/lib/document';
import { fromProjectFile, ProjectError, sketchPath, toProjectFile } from './project-file';

const AUTOSAVE = 'autosave.gac.json';

type DirHandle = FileSystemDirectoryHandle;
interface PickerWindow {
  showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<DirHandle>;
}
export const canUseFolders = () => typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function';

// ---- autosave --------------------------------------------------------------------------------
export async function writeAutosave(doc: DocumentState, name: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const file = await root.getFileHandle(AUTOSAVE, { create: true });
  const w = await file.createWritable();
  await w.write(JSON.stringify(toProjectFile(doc, name, true)));
  await w.close();
}

export async function readAutosave(): Promise<{ doc: DocumentState; name: string } | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const file = await (await root.getFileHandle(AUTOSAVE)).getFile();
    const { doc, name } = await fromProjectFile(JSON.parse(await file.text()), () => Promise.reject(new Error('inline')));
    return { doc, name };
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

/** project.json plus one readable .js file per sketch. Returns the folder's name. */
export async function saveToFolder(dir: DirHandle, doc: DocumentState, name: string): Promise<void> {
  for (const l of doc.layers) await writeText(dir, sketchPath(l), l.code);
  await writeText(dir, 'project.json', `${JSON.stringify(toProjectFile(doc, name, false), null, 2)}\n`);
}

export async function openFolder(dir: DirHandle): Promise<{ doc: DocumentState; name: string; problems: string[] }> {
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
  return fromProjectFile(raw, path => readText(dir, path));
}

// ---- single file (browsers without folder access) ---------------------------------------------
export function downloadProject(doc: DocumentState, name: string): void {
  const blob = new Blob([JSON.stringify(toProjectFile(doc, name, true), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w -]+/g, '').trim() || 'project'}.gac.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function openProjectFile(file: File): Promise<{ doc: DocumentState; name: string; problems: string[] }> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new ProjectError(`${file.name} is not a project file (it is not JSON).`);
  }
  return fromProjectFile(raw, () => Promise.reject(new ProjectError('This single-file project is missing code for a layer.')));
}

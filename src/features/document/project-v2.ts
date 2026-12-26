// Project files, version 2 (Phase 1, 1.6). A v2 file is the document itself, with each sketch's code
// either inline (autosave, a single-file save) or in its own readable file (a folder save):
//   project.json            version 2, pretty-printed, code by `file` path
//   sketches/<slug>-<id6>.js
//   assets/<sha256>.<ext>   (never base64 inside the JSON)
// Opening dispatches on `version`: 1 goes through the v1 migration, 2 through the schema.
import { ProjectError, sketchPath } from '@/lib/project-file';
import { migrateV1, type Migrated } from './migrate';
import { MAX_OBJECTS, parseDocument } from './schema';
import { sessionFor } from './session';
import type { DocObject, DocumentV2, Id } from './types';

export const FORMAT = 'gen-art-canvas';
export const VERSION = 2;

export interface SavedProject {
  /** What goes in project.json (or the single file). */
  project: Record<string, unknown>;
  /** Folder saves: each sketch's code, by path inside the folder. Empty when inline. */
  files: Record<string, string>;
}

/** The document as a v2 file. `inline` keeps code in the JSON; otherwise each sketch's code is a file. */
export function toProjectV2(doc: DocumentV2, opts: { inline: boolean; name?: string }): SavedProject {
  const files: Record<string, string> = {};
  const taken = new Set<string>();
  const objects: Record<Id, unknown> = {};
  for (const [id, o] of Object.entries(doc.objects)) {
    if (o.kind !== 'sketch' || opts.inline) {
      objects[id] = o;
      continue;
    }
    // Readable and stable for the object; two objects whose names and id ends match get a suffix.
    let path = sketchPath(o);
    for (let i = 2; taken.has(path); i++) path = sketchPath(o).replace(/\.js$/, `-${i}.js`);
    taken.add(path);
    files[path] = o.code;
    const { code: _code, ...rest } = o;
    objects[id] = { ...rest, file: path };
  }
  return { project: { ...doc, name: opts.name ?? doc.name, objects }, files };
}

/** The topmost object with code: what v1 selected on open. */
function topmost(doc: DocumentV2): Id | null {
  const walk = (ids: readonly Id[]): Id | null => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const o: DocObject | undefined = doc.objects[ids[i]!];
      if (!o) continue;
      if (o.kind === 'group') {
        const inner = walk(o.children);
        if (inner) return inner;
      } else return o.id;
    }
    return null;
  };
  return walk(doc.root);
}

/**
 * Opens a project file of either version. `readCode` reads a sketch's code file in a folder save.
 * Throws `ProjectError` for what cannot be opened; what can be repaired comes back as problems.
 */
export async function fromProject(raw: unknown, readCode: (path: string) => Promise<string>): Promise<Migrated> {
  const p = raw as { format?: unknown; version?: unknown; objects?: unknown } | null;
  if (!p || typeof p !== 'object' || p.format !== FORMAT) throw new ProjectError('This is not a gen-art-canvas project: project.json has no "format": "gen-art-canvas".');
  if (p.version === 1) return migrateV1(raw, readCode);
  if (p.version !== VERSION) throw new ProjectError(`This project was saved by a newer version (format ${String(p.version)}). Update the app to open it.`);

  // Code files first: the schema wants each sketch's code as text.
  const problems: string[] = [];
  let input: unknown = raw;
  if (p.objects && typeof p.objects === 'object' && !Array.isArray(p.objects)) {
    const ids = Object.keys(p.objects);
    // Refused here, before any code file is read; counting the keys is the costly part, so it is done once.
    if (ids.length > MAX_OBJECTS) throw new ProjectError(`This project file is damaged and cannot be opened. A document holds at most ${MAX_OBJECTS.toLocaleString('en')} objects.`);
    const objects: Record<string, unknown> = {};
    for (const id of ids) {
      const o = (p.objects as Record<string, unknown>)[id];
      const s = o as { kind?: unknown; code?: unknown; file?: unknown; name?: unknown } | null;
      if (!s || s.kind !== 'sketch' || typeof s.code === 'string' || typeof s.file !== 'string') {
        objects[id] = o;
        continue;
      }
      const { file, ...rest } = s;
      let code = '';
      try {
        code = await readCode(file);
      } catch {
        problems.push(`${typeof s.name === 'string' ? s.name : id}: its code file ${file} is missing. The layer is empty.`);
      }
      objects[id] = { ...rest, code };
    }
    input = { ...p, objects };
  }

  const parsed = parseDocument(input);
  if (!parsed.ok) {
    const shown = parsed.problems.slice(0, 5).join(' ');
    const more = parsed.problems.length > 5 ? ` (and ${parsed.problems.length - 5} more)` : '';
    throw new ProjectError(`This project file is damaged and cannot be opened. ${shown}${more}`);
  }
  const doc = parsed.doc;
  const top = topmost(doc);
  const session = sessionFor(doc, top === null ? [] : [top]);
  return { doc, session, problems };
}

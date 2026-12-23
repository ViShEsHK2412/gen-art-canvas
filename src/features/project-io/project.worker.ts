/// <reference lib="webworker" />
// The project worker (1.20): opening (read, parse, migrate, validate) and the autosave run here, off
// the main thread. It keeps its own copy of the document, kept in step by the store's patches, so an
// autosave sends nothing but its name: the copy is serialised and written here.
import * as Comlink from 'comlink';
import { applyPatches, enablePatches, type Patch } from 'immer';
import type { DocumentV2 } from '@/features/document/types';
import { openFileIn, openFolderIn, readAutosaveIn, writeAutosaveIn, type Opened } from './project-load';
import type { FeedEvent, ProjectApi, Token } from './project-protocol';

enablePatches();

let doc: DocumentV2 | null = null;
/** Documents this worker opened, by token: the page adopts one by its token instead of sending it back. */
const opened = new Map<Token, DocumentV2>();
let tokens = 0;
const written = new Map<string, string>();
let booted: Promise<(Opened & { token: Token }) | null> | null = null;

function keep(m: Opened): Opened & { token: Token } {
  const token = ++tokens;
  opened.set(token, m.doc);
  // Only the latest few can still be adopted (an open the page dropped is never adopted).
  for (const t of opened.keys()) if (t < token - 4) opened.delete(t);
  return { ...m, token };
}

const api: ProjectApi = {
  // Once per worker: a second read (React runs effects twice in development) would meet a migration
  // half done, with the old file gone and the new one not yet written.
  boot: () => (booted ??= readAutosaveIn(written).then(m => (m ? keep(m) : null))),
  openFolder: async dir => keep(await openFolderIn(dir)),
  openFile: async file => keep(await openFileIn(file)),
  async openRaw(text) {
    return keep(await openFileIn(new File([text], 'test.gac.json')));
  },
  feed(events: FeedEvent[]) {
    for (const e of events) {
      if ('adopt' in e) {
        doc = opened.get(e.adopt) ?? doc;
        opened.delete(e.adopt);
      } else if ('snapshot' in e) doc = e.snapshot;
      else if (doc && e.patches.length) doc = applyPatches(doc, e.patches as Patch[]);
    }
  },
  async autosave(name) {
    if (!doc) return false;
    await writeAutosaveIn(doc, name, written);
    return true;
  },
};

Comlink.expose(api);

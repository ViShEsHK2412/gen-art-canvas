// The page's side of the project worker (1.20). Opening runs there; so does the autosave, which sends
// only the project's name: the worker keeps its own copy of the document, fed with the store's
// patches each frame. A document the worker opened is handed back to it by token, never sent.
import * as Comlink from 'comlink';
import type { DocumentStore, PatchEvent } from '@/features/document/store';
import type { DocumentV2 } from '@/features/document/types';
import type { FeedEvent, OpenedHere, ProjectApi, Token } from './project-protocol';

/** An autosave waits for 1 s without changes, and while editing goes on, at most 10 s. */
export const AUTOSAVE_QUIET_MS = 1000;
export const AUTOSAVE_MAX_MS = 10_000;

let remote: Comlink.Remote<ProjectApi> | null = null;
const api = () => (remote ??= Comlink.wrap<ProjectApi>(new Worker(new URL('./project.worker.ts', import.meta.url), { type: 'module', name: 'project' })));

/** Documents the worker opened, by the object the page received. */
const tokens = new WeakMap<DocumentV2, Token>();
const remember = (m: OpenedHere): OpenedHere => (tokens.set(m.doc, m.token), m);

let booted: Promise<OpenedHere | null> | null = null;
/** The last autosave, read once (an old one migrated). */
export const bootProject = () => (booted ??= api().boot().then(m => m && remember(m)));
export const openFolderInWorker = async (dir: FileSystemDirectoryHandle) => remember(await api().openFolder(dir));
export const openFileInWorker = async (file: File) => remember(await api().openFile(file));
export const openRawInWorker = async (raw: unknown) => remember(await api().openRaw(JSON.stringify(raw)));

const toFeed = (e: PatchEvent): FeedEvent => {
  if (!('snapshot' in e)) return e;
  const token = tokens.get(e.snapshot);
  return token === undefined ? e : { docVersion: e.docVersion, adopt: token };
};

export interface Autosaver {
  /** Saves now (tests). */
  saveNow(): void;
  /** Something saved besides the document changed (the project's name): save after the usual wait. */
  changed(): void;
  stop(): void;
}

/**
 * Keeps the worker's copy of `store`'s document in step and autosaves it after changes. `took` gets
 * each save's main-thread milliseconds; `failed` is called when the browser refuses to store it.
 */
export function followForAutosave(store: Pick<DocumentStore, 'getState' | 'subscribe' | 'onPatches' | 'getHistory'>, name: () => string, took: (ms: number) => void, failed: (e: unknown) => void): Autosaver {
  const w = api();
  let batch: FeedEvent[] = [];
  let queued = false;
  const flush = () => {
    queued = false;
    if (!batch.length) return;
    const out = batch;
    batch = [];
    void w.feed(out);
  };
  // The document as it is now, then every change, at most once a display frame.
  batch.push(toFeed({ docVersion: 0, snapshot: store.getState().doc }));
  const offPatches = store.onPatches(e => {
    batch.push(toFeed(e));
    // A load is not an edit (the revision stays), but the autosave is now another project.
    if ('snapshot' in e) schedule();
    if (queued) return;
    queued = true;
    requestAnimationFrame(flush);
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstChange: number | null = null;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    firstChange = null;
    const t0 = performance.now();
    flush(); // the patches first: messages arrive in order
    const saving = w.autosave(name());
    took(performance.now() - t0);
    saving.catch(failed);
  };
  const schedule = () => {
    const now = performance.now();
    firstChange ??= now;
    clearTimeout(timer);
    timer = setTimeout(save, Math.max(0, Math.min(AUTOSAVE_QUIET_MS, firstChange + AUTOSAVE_MAX_MS - now)));
  };
  let revision = store.getHistory().revision;
  schedule();
  const offStore = store.subscribe(() => {
    const r = store.getHistory().revision;
    if (r === revision) return;
    revision = r;
    schedule();
  });
  return {
    saveNow: save,
    changed: () => schedule(),
    stop() {
      offPatches();
      offStore();
      clearTimeout(timer);
      flush();
    },
  };
}

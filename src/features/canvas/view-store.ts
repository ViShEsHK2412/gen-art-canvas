import type { CameraState } from './camera';

/**
 * The camera and view settings, saved per project in localStorage (DN-4). Never part of the document
 * or its undo history. The 50 most recently used projects are kept.
 */
const KEY = 'gen-art-canvas.view.v1';
const KEEP = 50;

export interface ViewSettings {
  camera?: CameraState;
  [setting: string]: unknown;
}

type Stored = Record<string, ViewSettings & { at: number }>;

function readAll(storage: Pick<Storage, 'getItem'>): Stored {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Stored) : {};
  } catch {
    return {};
  }
}

const validCamera = (c: unknown): c is CameraState => {
  const t = c as CameraState | null;
  return !!t && [t.x, t.y, t.k].every(v => typeof v === 'number' && Number.isFinite(v)) && t.k > 0;
};

/** The saved view for a project; a missing or corrupt camera is left out (the canvas then fits). */
export function readView(project: string, storage: Pick<Storage, 'getItem'> = localStorage): ViewSettings {
  const v = readAll(storage)[project];
  if (!v || typeof v !== 'object') return {};
  const { at: _at, camera, ...rest } = v;
  return validCamera(camera) ? { ...rest, camera } : rest;
}

export function writeView(project: string, patch: ViewSettings, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const all = readAll(storage);
  all[project] = { ...all[project], ...patch, at: Date.now() };
  const kept = Object.entries(all)
    .sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0))
    .slice(0, KEEP);
  try {
    storage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage full or refused: the view is a convenience, so losing it is fine.
  }
}

/** Saves at most every `ms` while changes keep coming, and once after they stop. */
export function debounced<T>(save: (v: T) => void, ms = 500): (v: T) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return v => {
    clearTimeout(timer);
    timer = setTimeout(() => save(v), ms);
  };
}

import type { Texture } from 'pixi.js';
import type { ParamValues } from '@/lib/params';

/** What a snapshot remembers of each layer, so "Restore settings" can put it back. */
export interface SnapshotLayer {
  id: string;
  seed: number;
  values: ParamValues;
}

export interface Snapshot {
  id: number;
  /** The layers' own pass at artboard resolution (capped at SNAPSHOT_MAX on the long side). */
  texture: Texture;
  w: number;
  h: number;
  /** The artboard it was taken on: another size is shown fitted, with a note. */
  artboard: { width: number; height: number };
  takenAt: number;
  layers: SnapshotLayer[];
}

/** Snapshots kept per session; the oldest goes when a ninth is taken. */
export const SNAPSHOT_RING = 8;
/** Long-side cap, so a 16384² artboard does not take 1 GB per snapshot. */
export const SNAPSHOT_MAX = 4096;

/**
 * The session's snapshots, newest last. Every texture it lets go of is destroyed at once (AC §9):
 * on eviction, delete, clear, or when the canvas goes away.
 */
export function createSnapshotRing(max = SNAPSHOT_RING) {
  let beforeDrop: ((s: Snapshot) => void) | undefined;
  let list: readonly Snapshot[] = [];
  let next = 1;
  /** Textures taken and not yet destroyed: the leak test's count. */
  let alive = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach(fn => fn());
  const drop = (s: Snapshot) => {
    beforeDrop?.(s);
    s.texture.destroy(true);
    alive--;
  };
  return {
    list: () => list,
    /** Called just before a snapshot's texture is destroyed (the canvas stops drawing it). */
    setBeforeDrop(fn: ((s: Snapshot) => void) | undefined) {
      beforeDrop = fn;
    },
    alive: () => alive,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    add(s: Omit<Snapshot, 'id'>): Snapshot {
      const snap = { ...s, id: next++ };
      alive++;
      const kept = [...list, snap];
      while (kept.length > max) drop(kept.shift()!);
      list = kept;
      emit();
      return snap;
    },
    remove(id: number) {
      const s = list.find(x => x.id === id);
      if (!s) return;
      drop(s);
      list = list.filter(x => x !== s);
      emit();
    },
    clear() {
      if (!list.length) return;
      list.forEach(drop);
      list = [];
      emit();
    },
    /** GPU bytes held (RGBA8), for the HUD's cache line. */
    bytes: () => list.reduce((n, s) => n + s.w * s.h * 4, 0),
  };
}
export type SnapshotRing = ReturnType<typeof createSnapshotRing>;

/** "12:04:31 · seed 4127" (or "· 3 layers"). */
export function snapshotLabel(s: Pick<Snapshot, 'takenAt' | 'layers'>): string {
  const time = new Date(s.takenAt).toLocaleTimeString('en-GB', { hour12: false });
  const what = s.layers.length === 1 ? `seed ${s.layers[0]!.seed}` : `${s.layers.length} layers`;
  return `${time} · ${what}`;
}

/** The artboard scale a snapshot is drawn at: its own size fitted inside the current artboard. */
export function snapshotFit(s: Pick<Snapshot, 'artboard'>, artboard: { width: number; height: number }) {
  const k = Math.min(artboard.width / s.artboard.width, artboard.height / s.artboard.height);
  const w = s.artboard.width * k, h = s.artboard.height * k;
  return { x: (artboard.width - w) / 2, y: (artboard.height - h) / 2, w, h, same: s.artboard.width === artboard.width && s.artboard.height === artboard.height };
}

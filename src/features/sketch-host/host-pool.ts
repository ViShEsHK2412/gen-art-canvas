import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { paramsAt, type Track } from '@/lib/animation';
import type { DocumentState, Layer } from '@/lib/document';
import type { HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { Transport } from './transport';

export const P5_VERSIONS = { '2': __P5_VERSION__, '1': __P5_V1_VERSION__ } as const;
export const P5_VERSION = P5_VERSIONS['2'];
export const p5Url = (major: '1' | '2') => `/vendor/p5@${P5_VERSIONS[major]}/p5.min.js`;
import { FPS } from '@/lib/sketch-types';

export { FPS };

interface Entry {
  host: SketchHost;
  /** What forces a fresh worker: code, runtime, seed or an explicit restart. */
  key: string;
  /** Latest layer and its tracks: the worker reads animated values through these. */
  layer: Layer;
  tracks: Track[];
  /** Last values sent, to skip identical updates. */
  sent: string;
  /** A paused change is waiting to be replayed once the layer is idle. */
  replay: boolean;
  off: () => void;
}

export type PoolDocument = Pick<DocumentState, 'layers' | 'tracks' | 'duration' | 'loop'>;

export interface PoolSnapshot {
  hosts: ReadonlyMap<string, SketchHost>;
  statuses: Readonly<Record<string, HostStatus>>;
}

/** One SketchHost per layer, kept in step with the document. */
export class HostPool {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private snapshot: PoolSnapshot = { hosts: new Map(), statuses: {} };
  readonly transport = new Transport(1000 / FPS);

  getSnapshot = (): PoolSnapshot => this.snapshot;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Create, restart, update and drop hosts so there is exactly one per layer. */
  sync(doc: PoolDocument): void {
    const { layers } = doc;
    this.transport.configure(doc.duration, doc.loop);
    let changed = false;
    const ids = new Set(layers.map(l => l.id));
    for (const [id, e] of this.entries) {
      if (ids.has(id)) continue;
      this.drop(id, e);
      changed = true;
    }
    const playing = this.transport.getState().playing;
    const frame = this.transport.getState().frame;
    for (const layer of layers) {
      // A layer whose code never parsed has nothing to run yet.
      if (!layer.runnable) {
        const stale = this.entries.get(layer.id);
        if (stale) {
          this.drop(layer.id, stale);
          changed = true;
        }
        continue;
      }
      const tracks = doc.tracks.filter(t => t.layerId === layer.id && t.keys.length > 0);
      const key = `${layer.runtime}|${layer.p5}|${layer.seed}|${layer.run}|${layer.runnable}`;
      const existing = this.entries.get(layer.id);
      if (existing && existing.key === key) {
        existing.layer = layer;
        existing.tracks = tracks;
        const now = paramsAt(layer.params, layer.values, tracks, frame);
        const json = JSON.stringify(now);
        if (json !== existing.sent) {
          existing.sent = json;
          if (playing) existing.host.setParams(now, false); // live: applies from the next frame
          else {
            // Paused: replay this layer to the current frame with the new values. Exact and
            // deterministic, unlike drawing an extra frame on top of what the sketch accumulated.
            existing.replay = true;
            this.flushReplay(existing);
          }
        }
        continue;
      }
      if (existing) this.drop(layer.id, existing);
      const entry: Entry = { host: null as unknown as SketchHost, key, layer, tracks, sent: JSON.stringify(paramsAt(layer.params, layer.values, tracks, frame)), replay: false, off: () => {} };
      const host = new SketchHost({
        runtime: layer.runtime,
        code: layer.runnable,
        params: () => entry.layer.values,
        seed: layer.seed,
        libraryUrl: p5Url(layer.p5),
        frameMs: this.transport.frameMs,
        paramsAt: f => (entry.tracks.length ? paramsAt(entry.layer.params, entry.layer.values, entry.tracks, f) : null),
        onFrame: () => {
          if (this.transport.getState().playing) return;
          if (entry.replay) this.flushReplay(entry);
          else this.transport.sync();
        },
      });
      entry.host = host;
      entry.off = host.subscribeStatus(() => {
        // A layer that becomes ready mid-session catches up to the shared frame.
        if (host.getStatus().kind === 'ready') this.transport.sync();
        this.publish();
      });
      this.entries.set(layer.id, entry);
      this.transport.add(host);
      host.start();
      changed = true;
    }
    if (changed) this.publish();
  }

  /** Start a pending replay once the layer is idle; changes made meanwhile fold into it. */
  private flushReplay(e: Entry) {
    if (!e.replay || e.host.busy) return;
    e.replay = false;
    e.host.start(); // restarts at frame 0; when ready, the transport fast-forwards it to the frame
  }

  /** Back to frame 0 with every layer restarted. */
  restartAll(doc: PoolDocument): void {
    this.transport.rewind();
    for (const [id, e] of this.entries) this.drop(id, e);
    this.sync(doc);
  }

  /** Stop every worker. The pool stays usable: the next sync starts them again (StrictMode remounts). */
  clear(): void {
    this.transport.pause();
    for (const [id, e] of this.entries) this.drop(id, e);
    this.publish();
  }

  private drop(id: string, e: Entry) {
    e.off();
    this.transport.remove(e.host);
    e.host.dispose();
    this.entries.delete(id);
  }

  private publish() {
    const hosts = new Map<string, SketchHost>();
    const statuses: Record<string, HostStatus> = {};
    for (const [id, e] of this.entries) {
      hosts.set(id, e.host);
      statuses[id] = e.host.getStatus();
    }
    this.snapshot = { hosts, statuses };
    for (const fn of this.listeners) fn();
  }
}

/** The pool for the app's lifetime, synced to `layers` on every change. */
export function useHostPool(doc: PoolDocument): { pool: HostPool; snapshot: PoolSnapshot } {
  const pool = useMemo(() => new HostPool(), []);
  useEffect(() => {
    // Development handle for debugging in the browser console.
    if (import.meta.env.DEV) (globalThis as { __pool?: HostPool }).__pool = pool;
  }, [pool]);
  const snapshot = useSyncExternalStore(pool.subscribe, pool.getSnapshot);
  const { layers, tracks, duration, loop } = doc;
  useEffect(() => {
    pool.sync({ layers, tracks, duration, loop });
  }, [pool, layers, tracks, duration, loop]);
  useEffect(() => () => pool.clear(), [pool]);
  return { pool, snapshot };
}

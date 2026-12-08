import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Layer } from '@/lib/document';
import type { ParamValues } from '@/lib/params';
import type { HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { Transport } from './transport';

export const P5_VERSIONS = { '2': __P5_VERSION__, '1': __P5_V1_VERSION__ } as const;
export const P5_VERSION = P5_VERSIONS['2'];
export const p5Url = (major: '1' | '2') => `/vendor/p5@${P5_VERSIONS[major]}/p5.min.js`;
export const FPS = 60;

interface Entry {
  host: SketchHost;
  /** What forces a fresh worker: code, runtime, seed or an explicit restart. */
  key: string;
  values: ParamValues;
  off: () => void;
}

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
  sync(layers: readonly Layer[]): void {
    let changed = false;
    const ids = new Set(layers.map(l => l.id));
    for (const [id, e] of this.entries) {
      if (ids.has(id)) continue;
      this.drop(id, e);
      changed = true;
    }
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
      const key = `${layer.runtime}|${layer.p5}|${layer.seed}|${layer.run}|${layer.runnable}`;
      const existing = this.entries.get(layer.id);
      if (existing && existing.key === key) {
        if (existing.values !== layer.values) {
          existing.values = layer.values;
          existing.host.setParams(layer.values, !this.transport.getState().playing);
        }
        continue;
      }
      if (existing) this.drop(layer.id, existing);
      const host = new SketchHost({ runtime: layer.runtime, code: layer.runnable, params: layer.values, seed: layer.seed, libraryUrl: p5Url(layer.p5), frameMs: this.transport.frameMs });
      const off = host.subscribeStatus(() => {
        // A layer that becomes ready mid-session catches up to the shared frame.
        if (host.getStatus().kind === 'ready') this.transport.sync();
        this.publish();
      });
      this.entries.set(layer.id, { host, key, values: layer.values, off });
      this.transport.add(host);
      host.start();
      changed = true;
    }
    if (changed) this.publish();
  }

  /** Back to frame 0 with every layer restarted. */
  restartAll(layers: readonly Layer[]): void {
    this.transport.rewind();
    for (const [id, e] of this.entries) this.drop(id, e);
    this.sync(layers);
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
export function useHostPool(layers: readonly Layer[]): { pool: HostPool; snapshot: PoolSnapshot } {
  const pool = useMemo(() => new HostPool(), []);
  useEffect(() => {
    // Development handle for debugging in the browser console.
    if (import.meta.env.DEV) (globalThis as { __pool?: HostPool }).__pool = pool;
  }, [pool]);
  const snapshot = useSyncExternalStore(pool.subscribe, pool.getSnapshot);
  useEffect(() => {
    pool.sync(layers);
  }, [pool, layers]);
  useEffect(() => () => pool.clear(), [pool]);
  return { pool, snapshot };
}

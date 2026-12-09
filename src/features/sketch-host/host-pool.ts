import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { paramsAt, type Track } from '@/lib/animation';
import type { DocumentState, Layer } from '@/lib/document';
import type { HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import type { NodeInfo } from './protocol';
import { onRasterChange, probeRaster } from './raster';
import { Transport } from './transport';

export { P5_VERSIONS, P5_VERSION, p5Url, PIXI_URL, guestUrl } from '@/lib/guests';
import { guestUrl } from '@/lib/guests';
import { FPS } from '@/lib/sketch-types';
import { libraryUrls } from '@/lib/libraries';

export { FPS };

/** Frames per message for a background replay: big steps, no pictures until the last. */
const REPLAY_BATCH = 600;
/** Wait this long after the last paused change before replaying, so a drag does not start one per move. */
const REPLAY_DELAY_MS = 150;

interface Entry {
  host: SketchHost;
  /** What forces a fresh worker: code, runtime, libraries, seed or an explicit restart. */
  key: string;
  /** Latest layer and its tracks: the worker reads animated values through these. */
  layer: Layer;
  tracks: Track[];
  /** Last values sent, to skip identical updates. */
  sent: string;
  /**
   * The live worker redrew the paused frame with new values. That picture is exact for sketches that
   * repaint every frame, a preview for ones that accumulate; `exact` replays from frame 0 in the
   * background and replaces the live worker when it gets there.
   */
  dirty: boolean;
  exact: SketchHost | null;
  exactAt: number;
  exactTimer: number;
  off: () => void;
}

export type PoolDocument = Pick<DocumentState, 'layers' | 'tracks' | 'duration' | 'loop'>;

export interface PoolSnapshot {
  hosts: ReadonlyMap<string, SketchHost>;
  statuses: Readonly<Record<string, HostStatus>>;
  /** Layers showing a quick redraw while their exact frame is replayed in the background. */
  refining: ReadonlySet<string>;
}

/** One SketchHost per layer, kept in step with the document. */
export class HostPool {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private snapshot: PoolSnapshot = { hosts: new Map(), statuses: {}, refining: new Set() };
  /** Node layers' latest per-node results, by layer id, for the node editor. */
  private nodeInfo = new Map<string, NodeInfo>();
  private nodeListeners = new Set<() => void>();
  readonly transport = new Transport(1000 / FPS);

  constructor() {
    // The startup probe found software drawing faster here: run every layer again in that mode,
    // at the frame it was on, so the preview and exports keep using one mode.
    onRasterChange(() => {
      const { frame } = this.transport.getState();
      for (const e of this.entries.values()) {
        this.cancelExact(e);
        e.dirty = false;
        e.host.start(frame);
      }
      this.publish();
    });
    probeRaster();
    // Playing or moving the playhead makes a pending background replay pointless, and a redrawn
    // worker may not hold the exact state to continue from: run those layers again from frame 0.
    this.transport.subscribe(() => {
      const { playing, frame } = this.transport.getState();
      for (const e of this.entries.values()) {
        if (!e.dirty || (!playing && frame === e.exactAt)) continue;
        this.cancelExact(e);
        e.dirty = false;
        e.host.start(frame);
        this.publish();
      }
    });
  }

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
      const key = `${layer.runtime}|${layer.p5}|${layer.libraries.join(',')}|${layer.seed}|${layer.run}|${layer.runnable}`;
      const existing = this.entries.get(layer.id);
      if (existing && existing.key === key) {
        existing.layer = layer;
        existing.tracks = tracks;
        const now = paramsAt(layer.params, layer.values, tracks, frame);
        const json = JSON.stringify(now);
        if (json !== existing.sent) {
          existing.sent = json;
          if (playing) existing.host.setParams(now); // live: applies from the next frame
          else if (existing.host.getStatus().kind === 'ready' && existing.host.frame === frame) {
            // Paused: show it now, then make it exact in the background.
            existing.host.redraw(now);
            existing.dirty = true;
            this.scheduleExact(existing, frame);
            changed = true;
          } else {
            // Not running (booting, failed) or not on the frame yet: run again with the new values.
            this.cancelExact(existing);
            existing.dirty = false;
            existing.host.start(frame);
          }
        }
        continue;
      }
      if (existing) this.drop(layer.id, existing);
      const entry: Entry = {
        host: null as unknown as SketchHost,
        key,
        layer,
        tracks,
        sent: JSON.stringify(paramsAt(layer.params, layer.values, tracks, frame)),
        dirty: false,
        exact: null,
        exactAt: 0,
        exactTimer: 0,
        off: () => {},
      };
      this.adopt(entry, this.createHost(entry));
      this.entries.set(layer.id, entry);
      entry.host.start();
      changed = true;
    }
    if (changed) this.publish();
  }

  private createHost(entry: Entry): SketchHost {
    const { layer } = entry;
    const host: SketchHost = new SketchHost({
      runtime: layer.runtime,
      code: layer.runnable,
      params: () => entry.layer.values,
      seed: layer.seed,
      libraryUrl: guestUrl(layer),
      addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
      frameMs: this.transport.frameMs,
      spare: true,
      paramsAt: f => (entry.tracks.length ? paramsAt(entry.layer.params, entry.layer.values, entry.tracks, f) : null),
      onFrame: () => this.onHostFrame(entry, host),
      onNodes: info => {
        if (host !== entry.host) return; // a background replay reports the same graph
        this.nodeInfo.set(entry.layer.id, info);
        for (const fn of this.nodeListeners) fn();
      },
    });
    return host;
  }

  /** Make `host` the layer's live host: the transport steps it and the viewport shows it. */
  private adopt(entry: Entry, host: SketchHost) {
    entry.host = host;
    entry.off = host.subscribeStatus(() => {
      // A layer that becomes ready mid-session catches up to the shared frame.
      if (host.getStatus().kind === 'ready') this.transport.sync();
      this.publish();
    });
    this.transport.add(host);
  }

  private onHostFrame(e: Entry, host: SketchHost) {
    if (host === e.exact) {
      if (host.frame < e.exactAt) host.advanceTo(e.exactAt, REPLAY_BATCH);
      else this.swapInExact(e, host);
      return;
    }
    if (host !== e.host || this.transport.getState().playing) return;
    this.transport.sync();
  }

  private scheduleExact(e: Entry, frame: number) {
    this.cancelExact(e);
    e.exactAt = frame;
    e.exactTimer = window.setTimeout(() => {
      e.exactTimer = 0;
      const exact = this.createHost(e);
      e.exact = exact;
      // A replay that fails (the new values break the sketch at some frame) shows that failure.
      exact.subscribeStatus(() => {
        const k = exact.getStatus().kind;
        if (e.exact === exact && (k === 'error' || k === 'hung')) this.swapInExact(e, exact);
      });
      exact.start(frame);
    }, REPLAY_DELAY_MS);
  }

  private cancelExact(e: Entry) {
    clearTimeout(e.exactTimer);
    e.exactTimer = 0;
    e.exact?.dispose();
    e.exact = null;
  }

  /** The background replay reached the frame: it becomes the live host, its picture replaces the redraw. */
  private swapInExact(e: Entry, exact: SketchHost) {
    const old = e.host;
    e.off();
    this.transport.remove(old);
    old.dispose();
    e.exact = null;
    e.dirty = false;
    this.adopt(e, exact);
    this.publish();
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
    this.cancelExact(e);
    e.off();
    this.transport.remove(e.host);
    e.host.dispose();
    this.entries.delete(id);
  }

  subscribeNodes = (fn: () => void) => {
    this.nodeListeners.add(fn);
    return () => this.nodeListeners.delete(fn);
  };

  nodeInfoOf(layerId: string): NodeInfo | undefined {
    return this.nodeInfo.get(layerId);
  }

  private publish() {
    const hosts = new Map<string, SketchHost>();
    const statuses: Record<string, HostStatus> = {};
    const refining = new Set<string>();
    for (const [id, e] of this.entries) {
      hosts.set(id, e.host);
      statuses[id] = e.host.getStatus();
      if (e.dirty) refining.add(id);
    }
    this.snapshot = { hosts, statuses, refining };
    for (const fn of this.listeners) fn();
  }
}

/** A node layer's latest per-node results (counts, values, errors). */
export function useNodeInfo(pool: HostPool, layerId: string | null): NodeInfo | undefined {
  return useSyncExternalStore(pool.subscribeNodes, () => (layerId ? pool.nodeInfoOf(layerId) : undefined));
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

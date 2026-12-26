import { layerParamsAt, paramsAnimated } from '@/features/document/views';
import { isTransformKey } from '@/lib/transform';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Track } from '@/lib/animation';
import type { DocView as DocumentState, LayerView as Layer } from '@/features/document/views';
import type { HostStatus } from '@/lib/sketch-types';
import { SketchHost, type SketchHostOptions } from './host';
import { BootQueue } from './boot-queue';
import type { LogLine, NodeInfo, NodeReport } from './protocol';

/** What a node layer's last runs reported, for the node editor. */
export interface NodeView {
  info: NodeInfo;
  /** Nodes whose result changed lately: the wires out of them light up. Empty once nothing changes. */
  changed: ReadonlySet<string>;
  viewing: string | null;
  /** Each previewed node's latest thumbnail. */
  previews: ReadonlyMap<string, ImageBitmap>;
}

/** How long wires stay lit after the last change. */
const LIT_MS = 300;

/** A layer's console: its latest lines, oldest first, and how many were left out. */
export interface LayerLog {
  lines: readonly LogLine[];
  dropped: number;
  /** Sequence number of lines[0]: lines[i] is line first + i ever printed, a key that survives the cap. */
  first: number;
}

/** Lines kept per layer; older ones scroll away. */
const LOG_KEEP = 300;
const EMPTY_LOG: LayerLog = { lines: [], dropped: 0, first: 0 };
import { onRasterChange, probeRaster } from './raster';
import { Transport } from './transport';

export { P5_VERSIONS, P5_VERSION, p5Url, PIXI_URL, guestUrl } from '@/lib/guests';
import { guestUrl } from '@/lib/guests';
import { FPS } from '@/lib/sketch-types';
import { libraryUrls } from '@/lib/libraries';

export { FPS };

/** Frames per message for a background replay: big steps, no pictures until the last. */
export const REPLAY_BATCH = 600;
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
  private nodeViews = new Map<string, NodeView>();
  private unlight = new Map<string, ReturnType<typeof setTimeout>>();
  private nodeListeners = new Set<() => void>();
  readonly transport = new Transport(1000 / FPS);
  /** New hosts start at most four at a time, top layer first (1.14). */
  private readonly boot = new BootQueue<SketchHost>();
  /** The preview's pixels per canvas unit: 1, or 0.5 in Draft quality (1.16). Exports never use it. */
  private density = 1;

  constructor() {
    // The startup probe found software drawing faster here: run every layer again in that mode,
    // at the frame it was on, so the preview and exports keep using one mode.
    onRasterChange(() => {
      const { frame } = this.transport.getState();
      for (const e of this.entries.values()) {
        this.cancelExact(e);
        e.dirty = false;
        this.restart(e, frame);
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
        this.restart(e, frame);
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
    for (const [index, layer] of layers.entries()) {
      // A layer whose code never parsed has nothing to run yet.
      if (!layer.runnable) {
        const stale = this.entries.get(layer.id);
        if (stale) {
          this.drop(layer.id, stale);
          changed = true;
        }
        continue;
      }
      const tracks = doc.tracks.filter(t => t.layerId === layer.id && t.keys.length > 0 && !isTransformKey(t.param));
      const key = `${layer.runtime}|${layer.p5}|${layer.libraries.join(',')}|${layer.seed}|${layer.run}|${layer.runnable}`;
      const existing = this.entries.get(layer.id);
      if (existing && existing.key === key) {
        existing.layer = layer;
        existing.tracks = tracks;
        const now = layerParamsAt(layer, frame, tracks);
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
            this.restart(existing, frame);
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
        sent: JSON.stringify(layerParamsAt(layer, frame, tracks)),
        dirty: false,
        exact: null,
        exactAt: 0,
        exactTimer: 0,
        off: () => {},
      };
      this.adopt(entry, this.createHost(entry));
      this.entries.set(layer.id, entry);
      // Layers are bottom to top: the top one boots first.
      this.boot.add(entry.host, 0, layers.length - index);
      changed = true;
    }
    if (changed) this.publish();
  }

  private createHost(entry: Entry, over: Partial<SketchHostOptions> = {}): SketchHost {
    const { layer } = entry;
    const host: SketchHost = new SketchHost({
      runtime: layer.runtime,
      code: layer.runnable,
      params: () => entry.layer.values,
      seed: layer.seed,
      libraryUrl: guestUrl(layer),
      addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
      frameMs: this.transport.frameMs,
      paramsAt: f => (paramsAnimated(entry.layer, entry.tracks) ? layerParamsAt(entry.layer, f, entry.tracks) : null),
      onFrame: () => this.onHostFrame(entry, host),
      // Rebuilt from the document at the frame shown (1.22).
      onContextLost: () => {
        if (host !== entry.host) return host.start(0);
        this.cancelExact(entry);
        entry.dirty = false;
        this.restart(entry, this.transport.getState().frame);
        this.publish();
      },
      onNodes: (info, report) => {
        if (host !== entry.host) {
          // A background replay reports the same graph: drop its thumbnails.
          for (const b of Object.values(report.previews ?? {})) b.close();
          return;
        }
        this.onNodeReport(entry.layer.id, info, report);
      },
      onLog: (lines, dropped) => {
        if (host === entry.host) this.onLog(entry.layer.id, lines, dropped);
      },
      density: this.density,
      // A warm spare was started at density 1.
      spare: this.density === 1,
      ...over,
    });
    return host;
  }

  /**
   * The preview's density: Draft (0.5) halves each layer's backing size. Every layer runs again at the
   * frame it was on, as when the raster mode changes.
   */
  setDensity(density: number): void {
    if (density === this.density) return;
    this.density = density;
    const { frame } = this.transport.getState();
    for (const e of this.entries.values()) {
      this.cancelExact(e);
      e.dirty = false;
      const old = e.host;
      e.off();
      this.transport.remove(old);
      this.boot.remove(old);
      old.dispose();
      this.adopt(e, this.createHost(e));
      // Through the boot queue: 50 layers start four at a time, as on open.
      this.boot.add(e.host, frame);
    }
    this.publish();
  }

  /**
   * A host for a layer's crisp replay (1.16): its current values and keys, on a cold worker of its own
   * (p5 reads the density when it loads, so a warm spare cannot be used). Null if the layer is gone.
   * crisp-replay.ts drives it, loaded on first use.
   */
  crispHost(layerId: string, over: Partial<SketchHostOptions>): { host: SketchHost; name: string } | null {
    const e = this.entries.get(layerId);
    return e ? { host: this.createHost(e, { spare: false, onNodes: (_i, r) => Object.values(r.previews ?? {}).forEach(b => b.close()), onLog: () => {}, ...over }), name: e.layer.name } : null;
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

  /** PixiJS layers stopped while an export runs, to start again when it ends. */
  private lent = new Set<Entry>();

  /**
   * While an export runs, the preview's PixiJS layers give their WebGL contexts to the export's own
   * (DECISION 1.E: at most 4 live). The canvas keeps their last pictures; when the export ends they
   * run again at the frame shown. The export dialog covers the canvas meanwhile.
   */
  lendWebgl(lend: boolean): void {
    if (lend) {
      for (const e of this.entries.values()) {
        if (e.layer.runtime !== 'pixi' || this.lent.has(e)) continue;
        this.cancelExact(e);
        this.boot.remove(e.host);
        e.host.stop();
        this.lent.add(e);
      }
      return;
    }
    const { frame } = this.transport.getState();
    for (const e of this.lent) {
      if (!this.entries.has(e.layer.id) || this.entries.get(e.layer.id) !== e) continue;
      e.dirty = false;
      this.restart(e, frame);
    }
    this.lent.clear();
    this.publish();
  }

  /** Start a host again at `frame`; one still waiting for its boot turn keeps its place. */
  private restart(e: Entry, frame: number) {
    if (this.boot.queued(e.host)) this.boot.add(e.host, frame);
    else e.host.start(frame);
  }

  private drop(id: string, e: Entry) {
    this.boot.remove(e.host);
    this.cancelExact(e);
    e.off();
    this.transport.remove(e.host);
    e.host.dispose();
    this.entries.delete(id);
    const v = this.nodeViews.get(id);
    if (v) {
      for (const b of v.previews.values()) b.close();
      this.nodeViews.delete(id);
      clearTimeout(this.unlight.get(id));
      this.unlight.delete(id);
    }
  }

  subscribeNodes = (fn: () => void) => {
    this.nodeListeners.add(fn);
    return () => this.nodeListeners.delete(fn);
  };

  nodeInfoOf(layerId: string): NodeInfo | undefined {
    return this.nodeViews.get(layerId)?.info;
  }

  nodeViewOf(layerId: string): NodeView | undefined {
    return this.nodeViews.get(layerId);
  }

  private logs = new Map<string, LayerLog>();

  private onLog(layerId: string, lines: LogLine[], dropped: number) {
    const old = this.logs.get(layerId) ?? EMPTY_LOG;
    const joined = [...old.lines, ...lines];
    const cut = Math.max(0, joined.length - LOG_KEEP);
    this.logs.set(layerId, { lines: cut ? joined.slice(cut) : joined, dropped: old.dropped + dropped, first: old.first + cut });
    this.emitNodes();
  }

  logOf(layerId: string): LayerLog {
    return this.logs.get(layerId) ?? EMPTY_LOG;
  }

  clearLog(layerId: string) {
    if (!this.logs.has(layerId)) return;
    this.logs.delete(layerId);
    this.emitNodes();
  }

  private emitNodes() {
    for (const fn of this.nodeListeners) fn();
  }

  private onNodeReport(layerId: string, info: NodeInfo, report: NodeReport) {
    const old = this.nodeViews.get(layerId);
    let previews = old?.previews ?? new Map<string, ImageBitmap>();
    const fresh = Object.entries(report.previews ?? {});
    if (fresh.length) {
      const next = new Map(previews);
      for (const [id, bitmap] of fresh) {
        next.get(id)?.close();
        next.set(id, bitmap);
      }
      previews = next;
    }
    const changed = report.changed.length ? new Set(report.changed) : (old?.changed ?? new Set<string>());
    this.nodeViews.set(layerId, { info, changed, viewing: report.viewing, previews });
    // Wires stay lit while reports of changes keep coming, then go out.
    clearTimeout(this.unlight.get(layerId));
    if (changed.size)
      this.unlight.set(
        layerId,
        setTimeout(() => {
          const v = this.nodeViews.get(layerId);
          if (v?.changed.size) {
            this.nodeViews.set(layerId, { ...v, changed: new Set() });
            this.emitNodes();
          }
        }, LIT_MS),
      );
    this.emitNodes();
  }

  private publish() {
    const hosts = new Map<string, SketchHost>();
    const statuses: Record<string, HostStatus> = {};
    const refining = new Set<string>();
    for (const [id, e] of this.entries) {
      hosts.set(id, e.host);
      const st = e.host.getStatus();
      // A swapped-in host reports the same status as a new object: keep the old one.
      const old = this.snapshot.statuses[id];
      statuses[id] = old && sameStatus(old, st) ? old : st;
      if (e.dirty) refining.add(id);
    }
    // Parts that did not change keep their identity, and nothing is announced when none did: a paused
    // scrub redraws on every change, and the editor must not re-render for it (only the canvas, for
    // the refining mark, which it reads itself).
    const was = this.snapshot;
    const sameHosts = hosts.size === was.hosts.size && [...hosts].every(([id, h]) => was.hosts.get(id) === h);
    const sameStatuses = Object.keys(statuses).length === Object.keys(was.statuses).length && Object.entries(statuses).every(([id, st]) => was.statuses[id] === st);
    const sameRefining = refining.size === was.refining.size && [...refining].every(id => was.refining.has(id));
    if (sameHosts && sameStatuses && sameRefining) return;
    this.snapshot = { hosts: sameHosts ? was.hosts : hosts, statuses: sameStatuses ? was.statuses : statuses, refining: sameRefining ? was.refining : refining };
    for (const fn of this.listeners) fn();
  }
}

const sameStatus = (a: HostStatus, b: HostStatus) => a === b || (Object.keys(a).length === Object.keys(b).length && (Object.keys(a) as (keyof HostStatus)[]).every(k => Object.is(a[k], b[k])));
const statusesOf = (s: PoolSnapshot) => s.statuses;

/** The live hosts, for the canvas (it draws their frames). */
export function useHosts(pool: HostPool): PoolSnapshot['hosts'] {
  return useSyncExternalStore(pool.subscribe, () => pool.getSnapshot().hosts);
}

/** Whether some layer shows a quick redraw while its exact frame is replayed. */
export function useRefining(pool: HostPool): boolean {
  return useSyncExternalStore(pool.subscribe, () => pool.getSnapshot().refining.size > 0);
}

/** A node layer's latest per-node results (counts, values, errors). */
export function useNodeInfo(pool: HostPool, layerId: string | null): NodeInfo | undefined {
  return useSyncExternalStore(pool.subscribeNodes, () => (layerId ? pool.nodeInfoOf(layerId) : undefined));
}

/** What a layer printed with console, for the console under the code. */
export function useLayerLog(pool: HostPool, layerId: string | null): LayerLog {
  return useSyncExternalStore(pool.subscribeNodes, () => (layerId ? pool.logOf(layerId) : EMPTY_LOG));
}

/** A node layer's info, lit wires, viewer and thumbnails. */
export function useNodeView(pool: HostPool, layerId: string | null): NodeView | undefined {
  return useSyncExternalStore(pool.subscribeNodes, () => (layerId ? pool.nodeViewOf(layerId) : undefined));
}

/** The pool for the app's lifetime, synced to `layers` on every change. */
/**
 * The pool for a document store. It follows the store directly (outside React), so a parameter scrub
 * reaches the workers without re-rendering anything.
 */
export function useHostPool(source: { getState(): PoolDocument; subscribe(fn: () => void): () => void }): { pool: HostPool; statuses: PoolSnapshot['statuses'] } {
  const pool = useMemo(() => new HostPool(), []);
  useEffect(() => {
    // Development handle for debugging in the browser console.
    if (import.meta.env.DEV) (globalThis as { __pool?: HostPool }).__pool = pool;
  }, [pool]);
  // Only the statuses: the canvas follows the hosts (useHosts) and the refining mark (useRefining)
  // itself, so a host swapped in after a paused scrub does not re-render the editor.
  const statuses = useSyncExternalStore(pool.subscribe, () => statusesOf(pool.getSnapshot()));
  useEffect(() => {
    let last: PoolDocument | null = null;
    const sync = () => {
      const { layers, tracks, duration, loop } = source.getState();
      if (last && last.layers === layers && last.tracks === tracks && last.duration === duration && last.loop === loop) return;
      last = { layers, tracks, duration, loop };
      pool.sync(last);
    };
    sync();
    return source.subscribe(sync);
  }, [pool, source]);
  useEffect(() => () => pool.clear(), [pool]);
  return { pool, statuses };
}

import { lazy, useState, type ComponentType } from 'react';
import type { ExportDialogProps } from '@/features/export/export-dialog';
import type { RenderSvg } from '@/lib/render-types';
import { whenIdle } from '@/lib/idle';

// The heavy panels (CodeMirror, xyflow, the timeline, the export pipeline with mediabunny, command search) load on
// demand, so they are not part of the first download. Each loader is also a prefetch: calling it
// early (on idle, or when a tab or the Export button is pointed at) means the panel is ready when opened.

/**
 * A panel whose code loads on demand. Once loaded (by a prefetch or a first open), it renders
 * directly; only before that does it go through React.lazy and suspend. Suspending even for code
 * already loaded costs React 19's ~300 ms reveal throttle on the first open.
 */
function lazyPanel<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  const remember = () => load().then(c => (loaded = c));
  const Lazy = lazy(() => remember().then(c => ({ default: c })));
  function Panel(props: P) {
    // Chosen once per mount: switching from Lazy to the loaded component later would remount it.
    const [C] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return <C {...props} />;
  }
  return { Panel, load: remember };
}

const code = () => Promise.all([import('@/components/code-panel'), import('@/components/node-code-panel')]);
const code1 = lazyPanel(() => code().then(([m]) => m.CodePanel));
const code2 = lazyPanel(() => code().then(([, m]) => m.NodeCodePanel));
const nodes = lazyPanel(() => import('@/components/node-editor').then(m => m.NodeEditor));
const timeline = lazyPanel(() => import('@/components/timeline').then(m => m.Timeline));
const search = lazyPanel(() => import('@/features/input/command-search').then(m => m.default));
/** The export dialog with the offline renderers it is given, all loaded together. */
const exporter = lazyPanel(() =>
  Promise.all([import('@/features/export/export-dialog'), import('@/features/sketch-host/render-frames'), import('@/features/sketch-host/render-svg'), import('@/features/svg/svg-client')]).then(([d, f, s, w]) => {
    const renderSvg: RenderSvg = o => s.renderSvg({ ...o, write: w.writeDocumentSvg });
    function ExportDialogWithRenderers(props: Omit<ExportDialogProps, 'render' | 'renderSvg'>) {
      return <d.ExportDialog {...props} render={f.renderFrames} renderSvg={renderSvg} />;
    }
    return ExportDialogWithRenderers;
  }),
);

export const CodePanel = code1.Panel;
export const NodeCodePanel = code2.Panel;
export const NodeEditor = nodes.Panel;
export const Timeline = timeline.Panel;
export const ExportDialog = exporter.Panel;
export const CommandSearch = search.Panel;
/** Loads command search's code; open it after, so it renders without suspending (no reveal throttle). */
export const loadCommandSearch = search.load;

/** What a prefetch loads: a panel's code, and for export also the encoders it will need. */
const prefetchers = {
  export: () => Promise.all([exporter.load(), import('@/features/export/encode').then(m => m.preloadEncoders())]),
  timeline: () => timeline.load(),
  code: () => Promise.all([code1.load(), code2.load()]),
  nodes: () => nodes.load(),
  search: () => search.load(),
};
export type LazyPanel = keyof typeof prefetchers;

/** Starts loading a panel's code; safe to call any number of times (imports are cached). */
export function prefetch(panel: LazyPanel): void {
  void prefetchers[panel]().catch(() => {}); // a failed prefetch is retried when the panel opens
}

/** When the idle prefetch was asked for and when its first load began (performance.now()), for the tests. */
export const prefetchTimes: { requested?: number; started?: number } = {};

/** After startup, on idle, loads every panel in turn, the most likely first. Returns a cancel. */
export function prefetchAllWhenIdle(): () => void {
  prefetchTimes.requested = performance.now();
  // Command search first: small, and opened with a key at any moment (≤ 150 ms after first load).
  const order: LazyPanel[] = ['search', 'export', 'timeline', 'code', 'nodes'];
  let cancel = () => {};
  let stopped = false;
  const next = (i: number) => {
    if (stopped || i >= order.length) return;
    cancel = whenIdle(() => {
      prefetchTimes.started ??= performance.now();
      void prefetchers[order[i]!]()
        .catch(() => {})
        .then(() => next(i + 1));
    });
  };
  next(0);
  return () => {
    stopped = true;
    cancel();
  };
}

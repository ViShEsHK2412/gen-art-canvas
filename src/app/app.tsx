import { Profiler, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ProfilerOnRenderCallback, type ReactNode } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Badge } from '@/design-system/components/feedback';
import { Panel, PanelHeader } from '@/design-system/components/panel';
import { Splitter } from '@/design-system/components/splitter';
import { Tabs } from '@/design-system/components/tabs';
import { Toolbar, ToolbarSeparator, ToolbarSpacer } from '@/design-system/components/toolbar';
import { ConsoleLog } from '@/components/console-log';
import { Inspector } from '@/components/inspector';
import { AddLayerDialog, DeleteLayerDialog } from '@/features/presets/layer-dialogs';
import { LayerList } from '@/components/layer-list';
import { ProjectBar, type ProjectNote } from '@/components/project-bar';
import { Timecode } from '@/components/timecode';
import { createLegacyStore } from '@/features/document/legacy-actions';
import { emptyDocument, layerFromPreset, editable, randomSeed, stackOf, useDocument, useHistory, type DocumentState, type DocumentStore, type LayerGroup } from '@/lib/document';
import { isTransformKey, transformAt, type LayerTransform } from '@/lib/transform';
import { PRESET_SEED, PRESETS } from '@/lib/presets';
import { sketchStatus, type SketchStatus } from '@/lib/sketch-types';
import { FPS, P5_VERSION, useHostPool, useLayerLog, useNodeView } from '@/features/sketch-host/host-pool';
import { NodeProperties } from '@/components/node-properties';
import { paramsAt } from '@/lib/animation';
import { graphOf, isCodeNode, isNodeLayer, NODE_PRESET } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { useStableCallback } from './use-stable-callback';
import { CodePanel, ExportDialog, NodeCodePanel, NodeEditor, prefetch, prefetchAllWhenIdle, prefetchTimes, Timeline } from './lazy-panels';
import { PanelLoading } from '@/components/panel-loading';
import { paceNote, StatusBar } from '@/components/status-bar';
import type { ExportFormat, ExportSettings } from '@/features/export/encode';
import { exposeForTests, TEST_HOOKS } from '@/lib/dev-hook';
import { TooltipProvider } from '@/design-system/components/tooltip';
import type { ParamValues } from '@/lib/params';
import { fromProjectFile } from '@/features/project-io/project-file';
import { commits, contexts, frameDeltas, frameStats, frameWork, owned, Ring } from '@/lib/perf';
import { ArtboardSettings } from '@/components/artboard-settings';
import { ProjectError } from '@/features/project-io/project-file';
import { canUseFolders, downloadProject, openFolder, openProjectFile, pickFolder, readAutosave, saveToFolder, writeAutosave } from '@/features/project-io/storage';
import { SketchViewport, type ViewLayer } from '@/features/canvas/sketch-viewport';
import { createCamera } from '@/features/canvas/camera';
import { LIMITS, useLayout } from './use-layout';
import { createThumbnailCache, encodeThumbnail, THUMB_SIZE, type RenderThumbnail } from '@/features/presets/thumbnails';
import { renderFirstFrame } from '@/features/sketch-host/render-first-frame';

const FALLBACK_ARTBOARD = { width: 1080, height: 1080 };
const AUTOSAVE_MS = 800;
/** Main-thread milliseconds of the last autosaves, for the speed tests. */
const autosaveMs = new Ring(20);
const UNTITLED = 'Untitled project';

/** A preset's frame 0 at the seed it is added with, 256 px square on black, as WebP: the picker's thumbnail. */
const renderThumbnail: RenderThumbnail = async (preset, signal) => encodeThumbnail(await renderFirstFrame(layerFromPreset(preset, [], PRESET_SEED), signal), THUMB_SIZE);
/** One cache for the session: thumbnails also persist in IndexedDB across visits. */
const thumbnails = createThumbnailCache(renderThumbnail);

function starterDocument(): DocumentState {
  const first = layerFromPreset(PRESETS[0]!, [], PRESET_SEED);
  return { ...emptyDocument(), layers: [first], selectedId: first.id };
}

/** Loads the last autosave (or the starter project) before the editor mounts, so nothing flashes. */
export function App() {
  const [boot, setBoot] = useState<{ doc: DocumentState; name: string } | null>(null);
  useEffect(() => {
    let live = true;
    void readAutosave().then(saved => live && setBoot(saved ?? { doc: starterDocument(), name: UNTITLED }));
    return () => {
      live = false;
    };
  }, []);
  if (!boot) return <div className="h-dvh bg-surface-base" aria-busy="true" />;
  return (
    <TooltipProvider>
      <Editor initial={boot.doc} initialName={boot.name} />
    </TooltipProvider>
  );
}

type BottomTab = 'code' | 'timeline' | 'nodes';
interface Confirm {
  title: string;
  body: string;
  action: string;
  run: () => void;
}

/** Dev builds count React commits per panel (window.__gac.perf.commits), for "no commit during a gesture" checks. */
const onCommit: ProfilerOnRenderCallback = id => {
  commits[id] = (commits[id] ?? 0) + 1;
};
function Counted({ id, children }: { id: string; children: ReactNode }) {
  return TEST_HOOKS ? (
    <Profiler id={id} onRender={onCommit}>
      {children}
    </Profiler>
  ) : (
    children
  );
}

/** Playing below this, the footer names the layer that sets the pace. */
const SLOW_FPS = 55;

function Editor({ initial, initialName }: { initial: DocumentState; initialName: string }) {
  // The v2 store, behind v1's actions and v1's view of the document until the panels move over (1.21).
  const [store] = useState<DocumentStore>(() => createLegacyStore(initial, initialName));
  // The canvas camera: outside the document (never in undo) and outside React state.
  const [camera] = useState(() => createCamera());
  const doc = useDocument(store);
  const history = useHistory(store);
  const { dispatch } = store;
  const { pool, snapshot } = useHostPool(doc);
  const transport = useSyncExternalStore(pool.transport.subscribe, pool.transport.getState);
  useEffect(() => {
    exposeForTests('store', store);
    exposeForTests('perf', { contexts, frameStats, frameDeltas, frameWork, owned, commits, autosaveMs });
    exposeForTests('transport', pool.transport);
    exposeForTests('snapshot', () => pool.getSnapshot());
    exposeForTests('thumbnails', thumbnails.stats);
    exposeForTests('prefetch', prefetchTimes);
    // Exports the current document exactly as the export dialog would, returned as a data URL.
    // Loaded on call, so the hooks add nothing to the app's own loading.
    exposeForTests('exportFile', async (format: ExportFormat, s: Partial<ExportSettings> & { width: number; height: number }) => {
      const [{ runExport }, { renderFrames }] = await Promise.all([import('@/features/export/encode'), import('@/features/sketch-host/render-frames')]);
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(`test-export.${format}`, { create: true });
      const settings: ExportSettings = { format, density: 1, background: 'black', from: 0, to: 0, fps: format === 'gif' ? 20 : 30, quality: 'high', ...s };
      await runExport(renderFrames, store.getState(), settings, { kind: 'file', handle }, new AbortController().signal, () => {});
      const file = await handle.getFile();
      return await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
    });
    // A video's first frame as a PNG data URL, decoded with mediabunny (a <video> element is not exact).
    exposeForTests('firstVideoFrame', async (url: string) => {
      const m = await import('mediabunny');
      const input = new m.Input({ source: new m.BlobSource(await (await fetch(url)).blob()), formats: m.ALL_FORMATS });
      const frame = (await new m.CanvasSink((await input.getPrimaryVideoTrack())!).getCanvas(0))!;
      const c = document.createElement('canvas');
      c.width = frame.canvas.width;
      c.height = frame.canvas.height;
      c.getContext('2d')!.drawImage(frame.canvas, 0, 0);
      return c.toDataURL('image/png');
    });
    exposeForTests('exportSvg', async (width: number, height: number) => (await (await import('@/features/sketch-host/render-svg')).renderSvg({ doc: store.getState(), width, height, background: 'black', frame: 0, signal: new AbortController().signal })).svg);
    exposeForTests('exportHtml', async (width: number, height: number) => (await import('@/features/export/html-page')).buildHtmlPage(store.getState(), { width, height }, 'Test'));
  }, [store, pool]);
  const layout = useLayout();
  const [adding, setAdding] = useState(false);
  const [dialog, setDialog] = useState<{ key: number; code?: string }>({ key: 0 });
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [exporting, setExporting] = useState(false);
  // The export dialog loads on its first open, then stays mounted.
  const [exportMounted, setExportMounted] = useState(false);
  if (exporting && !exportMounted) setExportMounted(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>('code');

  // ---- project: name, folder, saved state, autosave ------------------------------------------
  const [name, setName] = useState(initialName);
  const folder = useRef<FileSystemDirectoryHandle | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [savedRevision, setSavedRevision] = useState(history.revision);
  const [note, setNote] = useState<ProjectNote | null>(null);
  const dirty = history.revision !== savedRevision;

  useEffect(() => {
    const t = setTimeout(() => {
      // Main-thread cost: the part before the first await (serialising the project).
      const t0 = performance.now();
      const saving = writeAutosave(store.getState(), name);
      autosaveMs.push(performance.now() - t0);
      saving.catch(() => setNote({ tone: 'error', text: 'Autosave failed: the browser refused storage. Save the project to a folder to keep it.' }));
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [history.revision, name, store]);

  const report = (e: unknown, action: string) => {
    if (e instanceof DOMException && e.name === 'AbortError') return; // the user closed the picker
    setNote({ tone: 'error', text: e instanceof ProjectError ? e.message : `${action} failed: ${e instanceof Error ? e.message : String(e)}` });
  };
  const time = () => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date());

  const save = async (choose: boolean) => {
    try {
      if (!canUseFolders()) {
        downloadProject(store.getState(), name);
        setSavedRevision(store.getHistory().revision);
        setNote({ tone: 'info', text: 'Downloaded the project as one file. Open it again with Open project.' });
        return;
      }
      if (choose || !folder.current) {
        folder.current = await pickFolder();
        setFolderName(folder.current.name);
      }
      const projectName = name === UNTITLED ? folder.current.name : name;
      setName(projectName);
      await saveToFolder(folder.current, store.getState(), projectName);
      setSavedRevision(store.getHistory().revision);
      setNote({ tone: 'info', text: `Saved to the folder "${folder.current.name}" at ${time()}.` });
    } catch (e) {
      report(e, 'Saving');
    }
  };

  const fileInput = useRef<HTMLInputElement>(null);
  const loaded = (r: { doc: DocumentState; name: string; problems: string[] }, where: string) => {
    pool.transport.seek(0);
    dispatch({ type: 'load', state: r.doc });
    setName(r.name);
    setSavedRevision(store.getHistory().revision);
    setNote(r.problems.length ? { tone: 'error', text: `Opened "${r.name}" with problems. ${r.problems.join(' ')}` } : { tone: 'info', text: `Opened "${r.name}" from ${where}.` });
  };
  // Opens a saved project the way File → Open does (dev builds only).
  const openForTests = useStableCallback(async (raw: unknown) => loaded(await fromProjectFile(raw, () => Promise.reject(new Error('Test projects keep their code inline.'))), 'a test'));
  useEffect(() => exposeForTests('openProject', openForTests), [openForTests]);
  const openNow = async () => {
    try {
      if (!canUseFolders()) return fileInput.current?.click();
      const dir = await pickFolder();
      const r = await openFolder(dir);
      folder.current = dir;
      setFolderName(dir.name);
      loaded(r, `the folder "${dir.name}"`);
    } catch (e) {
      report(e, 'Opening');
    }
  };
  const open = async () => {
    if (!dirty) return openNow();
    setConfirm({ title: `Open another project?`, body: `"${name}" has changes that are not saved to a folder. Opening replaces it here, and its autosave.`, action: 'Open project', run: () => void openNow() });
  };
  const newProjectNow = () => {
    pool.transport.seek(0);
    folder.current = null;
    setFolderName(null);
    dispatch({ type: 'load', state: starterDocument() });
    setName(UNTITLED);
    setSavedRevision(store.getHistory().revision);
    setNote(null);
  };
  const newProject = () => {
    if (!dirty) return newProjectNow();
    setConfirm({ title: 'Start a new project?', body: `"${name}" has changes that are not saved to a folder. A new project replaces it here, and its autosave.`, action: 'New project', run: newProjectNow });
  };

  // ---- derived view state ---------------------------------------------------------------------
  // Per-layer status reads only playing and fps, never the frame: keyed on those, it stays the same
  // object through playback, so the viewport and layer list do not re-render every frame.
  const { playing, fps } = transport;
  const statuses = useMemo(() => {
    const out: Record<string, SketchStatus> = {};
    for (const l of doc.layers) out[l.id] = sketchStatus(snapshot.statuses[l.id] ?? null, { playing, fps, frame: 0 });
    return out;
  }, [doc.layers, snapshot, playing, fps]);

  const selected = doc.layers.find(l => l.id === doc.selectedId) ?? null;
  // ---- node layers: the graph, the node selected in the editor, each node's last result --------
  const nodeLayer = selected && isNodeLayer(selected) ? selected : null;
  const nodeValue = nodeLayer?.values.graph;
  const graph = useMemo(() => (nodeValue === undefined ? null : graphOf({ values: { graph: nodeValue } })), [nodeValue]);
  const [nodePick, setNodePick] = useState<{ layer: string; node: string | null } | null>(null);
  const selectedNode = nodeLayer && nodePick?.layer === nodeLayer.id && graph?.nodes.some(n => n.id === nodePick.node) ? nodePick.node : null;
  // A selected Code node takes the Code tab: its code is what there is to edit.
  const codeNode = (selectedNode && graph?.nodes.find(n => n.id === selectedNode && isCodeNode(n))) || null;
  const layerLog = useLayerLog(pool, selected?.id ?? null);
  const clearLog = useCallback(() => selected && pool.clearLog(selected.id), [pool, selected]);
  const consoleLog = useMemo(() => (selected ? <ConsoleLog lines={layerLog.lines} dropped={layerLog.dropped} onClear={clearLog} /> : null), [selected, layerLog, clearLog]);
  const nodeView = useNodeView(pool, nodeLayer?.id ?? null);
  const nodeInfo = nodeView?.info;
  const onGraph = (g: GraphDef, merge?: string) => nodeLayer && dispatch({ type: 'graph', id: nodeLayer.id, graph: g, merge });
  const onSelectNode = (id: string | null) => nodeLayer && setNodePick({ layer: nodeLayer.id, node: id });
  const addNodeLayer = () => {
    dispatch({ type: 'add', preset: NODE_PRESET });
    setBottomTab('nodes');
  };
  const selectedTracks = useMemo(() => doc.tracks.filter(t => t.layerId === selected?.id), [doc.tracks, selected?.id]);
  const anyReady = doc.layers.some(l => snapshot.statuses[l.id]?.kind === 'ready');
  // Once every visible layer has its first picture, the heavy panels' code loads in the background,
  // on idle, so it never competes with startup.
  const pictured = doc.layers.every(l => !l.visible || !l.runnable || (snapshot.statuses[l.id] && snapshot.statuses[l.id]!.kind !== 'booting'));
  const prefetching = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (pictured && !prefetching.current) prefetching.current = prefetchAllWhenIdle();
  }, [pictured]);
  useEffect(() => () => prefetching.current?.(), []);
  const overall: SketchStatus = transport.playing ? { kind: 'running', fps: transport.fps } : anyReady ? { kind: 'paused' } : selected ? (statuses[selected.id] ?? { kind: 'empty' }) : { kind: 'empty' };

  const bottomHost = doc.layers[0] ? snapshot.hosts.get(doc.layers[0].id) : undefined;
  const artboard = doc.artboard === 'auto' ? (bottomHost && bottomHost.size.width > 0 ? bottomHost.size : FALLBACK_ARTBOARD) : doc.artboard;

  // Transforms follow the playhead only when one is keyframed, so a still document never re-renders per frame.
  const transformTracks = useMemo(() => doc.tracks.filter(t => isTransformKey(t.param) && t.keys.length), [doc.tracks]);
  const transformFrame = transformTracks.length ? transport.frame : 0;
  const viewLayers = useMemo<ViewLayer[]>(() => {
    const stack = new Map(stackOf(doc, () => true).map(s => [s.layer.id, s]));
    const maskOf = new Map([...stack.values()].flatMap(s => (s.mask ? [[s.mask.layer.id, s.layer.id] as const] : [])));
    return doc.layers.map(l => {
      const s = stack.get(l.id);
      return {
        id: l.id,
        name: l.name,
        visible: !!s,
        opacity: s?.opacity ?? l.opacity,
        blend: l.blend,
        status: statuses[l.id] ?? { kind: 'empty' },
        frames: snapshot.hosts.get(l.id) ?? null,
        transform: transformTracks.some(t => t.layerId === l.id) ? transformAt(l.transform, transformTracks.filter(t => t.layerId === l.id), transformFrame) : l.transform,
        maskedBy: s?.mask ? { id: s.mask.layer.id, inverted: s.mask.inverted } : null,
        isMask: maskOf.has(l.id),
      };
    });
  }, [doc, statuses, snapshot, transformTracks, transformFrame]);

  const toggle = useCallback(() => (transport.playing ? pool.transport.pause() : pool.transport.play()), [pool, transport.playing]);
  const openAdd = (code?: string) => {
    setDialog(d => ({ key: d.key + 1, code }));
    setAdding(true);
  };
  const askDelete = (id: string) => {
    const l = store.getState().layers.find(x => x.id === id);
    if (l && !l.locked) setDeleting(id);
  };

  // ---- keyboard: undo/redo, save/open (the canvas owns Space and the zoom keys) -------------------
  const actions = useRef({ toggle, save, open, exportOpen: () => {}, focus: () => {} });
  useEffect(() => {
    actions.current = { toggle, save, open, exportOpen: () => doc.layers.length > 0 && setExporting(true), focus: layout.toggleFocus };
  });
  // Stable, so the memoized canvas does not re-render when play state changes.
  const togglePlay = useCallback(() => actions.current.toggle(), []);
  useEffect(() => {
    const typing = (t: Element | null) => !!t?.closest('input, textarea, select, [contenteditable="true"], .cm-editor');
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target instanceof Element ? e.target : null;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const a = actions.current;
      if (mod && k === 's') {
        e.preventDefault();
        void a.save(e.shiftKey);
      } else if (mod && e.shiftKey && k === 'e') {
        e.preventDefault();
        a.exportOpen();
      } else if (mod && k === 'o') {
        e.preventDefault();
        void a.open();
      } else if (mod && !typing(t) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if (mod && !typing(t) && k === 'y') {
        e.preventDefault();
        store.redo();
      } else if (mod && e.code === 'Backslash') {
        // Focus mode: every panel hidden. Esc does not leave it; Ctrl+\ again does.
        e.preventDefault();
        a.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  // Ctrl+V outside a text field: treat the clipboard text as a sketch to add.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (adding || t?.closest('input, textarea, [contenteditable="true"], .cm-editor, dialog')) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      e.preventDefault();
      setDialog(d => ({ key: d.key + 1, code: text }));
      setAdding(true);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [adding]);

  // Stable handlers for the memoized panels.
  const onSelectLayer = useStableCallback((id: string) => dispatch({ type: 'select', id }));
  const onRenameLayer = useStableCallback((id: string, nm: string) => dispatch({ type: 'rename', id, name: nm }));
  const onMoveLayer = useStableCallback((id: string, to: number, group?: string | null) => dispatch({ type: 'move', id, to, group }));
  const onGroupLayer = useStableCallback((id: string) => dispatch({ type: 'group', ids: [id] }));
  const onUngroup = useStableCallback((group: string) => dispatch({ type: 'ungroup', group }));
  const onGroupSet = useStableCallback((group: string, patch: Partial<Omit<LayerGroup, 'id'>>) => dispatch({ type: 'setGroup', group, patch }));
  const onToggleLayer = useStableCallback((id: string, field: 'visible' | 'locked') => {
    const l = store.getState().layers.find(x => x.id === id);
    if (l) dispatch({ type: 'set', id, patch: { [field]: !l[field] } });
  });
  const onRemoveLayer = useStableCallback(askDelete);
  const onAddLayer = useStableCallback(() => openAdd());
  const onRestartLayer = useStableCallback((id: string) => dispatch({ type: 'restart', id }));
  // Artboard handles: on a keyframed value the drag sets the key at the playhead, as the inspector does.
  const onDragTransform = useStableCallback((id: string, patch: Partial<LayerTransform>) => dispatch({ type: 'transform', id, patch, frame: pool.transport.getState().frame }));
  const onDraft = useStableCallback((draft: string) => selected && dispatch({ type: 'draft', id: selected.id, draft }));
  const onRunCode = useStableCallback(() => selected && !selected.locked && dispatch({ type: 'run', id: selected.id }));
  const onRevertCode = useStableCallback(() => selected && dispatch({ type: 'draft', id: selected.id, draft: selected.code }));

  // Below 60 fps the slowest layer sets the pace (frames are never skipped): say which one and why.
  const pace = (() => {
    if (!transport.playing || transport.fps === 0 || transport.fps >= SLOW_FPS) return null;
    let slowest: { name: string; ms: number; p5: boolean } | null = null;
    for (const l of doc.layers) {
      const ms = l.visible ? (snapshot.hosts.get(l.id)?.drawMs ?? 0) : 0;
      if (ms > (slowest?.ms ?? 0)) slowest = { name: l.name, ms, p5: l.runtime === 'p5' && l.p5 !== 'q5' };
    }
    return paceNote(transport.fps, slowest);
  })();

  // For the HUD: read when it refreshes (4 Hz), never on render. Hosts keep their draw times live.
  const hudStats = useStableCallback(() => {
    const t = pool.transport.getState();
    let slowest: { name: string; ms: number } | null = null;
    if (t.playing) {
      for (const l of store.getState().layers) {
        const ms = l.visible ? (snapshot.hosts.get(l.id)?.drawMs ?? 0) : 0;
        if (ms > (slowest?.ms ?? 0)) slowest = { name: l.name, ms };
      }
    }
    return { fps: t.fps, playing: t.playing, slowest };
  });

  // Present's R: a new seed for every unlocked layer, as one undo step.
  const onReseedAll = useStableCallback(() => {
    const d = store.getState();
    const seeds = Object.fromEntries(d.layers.filter(l => editable(d, l)).map(l => [l.id, randomSeed()]));
    if (Object.keys(seeds).length) dispatch({ type: 'seeds', seeds });
  });
  const presentRef = useRef<(() => void) | null>(null);
  const onSelectArtboard = useStableCallback(() => dispatch({ type: 'select', id: null }));
  // Snapshots remember each layer's seed and values; Restore puts them back as one undo step.
  const snapshotLayers = useStableCallback(() => store.getState().layers.map(l => ({ id: l.id, seed: l.seed, values: l.values })));
  const onRestoreSettings = useStableCallback((layers: { id: string; seed: number; values: ParamValues }[]) => dispatch({ type: 'restoreSettings', layers }));

  const deletingLayer = doc.layers.find(l => l.id === deleting) ?? null;
  const { sizes } = layout;
  const vars = { '--left': `${sizes.left}px`, '--right': `${sizes.right}px`, '--bottom': `${sizes.bottom}px` } as CSSProperties;
  const frame = transport.frame;
  // What the exposed inputs are set to at the playhead, keyframes included, for the nodes to show.
  // Kept as JSON so the node editor redraws when one of them changes, not on every frame of playback.
  const exposedJson =
    nodeLayer && graph?.exposed?.length
      ? (() => {
          const at = paramsAt(nodeLayer.params, nodeLayer.values, selectedTracks, frame);
          return JSON.stringify(Object.fromEntries(graph.exposed.map(x => [x.key, at[x.key]])));
        })()
      : null;
  const layerValues = useMemo(() => (exposedJson ? (JSON.parse(exposedJson) as Record<string, unknown>) : undefined), [exposedJson]);
  const trackCount = doc.tracks.length;
  const bottomTabs = useMemo(
    () => (
      <Tabs
        label="Bottom panel"
        items={[
          { value: 'code', label: 'Code' },
          { value: 'timeline', label: trackCount ? `Timeline (${trackCount})` : 'Timeline' },
          { value: 'nodes', label: 'Nodes' },
        ]}
        value={bottomTab}
        onChange={setBottomTab}
        onPreview={tab => prefetch(tab)}
      />
    ),
    [bottomTab, trackCount],
  );

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto_var(--bottom)_auto] overflow-hidden bg-surface-base text-fg-primary" style={vars}>
      <Toolbar label="Project">
        <ProjectBar name={name} folder={folderName} dirty={dirty} canUseFolders={canUseFolders()} onRename={setName} onNew={newProject} onOpen={() => void open()} onSave={() => void save(false)} onSaveAs={() => void save(true)} />
        <Button variant="ghost" size="sm" icon="export" onClick={() => setExporting(true)} onPointerEnter={() => prefetch('export')} onFocus={() => prefetch('export')} disabled={doc.layers.length === 0} title="Export a video, GIF or image (Ctrl+Shift+E)">
          Export
        </Button>
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="undo" label="Undo (Ctrl+Z)" disabled={!history.canUndo} onClick={store.undo} />
        <IconButton variant="ghost" icon="redo" label="Redo (Ctrl+Shift+Z)" disabled={!history.canRedo} onClick={store.redo} />
        <ToolbarSeparator />
        <Button variant="ghost" size="sm" icon="plus" onClick={() => openAdd()}>
          Add layer
        </Button>
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="skip-back" label="Back to the start" onClick={() => pool.transport.seek(0)} disabled={doc.layers.length === 0} />
        <IconButton variant="ghost" icon={transport.playing ? 'pause' : 'play'} look="fill" label={transport.playing ? 'Pause (Space)' : 'Play (Space)'} onClick={toggle} disabled={!anyReady && !transport.playing} />
        <Timecode source={pool.transport} fps={FPS} frame={frame} />
        <ToolbarSpacer />
        <IconButton variant="ghost" icon="panel-left" label={sizes.left ? 'Hide layers panel' : 'Show layers panel'} pressed={sizes.left > 0} onClick={() => layout.toggle('left')} />
        <IconButton variant="ghost" icon="panel-bottom" label={sizes.bottom ? 'Hide code and timeline' : 'Show code and timeline'} pressed={sizes.bottom > 0} onClick={() => layout.toggle('bottom')} />
        <IconButton variant="ghost" icon="panel-right" label={sizes.right ? 'Hide inspector' : 'Show inspector'} pressed={sizes.right > 0} onClick={() => layout.toggle('right')} />
        <IconButton variant="ghost" icon="maximize" label="Present" shortcut={['F']} disabled={doc.layers.length === 0} onClick={() => presentRef.current?.()} />
        <ToolbarSeparator />
        <Badge>p5 {P5_VERSION}</Badge>
      </Toolbar>

      <div className="grid min-h-0 grid-cols-[var(--left)_auto_minmax(0,1fr)_auto_var(--right)]">
        {sizes.left > 0 ? (
          <Counted id="layers">
          <LayerList
            layers={doc.layers}
            groups={doc.groups}
            selectedId={doc.selectedId}
            onGroup={onGroupLayer}
            onUngroup={onUngroup}
            onGroupSet={onGroupSet}
            statuses={statuses}
            onSelect={onSelectLayer}
            onRename={onRenameLayer}
            onMove={onMoveLayer}
            onToggle={onToggleLayer}
            onRemove={onRemoveLayer}
            onAdd={onAddLayer}
          />
          </Counted>
        ) : (
          <div />
        )}
        <Splitter label="Resize layers panel" orientation="vertical" value={sizes.left} min={LIMITS.left.min} max={layout.max.left} onChange={v => layout.set('left', v)} onReset={() => layout.reset('left')} />
        <Counted id="viewport">
          <SketchViewport camera={camera} viewKey={name} onTogglePlay={togglePlay} hudStats={hudStats} playing={transport.playing} onReseed={onReseedAll} presentRef={presentRef} snapshotLayers={snapshotLayers} onRestoreSettings={onRestoreSettings} artboardName={name} onSelectArtboard={onSelectArtboard} layers={viewLayers} artboard={artboard} refining={snapshot.refining.size > 0} selectedId={doc.selectedId} onRestart={onRestartLayer} onNewLayer={onAddLayer} onTransform={onDragTransform} selectedLocked={!!selected && !editable(doc, selected)} />
        </Counted>
        <Splitter label="Resize inspector" orientation="vertical" grows="backward" value={sizes.right} min={LIMITS.right.min} max={layout.max.right} onChange={v => layout.set('right', v)} onReset={() => layout.reset('right')} />
        {sizes.right > 0 ? (
          <Counted id="inspector">
          <Inspector
            layer={selected}
            empty={<ArtboardSettings artboard={doc.artboard} size={artboard} onChange={size => dispatch({ type: 'artboard', size })} />}
            tracks={selectedTracks}
            frame={frame}
            fps={FPS}
            onToggleKey={key => selected && dispatch({ type: 'toggleKey', id: selected.id, key, frame })}
            onParam={(key, value) => selected && dispatch({ type: 'param', id: selected.id, key, value, frame })}
            onSet={patch => selected && dispatch({ type: 'set', id: selected.id, patch })}
            onTransform={patch => selected && dispatch({ type: 'transform', id: selected.id, patch })}
            onResetTransform={() => selected && dispatch({ type: 'resetTransform', id: selected.id })}
            canMask={!!selected && doc.layers.indexOf(selected) > 0 && doc.layers[doc.layers.indexOf(selected) - 1]!.group === selected.group}
            groupLocked={!!selected && doc.groups.some(g => g.id === selected.group && g.locked)}
            group={selected?.group ? doc.groups.find(g => g.id === selected.group) : undefined}
            onGroupSet={patch => selected?.group && onGroupSet(selected.group, patch)}
            onUngroup={() => selected?.group && onUngroup(selected.group)}
            onResetParams={() => selected && dispatch({ type: 'resetParams', id: selected.id })}
            onNewSeed={(given?: number) => {
              if (!selected) return;
              const seed = given ?? randomSeed();
              // Its own undo step: two quick rolls are two steps, unlike typing a seed.
              dispatch({ type: 'seeds', seeds: { [selected.id]: seed } });
              return seed;
            }}
            onDelete={() => selected && askDelete(selected.id)}
            nodes={nodeLayer && graph ? <NodeProperties graph={graph} nodeId={selectedNode} info={nodeInfo} locked={nodeLayer.locked} onGraph={onGraph} onEditCode={() => setBottomTab('code')} /> : undefined}
          />
          </Counted>
        ) : (
          <div />
        )}
      </div>

      <Splitter label="Resize bottom panel" orientation="horizontal" grows="backward" value={sizes.bottom} min={LIMITS.bottom.min} max={layout.max.bottom} onChange={v => layout.set('bottom', v)} onReset={() => layout.reset('bottom')} />
      {sizes.bottom === 0 ? (
        <div />
      ) : bottomTab === 'code' && nodeLayer && graph && codeNode ? (
        <Suspense fallback={<PanelLoading label="Code" heading={bottomTabs} />}>
          <NodeCodePanel heading={bottomTabs} layerId={nodeLayer.id} graph={graph} node={codeNode} info={nodeInfo} locked={nodeLayer.locked} onGraph={onGraph} console={consoleLog} />
        </Suspense>
      ) : bottomTab === 'code' ? (
        <Suspense fallback={<PanelLoading label="Code" heading={bottomTabs} />}>
        <CodePanel
          heading={bottomTabs}
          layer={selected}
          status={selected ? (statuses[selected.id] ?? null) : null}
          onDraft={onDraft}
          onRun={onRunCode}
          onRevert={onRevertCode}
          console={consoleLog}
        />
        </Suspense>
      ) : bottomTab === 'nodes' ? (
        <Suspense fallback={<PanelLoading label="Nodes" heading={bottomTabs} />}>
        <NodeEditor
          heading={bottomTabs}
          layerId={nodeLayer?.id ?? null}
          graph={graph ?? { nodes: [], edges: [] }}
          info={nodeInfo}
          live={nodeView}
          layerValues={layerValues}
          locked={nodeLayer?.locked ?? false}
          selectedNode={selectedNode}
          onSelectNode={onSelectNode}
          onGraph={onGraph}
          onAddNodeLayer={addNodeLayer}
        />
        </Suspense>
      ) : (
        <Suspense fallback={<PanelLoading label="Timeline" heading={bottomTabs} />}>
        <Panel label="Timeline">
          <PanelHeader>{bottomTabs}</PanelHeader>
          <Timeline
            layers={doc.layers}
            tracks={doc.tracks}
            frame={frame}
            duration={doc.duration}
            fps={FPS}
            loop={doc.loop}
            ticks={pool.transport}
            onSeek={f => pool.transport.seek(f)}
            onMoveKey={(id, key, keyId, f) => dispatch({ type: 'moveKey', id, key, keyId, frame: f })}
            onRemoveKey={(id, key, keyId) => dispatch({ type: 'removeKey', id, key, keyId })}
            onKeyEase={(id, key, keyId, ease) => dispatch({ type: 'keyEase', id, key, keyId, ease })}
            onDuration={frames => dispatch({ type: 'duration', frames })}
            onLoop={loop => dispatch({ type: 'loop', loop })}
            onSelectLayer={id => dispatch({ type: 'select', id })}
          />
        </Panel>
        </Suspense>
      )}

      <StatusBar status={overall} pace={pace} note={note} artboard={artboard} layerCount={doc.layers.length} />

      <input
        ref={fileInput}
        type="file"
        accept=".json,.gac.json"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void openProjectFile(f).then(r => loaded(r, f.name), err => report(err, 'Opening'));
        }}
      />
      {/* Mounted from its first open on, so closing keeps its settings. */}
      {exportMounted && (
        <Suspense fallback={null}>
          <ExportDialog open={exporting} onClose={() => setExporting(false)} doc={doc} artboard={artboard} frame={frame} projectName={name} onBusy={busy => busy && pool.transport.pause()} />
        </Suspense>
      )}
      <AddLayerDialog key={dialog.key} open={adding} pastedCode={dialog.code} thumbnails={thumbnails} onClose={() => setAdding(false)} onAdd={(preset, seed) => {
          dispatch({ type: 'add', preset, seed });
          if (preset.id === NODE_PRESET.id) setBottomTab('nodes');
        }} />
      <DeleteLayerDialog
        name={deletingLayer?.name ?? null}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) dispatch({ type: 'remove', id: deleting });
          setDeleting(null);
        }}
      />
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm?.title ?? ''}
        footer={
          <>
            <Button autoFocus onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                c?.run();
              }}
            >
              {confirm?.action ?? ''}
            </Button>
          </>
        }
      >
        <p className="wrap-anywhere">{confirm?.body}</p>
      </Dialog>
    </div>
  );
}

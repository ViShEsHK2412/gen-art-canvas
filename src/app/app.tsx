import { commands, useCommands } from '@/features/input/commands';
import { bindKeys } from '@/features/input/keymap';
import { ShortcutSheet } from '@/features/input/shortcut-sheet';
import { Profiler, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ProfilerOnRenderCallback, type ReactNode } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Badge } from '@/design-system/components/feedback';
import { Panel, PanelHeader } from '@/design-system/components/panel';
import { Splitter } from '@/design-system/components/splitter';
import { Tabs } from '@/design-system/components/tabs';
import { Toolbar, ToolbarSeparator, ToolbarSpacer } from '@/design-system/components/toolbar';
import { ConsoleLog } from '@/components/console-log';
import { Inspector, type InspectorProps } from '@/components/inspector/inspector';
import { AddLayerDialog, DeleteLayerDialog } from '@/features/presets/layer-dialogs';
import { COST_BADGE_MS, LayerList } from '@/components/layer-list';
import { ProjectBar, type ProjectNote } from '@/components/project-bar';
import { Timecode } from '@/components/timecode';
import { UndoHistory } from '@/components/undo-history';
import { AdjustLastHost } from '@/features/canvas/adjust-last';
import { createAdjuster } from '@/features/document/adjust';
import { createAppStore, type AppStore } from '@/features/document/app-store';
import type { DocAction, GroupFields } from '@/features/document/actions';
import { layerParamsAt, layerTransformAt, VIEW_RESOLVE, type DocView, type LayerView } from '@/features/document/views';
import { createFrameDispatch, type FrameDispatch } from '@/features/document/frame-dispatch';
import { createShells, selectedSlice, transformTracksOf, type LayerShell } from '@/features/document/slices';
import { shallowEqual, useDoc, useSlice } from '@/features/document/use-doc';
import { emptyDocument, layerFromPreset, editable, randomSeed, stackOf, type DocumentState } from '@/lib/document';
import type { Track } from '@/lib/animation';
import type { LayerTransform } from '@/lib/transform';
import { PRESET_SEED, PRESETS } from '@/lib/presets';
import { sketchStatus, type SketchStatus } from '@/lib/sketch-types';
import { FPS, P5_VERSION, useHostPool, useHosts, useLayerLog, useNodeView, useRefining, type HostPool } from '@/features/sketch-host/host-pool';
import { NodeProperties } from '@/components/node-properties';
import { graphOf, isCodeNode, NODE_PRESET } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { useStableCallback } from './use-stable-callback';
import { CodePanel, CommandSearch, ExportDialog, loadCommandSearch, NodeCodePanel, NodeEditor, prefetch, prefetchAllWhenIdle, prefetchTimes, Timeline } from './lazy-panels';
import { PanelLoading } from '@/components/panel-loading';
import { paceNote, StatusBar } from '@/components/status-bar';
import type { ExportFormat, ExportSettings } from '@/features/export/encode';
import { exposeForTests, TEST_HOOKS } from '@/lib/dev-hook';
import { TooltipProvider } from '@/design-system/components/tooltip';
import type { ParamValue, ParamValues } from '@/lib/params';
import type { ComponentProps } from 'react';
import { commits, contexts, frameDeltas, frameStats, frameWork, owned, Ring, scrubWork } from '@/lib/perf';
import { ArtboardSettings } from '@/components/artboard-settings';
import { ProjectError } from '@/features/project-io/project-file';
import { canUseFolders, pickFolder, pickProjectFile, saveSingleFile, saveToFolder, type Opened } from '@/features/project-io/storage';
import { fromLegacy } from '@/features/document/migrate';
import { lockedIn, removeObject } from '@/features/document/ops';
import type { HistoryView, StoreState } from '@/features/document/store';
import { settledRuns, useEvaluator } from './use-evaluator';
import { SketchViewport, type ViewLayer } from '@/features/canvas/sketch-viewport';
import { createCamera } from '@/features/canvas/camera';
import { previewDensity, quality } from '@/features/canvas/crisp';
import { LIMITS, useLayout } from './use-layout';
import { createThumbnailCache, encodeThumbnail, THUMB_SIZE, type RenderThumbnail } from '@/features/presets/thumbnails';
import { renderFirstFrame } from '@/features/sketch-host/render-first-frame';
import { ToolStrip, useToolCommands } from '@/features/tools/tool-strip';
import { AlignRow } from '@/features/tools/arrange/align-row';
import { useArrange } from '@/features/tools/arrange/use-arrange';
import { useSelectTool } from '@/features/tools/select/use-select-tool';
import { selectedShape, ShapeInspector } from '@/features/tools/shapes/shape-inspector';
import { pointerStats } from '@/features/input/pointer';
import { tools } from '@/features/input/tool-state';

const FALLBACK_ARTBOARD = { width: 1080, height: 1080 };
/** Main-thread milliseconds of the last autosaves, for the speed tests. */
const autosaveMs = new Ring(20);
const UNTITLED = 'Untitled project';

/** A preset's frame 0 at the seed it is added with, 256 px square on black, as WebP: the picker's thumbnail. */
const renderThumbnail: RenderThumbnail = async (preset, signal) => encodeThumbnail(await renderFirstFrame(layerFromPreset(preset, [], PRESET_SEED), signal), THUMB_SIZE);
/** One cache for the session: thumbnails also persist in IndexedDB across visits. */
const thumbnails = createThumbnailCache(renderThumbnail);

/** The Flow lines example the app used to open on: tests load it (`loadStarter`) for a known picture. */
function starterDocument(): DocumentState {
  const first = layerFromPreset(PRESETS[0]!, [], PRESET_SEED);
  return { ...emptyDocument(), layers: [first], selectedId: first.id };
}

/** The project worker's client (opening and the autosave, 1.20): fetched at boot, beside the app's own code. */
const projectIo = () => import('@/features/project-io/autosave-worker');

/** Loads the last autosave (or an empty artboard, 2.19) before the editor mounts, so nothing flashes. */
export function App() {
  const [boot, setBoot] = useState<{ state: StoreState; name: string } | null>(null);
  useEffect(() => {
    let live = true;
    const blank = { state: fromLegacy(emptyDocument(), UNTITLED), name: UNTITLED };
    // The autosave is read, migrated and checked in the project worker; an unreadable one starts fresh.
    void projectIo()
      .then(m => m.bootProject())
      .catch(() => null)
      .then(saved => live && setBoot(saved ? { state: { doc: saved.doc, session: saved.session }, name: saved.name } : blank));
    return () => {
      live = false;
    };
  }, []);
  if (!boot) return <div className="h-dvh bg-surface-base" aria-busy="true" />;
  return (
    <TooltipProvider>
      <Editor initial={boot.state} initialName={boot.name} />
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

/** Undo History rows are the same when the position and every label are. */
const sameRows = (a: HistoryView, b: HistoryView) => a.index === b.index && a.entries.length === b.entries.length && a.entries.every((e, i) => e.label === b.entries[i]!.label);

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

function Editor({ initial, initialName }: { initial: StoreState; initialName: string }) {
  // The v2 store: panels read its view and change it through the actions.
  const [store] = useState<AppStore>(() => createAppStore(initial));
  // Adjust last action (2.17): the op just done offers its inputs; a tool change ends the offer.
  const [adjuster] = useState(() => createAdjuster(store.doc));
  useEffect(() => tools.subscribe(() => adjuster.dismiss()), [adjuster]);
  const adjustOpen = useRef<(() => boolean) | null>(null);
  const adjustCorner = useMemo(() => <AdjustLastHost adjuster={adjuster} openRef={adjustOpen} />, [adjuster]);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Only what the list shows: a scrub merges into the top step every frame (a new snapshot, same rows),
  // and re-rendering the editor for it was found at the Phase 2 gate (e2e slices).
  const historyRows = useSlice(store.doc.subscribe, store.doc.getHistory, h => h, sameRows);
  // Scrubs apply once a frame, the latest value per field; any other change applies what waits first.
  const [frames] = useState(() => createFrameDispatch());
  // The canvas camera: outside the document (never in undo) and outside React state.
  const [camera] = useState(() => createCamera());
  // The editor's own slice: layers without their values or code, so a scrub does not re-render it.
  const [shells] = useState(createShells);
  const doc = useDoc(store, s => editorSlice(s, shells), shallowEqual);
  const history = useSlice(store.subscribe, store.getHistory, h => ({ canUndo: h.canUndo, canRedo: h.canRedo }), shallowEqual);
  const dispatch = useStableCallback((action: DocAction) => {
    frames.flush();
    store.dispatch(action);
  });
  const undo = useStableCallback(() => {
    frames.flush();
    store.undo();
  });
  const redo = useStableCallback(() => {
    frames.flush();
    store.redo();
  });
  const jumpTo = useStableCallback((index: number) => {
    frames.flush();
    store.doc.jumpTo(index);
  });
  /** The v2 document now, with any waiting scrub applied: what is saved. */
  const currentDoc = useStableCallback(() => {
    frames.flush();
    return store.doc.getState().doc;
  });
  /** The document now, with any waiting scrub applied: what saving and exporting read. */
  const current = useStableCallback((): DocView => {
    frames.flush();
    return store.getState();
  });
  useEffect(() => {
    if (TEST_HOOKS) commits.editor = (commits.editor ?? 0) + 1;
  });
  const { pool, statuses: hostStatuses } = useHostPool(store);
  /** The hosts now, for reads during render or in handlers (the canvas subscribes to them itself). */
  const hostsNow = () => pool.getSnapshot().hosts;
  const transport = useSyncExternalStore(pool.transport.subscribe, pool.transport.getState);
  useEvaluator(store.doc, pool.transport, camera);
  useEffect(() => {
    // Reads apply a waiting scrub first, as saving does.
    exposeForTests('store', { ...store, getState: current, dispatch, undo, redo });
    exposeForTests('tools', tools);
    exposeForTests('pointerStats', pointerStats);
    exposeForTests('perf', { contexts, frameStats, frameDeltas, frameWork, owned, commits, autosaveMs, scrubWork });
    exposeForTests('transport', pool.transport);
    exposeForTests('snapshot', () => pool.getSnapshot());
    exposeForTests('loseLayerContext', (id: string) => pool.getSnapshot().hosts.get(id)?.loseContextForTests());
    exposeForTests('layerStarts', (id: string) => pool.getSnapshot().hosts.get(id)?.starts ?? -1);
    exposeForTests('thumbnails', thumbnails.stats);
    exposeForTests('prefetch', prefetchTimes);
    // Exports the current document exactly as the export dialog would, returned as a data URL.
    // Loaded on call, so the hooks add nothing to the app's own loading.
    exposeForTests('exportFile', async (format: ExportFormat, s: Partial<ExportSettings> & { width: number; height: number }) => {
      const [{ runExport }, { renderFrames }] = await Promise.all([import('@/features/export/export-client'), import('@/features/sketch-host/render-frames')]);
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(`test-export.${format}`, { create: true });
      const settings: ExportSettings = { format, density: 1, background: 'black', from: 0, to: 0, fps: format === 'gif' ? 20 : 30, quality: 'high', ...s };
      pool.lendWebgl(true); // as the export dialog does
      try {
        await runExport(renderFrames, current(), settings, { kind: 'file', handle }, new AbortController().signal, () => {});
      } finally {
        pool.lendWebgl(false);
      }
      const file = await handle.getFile();
      return await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
    });
    // How many export workers were made (one, on the first export, then kept). Importing the client makes none.
    exposeForTests('exportWorkers', async () => (await import('@/features/export/export-client')).exportWorkers.created);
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
    exposeForTests('exportSvg', async (width: number, height: number, background: 'black' | 'transparent' = 'black') => {
      const [s, w] = await Promise.all([import('@/features/sketch-host/render-svg'), import('@/features/svg/svg-client')]);
      return (await s.renderSvg({ doc: current(), write: w.writeDocumentSvg, width, height, background, frame: 0, signal: new AbortController().signal })).svg;
    });
    exposeForTests('exportHtml', async (width: number, height: number) => (await import('@/features/export/html-page')).buildHtmlPage(current(), { width, height }, 'Test'));
  }, [store, pool, current, dispatch, undo, redo]);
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
  const [savedRevision, setSavedRevision] = useState(() => store.getHistory().revision);
  const [note, setNote] = useState<ProjectNote | null>(null);
  const dirty = useSlice(store.subscribe, store.getHistory, h => h.revision !== savedRevision);

  // Autosave (1.20): 1 s after the last change, and at least every 10 s while editing goes on. The project
  // worker keeps its own copy of the document from the store's patches and writes it; the page only
  // sends the name. Followed outside React, so a scrub renders nothing.
  const nameRef = useRef(name);
  const autosaver = useRef<import('@/features/project-io/autosave-worker').Autosaver | null>(null);
  useEffect(() => {
    let gone = false;
    void projectIo().then(m => {
      if (gone) return;
      autosaver.current = m.followForAutosave(
        store.doc,
        () => nameRef.current,
        ms => autosaveMs.push(ms),
        () => setNote({ tone: 'error', text: 'Autosave failed: the browser refused storage. Save the project to a folder to keep it.' }),
      );
    });
    return () => {
      gone = true;
      autosaver.current?.stop();
      autosaver.current = null;
    };
  }, [store]);
  // A new name is saved too.
  useEffect(() => {
    nameRef.current = name;
    autosaver.current?.changed();
  }, [name]);

  const report = (e: unknown, action: string) => {
    if (e instanceof DOMException && e.name === 'AbortError') return; // the user closed the picker
    setNote({ tone: 'error', text: e instanceof ProjectError ? e.message : `${action} failed: ${e instanceof Error ? e.message : String(e)}` });
  };
  const time = () => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date());

  const save = async (choose: boolean) => {
    try {
      if (!canUseFolders()) {
        await saveSingleFile(currentDoc(), name);
        setSavedRevision(store.getHistory().revision);
        setNote({ tone: 'info', text: `Saved the project as one file at ${time()}. Open it again with Open project.` });
        return;
      }
      if (choose || !folder.current) {
        folder.current = await pickFolder();
        setFolderName(folder.current.name);
      }
      const projectName = name === UNTITLED ? folder.current.name : name;
      setName(projectName);
      const missing = await saveToFolder(folder.current, currentDoc(), projectName);
      setSavedRevision(store.getHistory().revision);
      setNote(missing.length ? { tone: 'error', text: `Saved to the folder "${folder.current.name}", but these files could not be copied: ${missing.join(', ')}.` } : { tone: 'info', text: `Saved to the folder "${folder.current.name}" at ${time()}.` });
    } catch (e) {
      report(e, 'Saving');
    }
  };

  const loaded = (r: Opened, where: string) => {
    pool.transport.seek(0);
    frames.cancel(); // a scrub still waiting belongs to the old document
    store.load({ doc: r.doc, session: r.session });
    setName(r.name);
    setSavedRevision(store.getHistory().revision);
    setNote(r.problems.length ? { tone: 'error', text: `Opened "${r.name}" with problems. ${r.problems.join(' ')}` } : { tone: 'info', text: `Opened "${r.name}" from ${where}.` });
  };
  // Opens a saved project the way File → Open does (dev builds only).
  const openForTests = useStableCallback(async (raw: unknown) => {
    loaded(await (await projectIo()).openRawInWorker(raw), 'a test');
  });
  useEffect(() => exposeForTests('openProject', openForTests), [openForTests]);
  const openNow = async () => {
    try {
      if (!canUseFolders()) {
        const file = await pickProjectFile();
        loaded(await (await projectIo()).openFileInWorker(file), file.name);
        return;
      }
      const dir = await pickFolder();
      const r = await (await projectIo()).openFolderInWorker(dir);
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
  /** A fresh, unsaved project holding `state`. */
  const startProject = useStableCallback((state: DocumentState) => {
    pool.transport.seek(0);
    folder.current = null;
    setFolderName(null);
    frames.cancel();
    frames.flush();
    store.load(fromLegacy(state, UNTITLED));
    setName(UNTITLED);
    setSavedRevision(store.getHistory().revision);
    setNote(null);
  });
  const newProjectNow = () => startProject(emptyDocument());
  useEffect(() => exposeForTests('loadStarter', () => startProject(starterDocument())), [startProject]);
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
    for (const l of doc.layers) out[l.id] = sketchStatus(hostStatuses[l.id] ?? null, { playing, fps, frame: 0 });
    return out;
  }, [doc.layers, hostStatuses, playing, fps]);

  const selected = doc.layers.find(l => l.id === doc.selectedId) ?? null;
  // ---- node layers: the graph, the node selected in the editor, each node's last result --------
  const nodeLayer = selected?.node ? selected : null;
  const nodeValue = doc.graphValue;
  const graph = useMemo(() => (nodeValue === undefined ? null : graphOf({ values: { graph: nodeValue } })), [nodeValue]);
  const [nodePick, setNodePick] = useState<{ layer: string; node: string | null } | null>(null);
  const selectedNode = nodeLayer && nodePick?.layer === nodeLayer.id && graph?.nodes.some(n => n.id === nodePick.node) ? nodePick.node : null;
  // A selected Code node takes the Code tab: its code is what there is to edit.
  const codeNode = (selectedNode && graph?.nodes.find(n => n.id === selectedNode && isCodeNode(n))) || null;
  const layerLog = useLayerLog(pool, selected?.id ?? null);
  const clearLog = useCallback(() => selected && pool.clearLog(selected.id), [pool, selected]);
  const consoleLog = useMemo(() => (selected ? <ConsoleLog lines={layerLog.lines} first={layerLog.first} dropped={layerLog.dropped} onClear={clearLog} /> : null), [selected, layerLog, clearLog]);
  const nodeView = useNodeView(pool, nodeLayer?.id ?? null);
  const nodeInfo = nodeView?.info;
  const onGraph = (g: GraphDef, merge?: string) => nodeLayer && dispatch({ type: 'graph', id: nodeLayer.id, graph: g, merge });
  const onSelectNode = (id: string | null) => nodeLayer && setNodePick({ layer: nodeLayer.id, node: id });
  const addNodeLayer = () => {
    dispatch({ type: 'add', preset: NODE_PRESET });
    setBottomTab('nodes');
  };
  const anyReady = doc.layers.some(l => hostStatuses[l.id]?.kind === 'ready');
  // Once every visible layer has its first picture, the heavy panels' code loads in the background,
  // on idle, so it never competes with startup.
  const pictured = doc.layers.every(l => !l.visible || !l.runnable || (hostStatuses[l.id] && hostStatuses[l.id]!.kind !== 'booting'));
  const prefetching = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (pictured && !prefetching.current) prefetching.current = prefetchAllWhenIdle();
  }, [pictured]);
  // Forget it once cancelled: StrictMode's second mount starts it again (an empty start is pictured at once).
  useEffect(
    () => () => {
      prefetching.current?.();
      prefetching.current = null;
    },
    [],
  );
  const overall: SketchStatus = transport.playing ? { kind: 'running', fps: transport.fps } : anyReady ? { kind: 'paused' } : selected ? (statuses[selected.id] ?? { kind: 'empty' }) : { kind: 'empty' };

  // The bottom layer's size, for an automatic artboard: known once it has drawn (its status says so).
  const bottomHost = doc.layers[0] ? hostsNow().get(doc.layers[0].id) : undefined;
  const artboard = doc.artboard === 'auto' ? (bottomHost && bottomHost.size.width > 0 ? bottomHost.size : FALLBACK_ARTBOARD) : doc.artboard;

  // Transforms follow the playhead only when one is keyframed, so a still document never re-renders per frame.
  const transformTracks = doc.transformTracks;
  const transformFrame = transformTracks.length ? transport.frame : 0;
  const viewLayers = useMemo<ViewLayer[]>(() => {
    const stack = new Map(stackOf({ layers: doc.layers, groups: doc.groups }, () => true).map(s => [s.layer.id, s]));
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
        frames: null, // filled in by the canvas from the live hosts (ViewportHost)
        transform: transformTracks.length ? layerTransformAt(l, transformFrame) : l.transform,
        maskedBy: s?.mask ? { id: s.mask.layer.id, inverted: s.mask.inverted } : null,
        isMask: maskOf.has(l.id),
      };
    });
  }, [doc.layers, doc.groups, statuses, transformTracks, transformFrame]);

  const toggle = useCallback(() => (transport.playing ? pool.transport.pause() : pool.transport.play()), [pool, transport.playing]);
  const openAdd = (code?: string) => {
    setDialog(d => ({ key: d.key + 1, code }));
    setAdding(true);
  };
  const askDelete = (id: string) => {
    const l = current().layers.find(x => x.id === id);
    if (l && !l.locked) setDeleting(id);
  };

  // ---- keyboard: undo/redo, save/open (the canvas owns Space and the zoom keys) -------------------
  // Shapes count as well as sketches: a document of shapes alone exports (2.18).
  const hasObjects = () => store.doc.getState().doc.root.length > 0;
  /** The selection without anything locked, or inside a locked group. */
  const deletable = () => {
    const { doc: d, session } = store.doc.getState();
    return session.selection.filter(id => Object.hasOwn(d.objects, id) && !lockedIn(d, id));
  };
  const actions = useRef({ toggle, save, open, exportOpen: () => {}, focus: () => {} });
  useEffect(() => {
    actions.current = { toggle, save, open, exportOpen: () => hasObjects() && setExporting(true), focus: layout.toggleFocus };
  });
  // Stable, so the memoized canvas does not re-render when play state changes.
  const togglePlay = useCallback(() => actions.current.toggle(), []);
  const [searching, setSearching] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Shortcuts and command search (1.18): every command here, the canvas's in the canvas. Save, Open,
  // Export and focus mode work while typing in a field, as they always did; Undo and Redo leave a
  // field its own.
  useToolCommands();
  useCommands([
    { id: 'file.save', label: 'Save', group: 'File', keys: ['$mod+KeyS'], inFields: true, run: () => void actions.current.save(false) },
    { id: 'file.save-as', label: 'Save as…', group: 'File', keywords: ['copy', 'folder'], keys: ['$mod+Shift+KeyS'], inFields: true, run: () => void actions.current.save(true) },
    { id: 'file.open', label: 'Open…', group: 'File', keywords: ['project', 'file'], keys: ['$mod+KeyO'], inFields: true, run: () => void actions.current.open() },
    { id: 'file.export', label: 'Export…', group: 'File', keywords: ['png', 'gif', 'video', 'svg', 'web page'], keys: ['$mod+Shift+KeyE'], inFields: true, when: hasObjects, run: () => actions.current.exportOpen() },
    { id: 'edit.undo', label: 'Undo', group: 'Edit', keys: ['$mod+KeyZ'], repeat: true, when: () => history.canUndo, run: undo },
    { id: 'edit.redo', label: 'Redo', group: 'Edit', keys: ['$mod+Shift+KeyZ', '$mod+KeyY'], repeat: true, when: () => history.canRedo, run: redo },
    {
      // Delete or Backspace on the canvas removes the selection (the Layers panel handles its own rows).
      // A sketch layer on its own asks first, as the panel and the Inspector do; shapes go at once, in one undo step.
      id: 'edit.delete',
      label: 'Delete',
      group: 'Edit',
      keywords: ['remove', 'erase'],
      keys: ['Delete', 'Backspace'],
      when: () => deletable().length > 0,
      run: () => {
        const ids = deletable();
        if (ids.length === 1 && current().layers.some(l => l.id === ids[0])) return askDelete(ids[0]!);
        store.doc.apply(s => ids.forEach(id => removeObject(id)(s)), { label: ids.length === 1 ? 'Delete' : `Delete ${ids.length} objects` });
      },
    },
    { id: 'edit.history', label: 'Show undo history', group: 'Edit', keywords: ['history', 'steps', 'revert'], when: () => store.doc.getHistory().entries.length > 0, run: () => setHistoryOpen(true) },
    { id: 'edit.adjust-last', label: 'Adjust last action', group: 'Edit', keywords: ['change', 'redo with', 'parameters'], keys: ['F9'], when: () => !!adjuster.get(), run: () => void adjustOpen.current?.() },
    { id: 'layer.add', label: 'Add from preset…', group: 'Layer', keywords: ['new', 'sketch', 'preset', 'layer'], run: () => openAdd() },
    { id: 'layer.restart', label: 'Restart layer', group: 'Layer', keywords: ['reset', 'run again', 'frame 0'], when: () => !!selected, run: () => selected && onRestartLayer(selected.id) },
    {
      id: 'layer.new-seed',
      label: 'New seed',
      group: 'Layer',
      keywords: ['random', 'reseed', 'variation'],
      when: () => !!selected && editable(current(), selected),
      run: () => selected && dispatch({ type: 'seeds', seeds: { [selected.id]: randomSeed() } }),
    },
    { id: 'playback.toggle', label: 'Play / pause', group: 'Playback', shownKeys: ['Space'], run: togglePlay },
    { id: 'help.shortcuts', label: 'Keyboard shortcuts', group: 'Help', keywords: ['keys', 'hotkeys', 'cheat sheet'], keys: ['Shift+Slash'], run: () => setShortcutsOpen(true) },
    { id: 'search.open', label: 'Search commands', group: 'Help', keywords: ['command palette', 'find', 'shortcuts'], keys: ['$mod+KeyK', 'F3'], inFields: true, run: () => void loadCommandSearch().then(() => setSearching(true)) },
    { id: 'view.focus', label: 'Focus mode', group: 'View', keywords: ['hide panels', 'fullscreen'], keys: ['$mod+Backslash'], inFields: true, run: () => actions.current.focus() },
  ]);
  useEffect(() => {
    const k = bindKeys(commands);
    exposeForTests('commands', { registry: commands, runs: k.runs, dry: k.dry });
    return k.dispose;
  }, []);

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
  const onSelectLayer = useStableCallback((id: string, toggle?: boolean) => {
    if (!toggle) return dispatch({ type: 'select', id });
    const sel = store.doc.getState().session.selection;
    dispatch({ type: 'selectMany', ids: sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id] });
  });
  const onSetSelection = useStableCallback((ids: readonly string[]) => dispatch({ type: 'selectMany', ids: [...ids] }));
  const currentFrame = useStableCallback(() => pool.transport.getState().frame);
  const flushFrames = useStableCallback(() => frames.flush());
  const onCanvas = useSelectTool(store.doc, onSetSelection, currentFrame, flushFrames, adjuster.offer);
  // Align, distribute and tidy (2.16): commands and the Inspector's row.
  const artboardNow = useStableCallback(() => artboard);
  const arrange = useArrange({ store: store.doc, frame: currentFrame, artboard: artboardNow, adjust: adjuster.offer });
  // Shapes and groups count: a document of shapes alone is not empty (the viewport's layers are sketches only).
  const docEmpty = useSyncExternalStore(store.doc.subscribe, () => store.doc.getState().doc.root.length === 0);
  const onRenameLayer = useStableCallback((id: string, nm: string) => dispatch({ type: 'rename', id, name: nm }));
  const onMoveLayer = useStableCallback((id: string, to: number, group?: string | null) => dispatch({ type: 'move', id, to, group }));
  const onGroupLayer = useStableCallback((id: string) => dispatch({ type: 'group', ids: [id] }));
  const onUngroup = useStableCallback((group: string) => dispatch({ type: 'ungroup', group }));
  const onGroupSet = useStableCallback((group: string, patch: Partial<GroupFields>) => dispatch({ type: 'setGroup', group, patch }));
  const onToggleLayer = useStableCallback((id: string, field: 'visible' | 'locked') => {
    const l = current().layers.find(x => x.id === id);
    if (l) dispatch({ type: 'set', id, patch: { [field]: !l[field] } });
  });
  const onRemoveLayer = useStableCallback(askDelete);
  const askDeleteStable = onRemoveLayer;
  const onAddLayer = useStableCallback(() => openAdd());
  const onRestartLayer = useStableCallback((id: string) => dispatch({ type: 'restart', id }));
  // Artboard handles: on a keyframed value the drag sets the key at the playhead, as the inspector does.
  const onDragTransform = useStableCallback((id: string, patch: Partial<LayerTransform>) => dispatch({ type: 'transform', id, patch, frame: pool.transport.getState().frame }));
  // A handle drag (1.17): one gesture, re-applied from its start each frame, one undo step on release.
  const onTransformGesture = useStableCallback((id: string) => {
    frames.flush();
    const frame = pool.transport.getState().frame;
    const g = store.gesture('transform');
    return { update: (patch: Partial<LayerTransform>) => g.update({ type: 'transform', id, patch, frame }), commit: g.commit, cancel: g.cancel };
  });
  const onDraft = useStableCallback((draft: string) => selected && dispatch({ type: 'draft', id: selected.id, draft }));
  const onRunCode = useStableCallback(() => selected && !selected.locked && dispatch({ type: 'run', id: selected.id }));
  const onRevertCode = useStableCallback(() => {
    const l = selected && current().layers.find(x => x.id === selected.id);
    if (l) dispatch({ type: 'draft', id: l.id, draft: l.code });
  });

  // Below 60 fps the slowest layer sets the pace (frames are never skipped): say which one and why.
  const pace = (() => {
    if (!transport.playing || transport.fps === 0 || transport.fps >= SLOW_FPS) return null;
    let slowest: { name: string; ms: number; p5: boolean } | null = null;
    for (const l of doc.layers) {
      const ms = l.visible ? (hostsNow().get(l.id)?.drawMs ?? 0) : 0;
      if (ms > (slowest?.ms ?? 0)) slowest = { name: l.name, ms, p5: l.runtime === 'p5' && l.p5 !== 'q5' };
    }
    return paceNote(transport.fps, slowest);
  })();

  // For the HUD: read when it refreshes (4 Hz), never on render. Hosts keep their draw times live.
  // Dev builds only, loaded on use: production never ships it (DECISION 1.G).
  const addTestShape = useStableCallback(async () => {
    const { testShape } = await import('@/features/geometry/test-shape');
    store.doc.apply(d => {
      const n = Object.values(d.doc.objects).filter(o => o.kind === 'shape').length;
      const shape = testShape(d.doc, n);
      d.doc.objects[shape.id] = shape;
      d.doc.root.push(shape.id);
    }, { label: 'Add test shape' });
  });

  // Cost badges (1.22): once a second, the layers over the badge threshold and their rounded times.
  // The list re-renders only when a badge appears, goes or changes.
  const [costs, setCosts] = useState<Readonly<Record<string, number>>>({});
  useEffect(() => {
    const read = () => {
      const next: Record<string, number> = {};
      for (const [id, h] of pool.getSnapshot().hosts) if (h.codeMs > COST_BADGE_MS) next[id] = Math.round(h.codeMs);
      setCosts(was => (Object.keys(was).length === Object.keys(next).length && Object.entries(next).every(([k, v]) => was[k] === v) ? was : next));
    };
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, [pool]);

  const hudStats = useStableCallback(() => {
    const t = pool.transport.getState();
    let slowest: { name: string; ms: number } | null = null;
    if (t.playing) {
      for (const l of current().layers) {
        const ms = l.visible ? (hostsNow().get(l.id)?.drawMs ?? 0) : 0;
        if (ms > (slowest?.ms ?? 0)) slowest = { name: l.name, ms };
      }
    }
    return { fps: t.fps, playing: t.playing, slowest };
  });

  // Present's R: a new seed for every unlocked layer, as one undo step.
  const onReseedAll = useStableCallback(() => {
    const d = current();
    const seeds = Object.fromEntries(d.layers.filter(l => editable(d, l)).map(l => [l.id, randomSeed()]));
    if (Object.keys(seeds).length) dispatch({ type: 'seeds', seeds });
  });
  const presentRef = useRef<(() => void) | null>(null);
  const onSelectArtboard = useStableCallback(() => dispatch({ type: 'select', id: null }));
  // Snapshots remember each layer's seed and values; Restore puts them back as one undo step.
  const snapshotLayers = useStableCallback(() => current().layers.map(l => ({ id: l.id, seed: l.seed, values: l.values })));
  const onRestoreSettings = useStableCallback((layers: { id: string; seed: number; values: ParamValues }[]) => dispatch({ type: 'restoreSettings', layers }));

  const deletingLayer = doc.layers.find(l => l.id === deleting) ?? null;
  const { sizes } = layout;
  const vars = { '--left': `${sizes.left}px`, '--right': `${sizes.right}px`, '--bottom': `${sizes.bottom}px` } as CSSProperties;
  const frame = transport.frame;
  const trackCount = doc.trackCount;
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
        <Button variant="primary" size="sm" icon="export" onClick={() => setExporting(true)} onPointerEnter={() => prefetch('export')} onFocus={() => prefetch('export')} disabled={docEmpty} tooltip="Export a video, GIF or image" shortcut={['Ctrl', 'Shift', 'E']}>
          Export
        </Button>
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="undo" label="Undo" shortcut={['Ctrl', 'Z']} disabled={!history.canUndo} onClick={undo} />
        <UndoHistory history={historyRows} onJump={jumpTo} open={historyOpen} onOpenChange={setHistoryOpen} />
        <IconButton variant="ghost" icon="redo" label="Redo" shortcut={['Ctrl', 'Shift', 'Z']} disabled={!history.canRedo} onClick={redo} />
        <ToolbarSeparator />
        <Button variant="ghost" size="sm" icon="plus" onClick={() => openAdd()}>
          Add layer
        </Button>
        {import.meta.env.DEV && (
          <Button variant="ghost" size="sm" icon="plus" onClick={addTestShape} tooltip="Dev build only: a star Shape object for the evaluator (DECISION 1.G)">
            Add test shape
          </Button>
        )}
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="skip-back" label="Back to the start" onClick={() => pool.transport.seek(0)} disabled={doc.layers.length === 0} />
        <IconButton variant="ghost" icon={transport.playing ? 'pause' : 'play'} look="fill" label={transport.playing ? 'Pause' : 'Play'} shortcut={['Space']} onClick={toggle} disabled={!anyReady && !transport.playing} />
        <Timecode source={pool.transport} fps={FPS} frame={frame} />
        <ToolbarSpacer />
        <IconButton variant="ghost" icon="panel-left" label="Layers panel" pressed={sizes.left > 0} onClick={() => layout.toggle('left')} />
        <IconButton variant="ghost" icon="panel-bottom" label="Code and timeline" pressed={sizes.bottom > 0} onClick={() => layout.toggle('bottom')} />
        <IconButton variant="ghost" icon="panel-right" label="Inspector" pressed={sizes.right > 0} onClick={() => layout.toggle('right')} />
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
            selection={doc.selection}
            onGroup={onGroupLayer}
            onUngroup={onUngroup}
            onGroupSet={onGroupSet}
            statuses={statuses}
            costs={costs}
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
          <ViewportHost tools={<ToolStrip />} corner={adjustCorner} pool={pool} camera={camera} viewKey={name} onTogglePlay={togglePlay} hudStats={hudStats} playing={transport.playing} onReseed={onReseedAll} presentRef={presentRef} snapshotLayers={snapshotLayers} onRestoreSettings={onRestoreSettings} artboardName={name} onSelectArtboard={onSelectArtboard} layers={viewLayers} artboard={artboard} selectedId={doc.selectedId} selectionCount={doc.selection.length} onCanvas={onCanvas} empty={docEmpty} onRestart={onRestartLayer} onNewLayer={onAddLayer} onTransform={onDragTransform} onTransformGesture={onTransformGesture} selectedLocked={!!selected && !editable(doc, selected)} />
        </Counted>
        <Splitter label="Resize inspector" orientation="vertical" grows="backward" value={sizes.right} min={LIMITS.right.min} max={layout.max.right} onChange={v => layout.set('right', v)} onReset={() => layout.reset('right')} />
        {sizes.right > 0 ? (
          <Counted id="inspector">
          <InspectorHost
            store={store}
            frames={frames}
            frame={frame}
            artboardSize={artboard}
            dispatch={dispatch}
            onGroupSet={onGroupSet}
            onUngroup={onUngroup}
            onDelete={askDeleteStable}
            arrange={<AlignRow store={store.doc} run={arrange.run} />}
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
        <CodePanelHost
          store={store}
          heading={bottomTabs}
          layerId={selected?.id ?? null}
          status={selected ? (statuses[selected.id] ?? null) : null}
          onDraft={onDraft}
          onRun={onRunCode}
          onRevert={onRevertCode}
          console={consoleLog}
        />
        </Suspense>
      ) : bottomTab === 'nodes' ? (
        <Suspense fallback={<PanelLoading label="Nodes" heading={bottomTabs} />}>
        <NodeEditorHost
          store={store}
          frame={frame}
          heading={bottomTabs}
          layerId={nodeLayer?.id ?? null}
          graph={graph ?? EMPTY_GRAPH_DEF}
          info={nodeInfo}
          live={nodeView}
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
          <TimelineHost
            store={store}
            frame={frame}
            fps={FPS}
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

      {searching && (
        <Suspense fallback={null}>
          <CommandSearch open onClose={() => setSearching(false)} />
        </Suspense>
      )}
      {shortcutsOpen && <ShortcutSheet open onClose={() => setShortcutsOpen(false)} />}
      {/* Mounted from its first open on, so closing keeps its settings. */}
      {exportMounted && (
        <Suspense fallback={null}>
          <ExportHost store={store} open={exporting} onClose={() => setExporting(false)} artboard={artboard} frame={frame} projectName={name} onBusy={busy => {
            if (busy) pool.transport.pause();
            pool.lendWebgl(busy);
          }} />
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

// ---- slices and the panels' hosts (1.5) ---------------------------------------------------------

const EMPTY_GRAPH_DEF: GraphDef = { nodes: [], edges: [] };

/** What the editor itself shows: compared item by item, so a parameter scrub changes none of it. */
function editorSlice(s: DocView, shells: (layers: readonly LayerView[]) => LayerShell[]) {
  const layers = shells(s.layers);
  const selected = layers.find(l => l.id === s.selectedId);
  return {
    layers,
    groups: s.groups,
    selectedId: s.selectedId,
    // The session's own array: a new one only when the selection changes.
    selection: s.selection,
    artboard: s.artboard,
    trackCount: s.tracks.length,
    transformTracks: transformTracksOf(s),
    // A node layer's graph, as its saved JSON text: equal text, same slice.
    graphValue: selected?.node ? s.layers.find(l => l.id === selected.id)!.values.graph : undefined,
  };
}

type InspectorHostProps = Pick<InspectorProps, 'nodes' | 'arrange'> & {
  store: AppStore;
  frames: FrameDispatch;
  frame: number;
  artboardSize: { width: number; height: number };
  dispatch: (a: DocAction) => void;
  onGroupSet: (group: string, patch: Partial<GroupFields>) => void;
  onUngroup: (group: string) => void;
  onDelete: (id: string) => void;
};

/** The inspector on the selected layer's slice. Parameter scrubs apply once a frame. */
function InspectorHost({ store, frames, frame, artboardSize, dispatch, onGroupSet, onUngroup, onDelete, nodes, arrange }: InspectorHostProps) {
  const s = useDoc(store, selectedSlice, shallowEqual);
  const id = s.layer?.id;
  const group = s.group?.id;
  const onParam = useStableCallback((key: string, value: ParamValue) => {
    if (!id) return;
    frames.schedule(`param:${id}:${key}`, () => {
      const t0 = performance.now();
      store.dispatch({ type: 'param', id, key, value, frame });
      // React renders the change in a microtask queued by the dispatch, before this one.
      if (TEST_HOOKS) queueMicrotask(() => scrubWork.push(performance.now() - t0));
    });
  });
  const onToggleKey = useStableCallback((key: string) => id && dispatch({ type: 'toggleKey', id, key, frame }));
  const onSet = useStableCallback((patch: Parameters<InspectorProps['onSet']>[0]) => id && dispatch({ type: 'set', id, patch }));
  const onTransform = useStableCallback((patch: Partial<LayerTransform>) => id && dispatch({ type: 'transform', id, patch }));
  const onResetTransform = useStableCallback(() => id && dispatch({ type: 'resetTransform', id }));
  const onResetParams = useStableCallback(() => id && dispatch({ type: 'resetParams', id }));
  const onGroup = useStableCallback((patch: Partial<GroupFields>) => group && onGroupSet(group, patch));
  const onUngroupThis = useStableCallback(() => group && onUngroup(group));
  const onDeleteThis = useStableCallback(() => id && onDelete(id));
  const onNewSeed = useStableCallback((given?: number) => {
    if (!id) return;
    const seed = given ?? randomSeed();
    // Its own undo step: two quick rolls are two steps, unlike typing a seed.
    dispatch({ type: 'seeds', seeds: { [id]: seed } });
    return seed;
  });
  const onArtboard = useStableCallback((size: DocView['artboard']) => dispatch({ type: 'artboard', size }));
  // A shape has no v1 layer: its Shape rows (2.14) and Style (2.15) stand where the artboard settings would.
  const shape = useSyncExternalStore(store.doc.subscribe, () => selectedShape(store.doc)?.id ?? null);
  return (
    <Inspector
      layer={s.layer}
      resolve={VIEW_RESOLVE}
      empty={<ArtboardSettings artboard={s.artboard} size={artboardSize} onChange={onArtboard} />}
      object={shape ? <ShapeInspector store={store.doc} frame={frame} /> : undefined}
      arrange={arrange}
      tracks={s.tracks}
      frame={frame}
      fps={FPS}
      onToggleKey={onToggleKey}
      onParam={onParam}
      onSet={onSet}
      onTransform={onTransform}
      onResetTransform={onResetTransform}
      canMask={s.canMask}
      groupLocked={s.groupLocked}
      group={s.group}
      onGroupSet={onGroup}
      onUngroup={onUngroupThis}
      onResetParams={onResetParams}
      onNewSeed={onNewSeed}
      onDelete={onDeleteThis}
      nodes={nodes}
      artboardSize={artboardSize}
    />
  );
}

/** The fields the code panel shows: a scrub changes none of them. */
const CODE_FIELDS = ['id', 'name', 'runtime', 'locked', 'code', 'draft', 'problem', 'runnable'] as const satisfies readonly (keyof LayerView)[];
const sameCode = (a: LayerView | null, b: LayerView | null) => a === b || (!!a && !!b && CODE_FIELDS.every(k => a[k] === b[k]));

function CodePanelHost({ store, layerId, ...rest }: Omit<ComponentProps<typeof CodePanel>, 'layer'> & { store: AppStore; layerId: string | null }) {
  const layer = useDoc(store, s => (layerId ? (s.layers.find(l => l.id === layerId) ?? null) : null), sameCode);
  return <CodePanel layer={layer} {...rest} />;
}

const NO_TRACKS: readonly Track[] = [];

/** The node editor, with what its exposed inputs are set to at the playhead (keyframes included). */
function NodeEditorHost({ store, frame, ...rest }: Omit<ComponentProps<typeof NodeEditor>, 'layerValues'> & { store: AppStore; frame: number }) {
  const { layerId, graph } = rest;
  // As JSON text, so the editor redraws when one of them changes, not on every frame of playback.
  const exposedJson = useDoc(store, s => {
    const l = layerId && graph.exposed?.length ? s.layers.find(x => x.id === layerId) : undefined;
    if (!l) return null;
    const tracks = s.tracks.some(t => t.layerId === l.id) ? s.tracks.filter(t => t.layerId === l.id) : NO_TRACKS;
    const at = layerParamsAt(l, frame, tracks);
    return JSON.stringify(Object.fromEntries(graph.exposed!.map(x => [x.key, at[x.key]])));
  });
  const layerValues = useMemo(() => (exposedJson ? (JSON.parse(exposedJson) as Record<string, unknown>) : undefined), [exposedJson]);
  return <NodeEditor {...rest} layerValues={layerValues} />;
}

/** The timeline on its own slice: layer names and params, tracks, duration and loop. */
function TimelineHost({ store, ...rest }: Omit<ComponentProps<typeof Timeline>, 'layers' | 'tracks' | 'duration' | 'loop'> & { store: AppStore }) {
  const [shells] = useState(createShells);
  const s = useDoc(store, d => ({ layers: shells(d.layers), tracks: d.tracks, duration: d.duration, loop: d.loop }), shallowEqual);
  return <Timeline layers={s.layers} tracks={s.tracks} duration={s.duration} loop={s.loop} {...rest} />;
}

/** The export dialog follows the document only while it is open. */
function ExportHost({ store, open, ...rest }: Omit<ComponentProps<typeof ExportDialog>, 'doc'> & { store: AppStore }) {
  const doc = useDoc(
    store,
    s => s,
    (a, b) => !open || a === b,
  );
  return <ExportDialog open={open} doc={doc} {...rest} />;
}

/** Live objects, read by the canvas itself each pointer frame (1.15). */
const LIVE = { get: () => settledRuns.get().live, subscribe: settledRuns.subscribe };

/** The canvas, with the refining mark it follows itself (a paused scrub sets it without the editor). */
function ViewportHost({ pool, layers, ...rest }: Omit<ComponentProps<typeof SketchViewport>, 'refining'> & { pool: HostPool }) {
  const refining = useRefining(pool);
  const hosts = useHosts(pool);
  const withFrames = useMemo(() => layers.map(l => ({ ...l, frames: hosts.get(l.id) ?? null })), [layers, hosts]);
  const runs = useSyncExternalStore(settledRuns.subscribe, () => settledRuns.get().views);
  // The replay code loads with the first crisp replay.
  const onCrisp = useCallback(async (id: string, frame: number, density: number, signal: AbortSignal) => (await import('@/features/sketch-host/crisp-replay')).replayCrisp(pool, id, frame, density, signal), [pool]);
  // Draft quality (View menu) runs the preview at half density; exports never change.
  const q = useSyncExternalStore(quality.subscribe, quality.get);
  useEffect(() => pool.setDensity(previewDensity(q)), [pool, q]);
  return <SketchViewport {...rest} layers={withFrames} runs={runs} live={LIVE} refining={refining} onCrisp={onCrisp} />;
}

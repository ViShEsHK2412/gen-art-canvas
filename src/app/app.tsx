import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Badge } from '@/design-system/components/feedback';
import { Select } from '@/design-system/components/select';
import { Splitter } from '@/design-system/components/splitter';
import { Toolbar, ToolbarSeparator, ToolbarSpacer } from '@/design-system/components/toolbar';
import { CodePanel } from '@/components/code-panel';
import { Inspector } from '@/components/inspector';
import { AddLayerDialog, DeleteLayerDialog } from '@/components/layer-dialogs';
import { LayerList } from '@/components/layer-list';
import { SketchStatusLabel } from '@/components/sketch-status';
import { Timecode } from '@/components/timecode';
import { createDocumentStore, layerFromPreset, randomSeed, useDocument } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import { sketchStatus, type SketchStatus } from '@/lib/sketch-types';
import { FPS, P5_VERSION, useHostPool } from '@/features/sketch-host/host-pool';
import { SketchViewport, type ViewLayer } from '@/features/viewport/sketch-viewport';
import { LIMITS, useLayout } from './use-layout';

const FALLBACK_ARTBOARD = { width: 1080, height: 1080 };
const ARTBOARD_PRESETS = [
  { value: 'auto', label: 'Artboard: match bottom layer' },
  { value: '1080x1080', label: 'Artboard: 1080 × 1080' },
  { value: '1920x1080', label: 'Artboard: 1920 × 1080' },
  { value: '1080x1920', label: 'Artboard: 1080 × 1920' },
  { value: '3840x2160', label: 'Artboard: 3840 × 2160' },
  { value: '800x800', label: 'Artboard: 800 × 800' },
] as const;

function initialDocument() {
  const first = layerFromPreset(PRESETS[0]!, [], 4127);
  return createDocumentStore({ layers: [first], selectedId: first.id, artboard: 'auto' });
}

/** Phase 1 shell: layers, viewport, inspector and code in resizable panels, editing one document. */
export function App() {
  const [store] = useState(initialDocument);
  const doc = useDocument(store);
  const { dispatch } = store;
  const { pool, snapshot } = useHostPool(doc.layers);
  const transport = useSyncExternalStore(pool.transport.subscribe, pool.transport.getState);
  const layout = useLayout();
  const [adding, setAdding] = useState(false);
  // Each opening gets a fresh dialog; a paste onto the app opens it filled in.
  const [dialog, setDialog] = useState<{ key: number; code?: string }>({ key: 0 });
  const openAdd = (code?: string) => {
    setDialog(d => ({ key: d.key + 1, code }));
    setAdding(true);
  };
  const [deleting, setDeleting] = useState<string | null>(null);

  const statuses = useMemo(() => {
    const out: Record<string, SketchStatus> = {};
    for (const l of doc.layers) out[l.id] = sketchStatus(snapshot.statuses[l.id] ?? null, transport);
    return out;
  }, [doc.layers, snapshot, transport]);

  const selected = doc.layers.find(l => l.id === doc.selectedId) ?? null;
  const anyReady = doc.layers.some(l => snapshot.statuses[l.id]?.kind === 'ready');
  const overall: SketchStatus = transport.playing ? { kind: 'running', fps: transport.fps } : anyReady ? { kind: 'paused' } : selected ? (statuses[selected.id] ?? { kind: 'empty' }) : { kind: 'empty' };

  // 'auto' follows the bottom layer's own canvas, so a 400 × 400 sketch is not stretched onto 1080.
  const bottomHost = doc.layers[0] ? snapshot.hosts.get(doc.layers[0].id) : undefined;
  const artboard = doc.artboard === 'auto' ? (bottomHost && bottomHost.size.width > 0 ? bottomHost.size : FALLBACK_ARTBOARD) : doc.artboard;
  const sizeKey = doc.artboard === 'auto' ? 'auto' : `${doc.artboard.width}x${doc.artboard.height}`;
  const artboardChoice = ARTBOARD_PRESETS.find(p => p.value === sizeKey)?.value ?? 'auto';

  const viewLayers = useMemo<ViewLayer[]>(
    () => doc.layers.map(l => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, status: statuses[l.id] ?? { kind: 'empty' }, frames: snapshot.hosts.get(l.id) ?? null })),
    [doc.layers, statuses, snapshot],
  );

  const toggle = useCallback(() => (transport.playing ? pool.transport.pause() : pool.transport.play()), [pool, transport.playing]);
  const rewind = useCallback(() => pool.restartAll(store.getState().layers), [pool, store]);
  const askDelete = (id: string) => {
    const l = store.getState().layers.find(x => x.id === id);
    if (l && !l.locked) setDeleting(id);
  };

  // Space plays and pauses, unless focus is in a control that uses Space itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.defaultPrevented) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('input, textarea, select, button, dialog, [role="slider"], [role="option"], [role="separator"], [contenteditable="true"], .cm-editor')) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  // Ctrl+V outside a text field: treat the clipboard text as a sketch to add.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (adding || t?.closest('input, textarea, [contenteditable="true"], .cm-editor, dialog')) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      e.preventDefault();
      openAdd(text);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [adding]);

  const deletingLayer = doc.layers.find(l => l.id === deleting) ?? null;
  const { sizes } = layout;
  const vars = { '--left': `${sizes.left}px`, '--right': `${sizes.right}px`, '--bottom': `${sizes.bottom}px` } as CSSProperties;

  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] overflow-hidden grid-rows-[auto_minmax(0,1fr)_auto_var(--bottom)_auto] bg-surface-base text-fg-primary" style={vars}>
      <Toolbar label="Project">
        <Button variant="ghost" size="sm" icon="plus" onClick={() => openAdd()}>
          Add layer
        </Button>
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="skip-back" label="Back to the start (restarts every layer)" onClick={rewind} disabled={doc.layers.length === 0} />
        <IconButton variant="ghost" icon={transport.playing ? 'pause' : 'play'} look="fill" label={transport.playing ? 'Pause (Space)' : 'Play (Space)'} onClick={toggle} disabled={!anyReady && !transport.playing} />
        <Timecode source={pool.transport} fps={FPS} frame={transport.frame} />
        <ToolbarSeparator />
        <Select
          label="Artboard size"
          hideLabel
          className="w-60"
          options={ARTBOARD_PRESETS}
          value={artboardChoice}
          onChange={v => {
            if (v === 'auto') return dispatch({ type: 'artboard', size: 'auto' });
            const [w, h] = v.split('x').map(Number);
            dispatch({ type: 'artboard', size: { width: w!, height: h! } });
          }}
        />
        <ToolbarSpacer />
        <IconButton variant="ghost" icon="panel-left" label={sizes.left ? 'Hide layers panel' : 'Show layers panel'} pressed={sizes.left > 0} onClick={() => layout.toggle('left')} />
        <IconButton variant="ghost" icon="panel-bottom" label={sizes.bottom ? 'Hide code panel' : 'Show code panel'} pressed={sizes.bottom > 0} onClick={() => layout.toggle('bottom')} />
        <IconButton variant="ghost" icon="panel-right" label={sizes.right ? 'Hide inspector' : 'Show inspector'} pressed={sizes.right > 0} onClick={() => layout.toggle('right')} />
        <ToolbarSeparator />
        <Badge>p5 {P5_VERSION}</Badge>
      </Toolbar>

      <div className="grid min-h-0 grid-cols-[var(--left)_auto_minmax(0,1fr)_auto_var(--right)]">
        {sizes.left > 0 ? (
          <LayerList
            layers={doc.layers}
            selectedId={doc.selectedId}
            statuses={statuses}
            onSelect={id => dispatch({ type: 'select', id })}
            onRename={(id, name) => dispatch({ type: 'rename', id, name })}
            onMove={(id, to) => dispatch({ type: 'move', id, to })}
            onToggle={(id, field) => {
              const l = doc.layers.find(x => x.id === id);
              if (l) dispatch({ type: 'set', id, patch: { [field]: !l[field] } });
            }}
            onRemove={askDelete}
            onAdd={() => openAdd()}
          />
        ) : (
          <div />
        )}
        <Splitter label="Resize layers panel" orientation="vertical" value={sizes.left} min={LIMITS.left.min} max={layout.max.left} onChange={v => layout.set('left', v)} onReset={() => layout.reset('left')} />
        <SketchViewport layers={viewLayers} artboard={artboard} selectedId={doc.selectedId} onRestart={id => dispatch({ type: 'restart', id })} onNewLayer={() => openAdd()} />
        <Splitter label="Resize inspector" orientation="vertical" grows="backward" value={sizes.right} min={LIMITS.right.min} max={layout.max.right} onChange={v => layout.set('right', v)} onReset={() => layout.reset('right')} />
        {sizes.right > 0 ? (
          <Inspector
            layer={selected}
            onParam={(key, value) => selected && dispatch({ type: 'param', id: selected.id, key, value })}
            onSet={patch => selected && dispatch({ type: 'set', id: selected.id, patch })}
            onResetParams={() => selected && dispatch({ type: 'resetParams', id: selected.id })}
            onNewSeed={() => selected && dispatch({ type: 'set', id: selected.id, patch: { seed: randomSeed() } })}
            onDelete={() => selected && askDelete(selected.id)}
          />
        ) : (
          <div />
        )}
      </div>

      <Splitter label="Resize code panel" orientation="horizontal" grows="backward" value={sizes.bottom} min={LIMITS.bottom.min} max={layout.max.bottom} onChange={v => layout.set('bottom', v)} onReset={() => layout.reset('bottom')} />
      {sizes.bottom > 0 ? (
        <CodePanel
          layer={selected}
          status={selected ? (statuses[selected.id] ?? null) : null}
          onDraft={draft => selected && dispatch({ type: 'draft', id: selected.id, draft })}
          onRun={() => selected && !selected.locked && dispatch({ type: 'run', id: selected.id })}
          onRevert={() => selected && dispatch({ type: 'draft', id: selected.id, draft: selected.code })}
        />
      ) : (
        <div />
      )}

      <footer className="flex h-6 items-center gap-4 border-t border-line-subtle px-3 text-caption text-fg-tertiary">
        <SketchStatusLabel status={overall} className="min-w-0" />
        <span className="ms-auto shrink-0 tabular-nums">
          Artboard {artboard.width} × {artboard.height}
        </span>
        <span className="shrink-0 tabular-nums">
          {doc.layers.length} {doc.layers.length === 1 ? 'layer' : 'layers'}
        </span>
      </footer>

      <AddLayerDialog key={dialog.key} open={adding} pastedCode={dialog.code} onClose={() => setAdding(false)} onAdd={preset => dispatch({ type: 'add', preset })} />
      <DeleteLayerDialog
        name={deletingLayer?.name ?? null}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) dispatch({ type: 'remove', id: deleting });
          setDeleting(null);
        }}
      />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '@/design-system/components/button';
import { EmptyState } from '@/design-system/components/feedback';
import { Switch } from '@/design-system/components/fields';
import { NumberField } from '@/design-system/components/number-field';
import { Select } from '@/design-system/components/select';
import { TimelineKey } from '@/design-system/components/timeline-key';
import { EASES, type Ease, type Track } from '@/lib/animation';
import type { LayerView as Layer } from '@/lib/doc-view';

/** What the timeline shows of a layer: its name and declared params. */
export type TimelineLayer = Pick<Layer, 'id' | 'name' | 'params'>;
import type { ParamValue } from '@/lib/params';
import { isTransformKey, transformSpec } from '@/lib/transform';
import type { TickSource } from '@/lib/sketch-types';

export interface TimelineProps {
  layers: readonly TimelineLayer[];
  tracks: readonly Track[];
  frame: number;
  duration: number;
  fps: number;
  loop: boolean;
  /** Live playhead while playing, written straight to the DOM (no re-render per frame). */
  ticks: TickSource | null;
  onSeek: (frame: number) => void;
  onMoveKey: (layerId: string, param: string, keyId: string, frame: number) => void;
  onRemoveKey: (layerId: string, param: string, keyId: string) => void;
  onKeyEase: (layerId: string, param: string, keyId: string, ease: Ease) => void;
  onDuration: (frames: number) => void;
  onLoop: (loop: boolean) => void;
  onSelectLayer: (id: string) => void;
}

interface Selected {
  layerId: string;
  param: string;
  keyId: string;
}

const HEAD_MAX = 200;
/** Keys on the first and last frame sit this far in, so they are never cut by the edges. */
const INSET = 8;

function formatValue(v: ParamValue): string {
  if (typeof v === 'number') return new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(v);
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (typeof v === 'object') return v.name;
  return String(v);
}

/** Seconds with at most one decimal: 0 s, 2.5 s, 10 s. */
const seconds = (frame: number, fps: number) => `${Math.round((frame / fps) * 10) / 10} s`;
/** Ruler labels: "0.3 s", never the float noise of 0.1 + 0.2. */
const tickFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
/** Shift with an arrow key moves ten frames: on the ruler and on a key alike (DESIGN.md §6.23). */
const BIG = 10;

/** Ruler step in seconds so labels sit at least ~72px apart. */
function tickStep(durationSec: number, width: number): number {
  for (const s of [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]) if ((s / durationSec) * width >= 72) return s;
  return 600;
}

/**
 * The timeline: a ruler to scrub (drag, or arrows on the focused ruler), and one row per animated
 * parameter with its keys. Keys drag along the row; Delete removes the selected key.
 */
export function Timeline(props: TimelineProps) {
  const { layers, tracks, frame, duration, fps, loop, ticks, onSeek, onMoveKey, onRemoveKey, onKeyEase, onDuration, onLoop, onSelectLayer } = props;
  const area = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const [rootWidth, setRootWidth] = useState(0);
  // The name column takes at most 40% of a narrow panel, so the tracks keep room.
  const head = Math.min(HEAD_MAX, Math.round(rootWidth * 0.4) || HEAD_MAX);
  const inner = Math.max(0, width - INSET * 2);
  const [selected, setSelected] = useState<Selected | null>(null);
  const scrubbing = useRef(false);
  const dragKey = useRef<{ sel: Selected; startX: number; startFrame: number } | null>(null);

  useEffect(() => {
    const el = area.current;
    const r = root.current;
    if (!el || !r) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setRootWidth(r.clientWidth);
    });
    ro.observe(el);
    ro.observe(r);
    return () => ro.disconnect();
  }, []);

  // The playhead follows playback without React: one style write per frame.
  useEffect(() => {
    const place = (f: number) => playhead.current && playhead.current.style.setProperty('--at', String(Math.min(1, f / Math.max(1, duration - 1))));
    place(frame);
    return ticks?.onTick(info => place(info.frame));
  }, [ticks, frame, duration]);

  const rows = useMemo(() => {
    const out: { layer: TimelineLayer; tracks: Track[] }[] = [];
    for (const layer of [...layers].reverse()) {
      const ts = tracks.filter(t => t.layerId === layer.id && t.keys.length > 0 && (isTransformKey(t.param) || layer.params.some(p => p.key === t.param)));
      if (ts.length) out.push({ layer, tracks: ts });
    }
    return out;
  }, [layers, tracks]);

  const frameAt = (clientX: number) => {
    const r = area.current?.getBoundingClientRect();
    if (!r || r.width === 0) return 0;
    const w = r.width - INSET * 2;
    return Math.max(0, Math.min(duration - 1, Math.round(((clientX - r.left - INSET) / Math.max(1, w)) * (duration - 1))));
  };

  const onRulerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbing.current = true;
    onSeek(frameAt(e.clientX));
  };
  const onRulerKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? BIG : 1;
    const next = { ArrowRight: frame + step, ArrowLeft: frame - step, Home: 0, End: duration - 1, PageUp: frame + fps * 5, PageDown: frame - fps * 5 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onSeek(Math.max(0, Math.min(duration - 1, next)));
  };

  const selectedTrack = selected ? tracks.find(t => t.layerId === selected.layerId && t.param === selected.param) : undefined;
  const selectedKey = selectedTrack?.keys.find(k => k.id === selected?.keyId);
  const step = inner ? tickStep(duration / fps, inner) : 1;
  // Counted in whole steps, so 0.1 s steps give 0.3 and not 0.30000000000000004.
  const ticksList: number[] = [];
  for (let i = 0; i * step * fps < duration; i++) ticksList.push(i * step);

  return (
    <div ref={root} className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)]" role="region" aria-label="Timeline">
      <div className="flex min-w-0 items-center gap-4 border-b border-line-subtle px-3 py-1">
        <span className="shrink-0 text-caption text-fg-tertiary">Length</span>
        <NumberField className="w-24 shrink-0" label="Timeline length in seconds" letter="S" value={Math.round((duration / fps) * 100) / 100} step={0.5} min={0.5} max={600} unit="s" onChange={v => onDuration(Math.round(v * fps))} />
        <Switch label="Loop" checked={loop} onChange={onLoop} />
        {selectedKey && selected ? (
          <div className="ms-auto flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-caption text-fg-tertiary">Key at</span>
            <NumberField
              className="w-24 shrink-0"
              label="Key time in seconds"
              letter="T"
              unit="s"
              step={1 / fps}
              min={0}
              max={(duration - 1) / fps}
              value={Math.round((selectedKey.frame / fps) * 1000) / 1000}
              onChange={v => onMoveKey(selected.layerId, selected.param, selectedKey.id, Math.max(0, Math.min(duration - 1, Math.round(v * fps))))}
            />
            <span className="truncate text-caption text-fg-secondary">{formatValue(selectedKey.value)}</span>
            <Select className="w-28 shrink-0" label="Easing to the next key" hideLabel options={EASES} value={selectedKey.ease} onChange={(v: Ease) => onKeyEase(selected.layerId, selected.param, selectedKey.id, v)} />
            <Button
              variant="ghost"
              size="sm"
              icon="delete"
              onClick={() => {
                onRemoveKey(selected.layerId, selected.param, selectedKey.id);
                setSelected(null);
              }}
            >
              Delete key
            </Button>
          </div>
        ) : (
          // With nothing animated, the empty state below already says how to start.
          rows.length > 0 && <span className="ms-auto hidden truncate text-caption text-fg-tertiary @2xl:inline">Click a key to change its easing or delete it. Drag it, or press the arrow keys, to move it in time.</span>
        )}
      </div>

      <div className="relative isolate min-h-0">
      <div className="absolute inset-0 grid grid-cols-[var(--head)_minmax(0,1fr)] content-start overflow-y-auto overscroll-contain" style={{ '--head': `${head}px` } as React.CSSProperties}>
        {/* Ruler row */}
        <div className="sticky top-0 z-(--z-canvas-overlay) h-6 border-e border-b border-line-subtle bg-surface-base" />
        <div ref={area} className="sticky top-0 z-(--z-canvas-overlay) h-6 border-b border-line-subtle bg-surface-base">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Playhead"
            aria-valuemin={0}
            aria-valuemax={duration - 1}
            aria-valuenow={frame}
            aria-valuetext={`${seconds(frame, fps)}, frame ${frame}`}
            className="absolute inset-0 cursor-ew-resize touch-none"
            data-focus="inset"
            onPointerDown={onRulerDown}
            onPointerMove={e => scrubbing.current && onSeek(frameAt(e.clientX))}
            onPointerUp={() => (scrubbing.current = false)}
            onPointerCancel={() => (scrubbing.current = false)}
            onKeyDown={onRulerKey}
          >
            <div className="absolute inset-y-0 inset-x-2">
              {ticksList.map(s => (
                <span key={s} className="timeline__tick" style={{ left: `${((s * fps) / Math.max(1, duration - 1)) * 100}%` }}>
                  {tickFormat.format(s)} s
                </span>
              ))}
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="col-span-2">
            <EmptyState title="Nothing is animated yet">Click the diamond beside a parameter in the Inspector to add a key at the playhead. Move the playhead, change the value, and it animates between keys.</EmptyState>
          </div>
        ) : (
          rows.map(({ layer, tracks: ts }) => (
            <LayerRows
              key={layer.id}
              layer={layer}
              tracks={ts}
              duration={duration}
              fps={fps}
              selected={selected}
              onSelectLayer={onSelectLayer}
              onSelect={setSelected}
              onDragStart={(sel, clientX, startFrame) => (dragKey.current = { sel, startX: clientX, startFrame })}
              onDragMove={clientX => {
                const d = dragKey.current;
                const w = (area.current?.clientWidth ?? 0) - INSET * 2;
                if (!d || w <= 0) return;
                const next = Math.max(0, Math.min(duration - 1, Math.round(d.startFrame + ((clientX - d.startX) / w) * (duration - 1))));
                onMoveKey(d.sel.layerId, d.sel.param, d.sel.keyId, next);
              }}
              onDragEnd={() => (dragKey.current = null)}
              onMove={(sel, next) => onMoveKey(sel.layerId, sel.param, sel.keyId, Math.max(0, Math.min(duration - 1, next)))}
              onRemove={sel => {
                onRemoveKey(sel.layerId, sel.param, sel.keyId);
                setSelected(null);
              }}
              onSeek={onSeek}
            />
          ))
        )}
      </div>
        {/* The playhead sits over the scrolling tracks, not inside them, so it spans the visible height. */}
        {/* Moved by translate, which the compositor handles: no layout on each frame of playback. */}
        <div ref={playhead} className="playhead" style={{ insetInlineStart: head + INSET, translate: `calc(var(--at, 0) * ${inner}px) 0` }} />
      </div>
    </div>
  );
}

function LayerRows(props: {
  layer: TimelineLayer;
  tracks: Track[];
  duration: number;
  fps: number;
  selected: Selected | null;
  onSelectLayer: (id: string) => void;
  onSelect: (s: Selected) => void;
  onDragStart: (s: Selected, clientX: number, frame: number) => void;
  onDragMove: (clientX: number) => void;
  onDragEnd: () => void;
  onMove: (s: Selected, frame: number) => void;
  onRemove: (s: Selected) => void;
  onSeek: (frame: number) => void;
}) {
  const { layer, tracks, duration, fps, selected, onSelectLayer, onSelect, onDragStart, onDragMove, onDragEnd, onMove, onRemove, onSeek } = props;
  return (
    <>
      <div className="timeline__head truncate border-e text-fg-primary" title={layer.name}>
        <bdi className="truncate">{layer.name}</bdi>
      </div>
      <div className="timeline__track" />
      {tracks.map(t => {
        const spec = (isTransformKey(t.param) ? transformSpec(t.param) : layer.params.find(p => p.key === t.param))!;
        return (
          <TrackRow key={t.param} label={spec.label}>
            {t.keys.map(k => {
              const sel = { layerId: layer.id, param: t.param, keyId: k.id };
              const isSel = selected?.keyId === k.id;
              return (
                <TimelineKey
                  key={k.id}
                  position={k.frame / Math.max(1, duration - 1)}
                  shape={k.ease}
                  selected={isSel}
                  label={`${spec.label} key at ${seconds(k.frame, fps)}, value ${formatValue(k.value)}`}
                  onPointerDown={e => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onSelectLayer(layer.id);
                    onSelect(sel);
                    onDragStart(sel, e.clientX, k.frame);
                  }}
                  onPointerMove={e => e.currentTarget.hasPointerCapture(e.pointerId) && onDragMove(e.clientX)}
                  onPointerUp={onDragEnd}
                  onPointerCancel={onDragEnd}
                  onDoubleClick={() => onSeek(k.frame)}
                  onKeyDown={e => {
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      onRemove(sel);
                    }
                    if (e.key === 'Enter') onSeek(k.frame);
                    // The keyboard and single-pointer way to move a key in time (dragging is the other).
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      onMove(sel, k.frame + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? BIG : 1));
                    }
                  }}
                  onFocus={() => onSelect(sel)}
                />
              );
            })}
          </TrackRow>
        );
      })}
    </>
  );
}

function TrackRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div className="timeline__head border-e" data-depth="1" title={label}>
        <span className="truncate">{label}</span>
      </div>
      <div className="timeline__track">
        <div className="absolute inset-y-0 inset-x-2">{children}</div>
      </div>
    </>
  );
}

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';
import { colorAt, type Stop } from '../gradient';
import { IconButton } from './button';
import { ColorField } from './color-field';
import { NumberField } from './number-field';

export interface GradientBarProps {
  /** Accessible name of the whole control, such as "Fill gradient". */
  label: string;
  stops: readonly Stop[];
  onChange: (stops: Stop[]) => void;
  disabled?: boolean;
  className?: string;
}

/** How far (px) a stop is dragged off the bar before letting go removes it. */
const REMOVE_DISTANCE = 24;
/** The fewest stops a gradient keeps. */
const MIN_STOPS = 2;
const STRIP_SAMPLES = 256;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const pct = (v: number) => Math.round(v * 1000) / 10;

/**
 * A gradient's stops on a painted bar (Z §4). Click the bar to add a stop with the colour already
 * there; drag a stop along it, or more than 24 px off it to remove it (never below two stops). Each
 * stop is a slider: arrows move it 1% (Shift 10%), Home and End go to the ends, Delete removes it.
 * The chosen stop's colour and position are edited below the bar.
 */
export function GradientBar({ label, stops, onChange, disabled, className }: GradientBarProps) {
  const [selected, setSelected] = useState(0);
  const sel = Math.min(selected, stops.length - 1);
  const track = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ index: number; rect: DOMRect } | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const canRemove = stops.length > MIN_STOPS;

  // The strip is painted from samples, so it shows exactly the colours a new stop would take.
  useEffect(() => {
    const ctx = strip.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, STRIP_SAMPLES, 1);
    for (let x = 0; x < STRIP_SAMPLES; x++) {
      ctx.fillStyle = colorAt(stops, x / (STRIP_SAMPLES - 1));
      ctx.fillRect(x, 0, 1, 1);
    }
  }, [stops]);

  const set = (i: number, patch: Partial<Stop>) => onChange(stops.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const remove = (i: number) => {
    if (!canRemove) return;
    onChange(stops.filter((_, j) => j !== i));
    setSelected(Math.max(0, i - 1));
  };

  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const offset = clamp01((e.clientX - r.left) / r.width);
    onChange([...stops, { offset, color: colorAt(stops, offset) }]);
    setSelected(stops.length);
  };

  const onStopDown = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelected(i);
    drag.current = { index: i, rect: track.current!.getBoundingClientRect() };
  };
  const onStopMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const off = Math.abs(e.clientY - (d.rect.top + d.rect.height / 2)) > d.rect.height / 2 + REMOVE_DISTANCE;
    setRemoving(off && canRemove ? d.index : null);
    if (!off) set(d.index, { offset: clamp01((e.clientX - d.rect.left) / d.rect.width) });
  };
  const onStopUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && removing === d.index) remove(d.index);
    setRemoving(null);
  };

  const onStopKey = (i: number) => (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const s = stops[i]!;
    const k = e.shiftKey ? 0.1 : 0.01;
    const next = { ArrowRight: s.offset + k, ArrowUp: s.offset + k, ArrowLeft: s.offset - k, ArrowDown: s.offset - k, Home: 0, End: 1 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      set(i, { offset: clamp01(Math.round(next * 1000) / 1000) });
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && canRemove) {
      e.preventDefault();
      remove(i);
    }
  };

  const current = stops[sel];
  return (
    <div role="group" aria-label={label} className={cn('gradient-bar', className)} aria-disabled={disabled || undefined}>
      <div ref={track} className="gradient-bar__track" onPointerDown={onTrackDown}>
        <canvas ref={strip} className="gradient-bar__strip" width={STRIP_SAMPLES} height={1} aria-hidden="true" />
        {stops.map((s, i) => (
          <div
            // Stops keep their place in the list while they move, so the index is their identity.
            key={i}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            className="gradient-bar__stop"
            aria-label={`Stop ${i + 1} of ${stops.length}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct(s.offset)}
            aria-valuetext={`${pct(s.offset)}%, ${s.color.toUpperCase()}`}
            aria-disabled={disabled || undefined}
            data-selected={i === sel || undefined}
            data-removing={removing === i || undefined}
            style={{ '--_at': s.offset, '--swatch': s.color } as React.CSSProperties}
            onFocus={() => setSelected(i)}
            onPointerDown={onStopDown(i)}
            onPointerMove={onStopMove}
            onPointerUp={onStopUp}
            onPointerCancel={onStopUp}
            onKeyDown={onStopKey(i)}
          />
        ))}
      </div>
      {current && (
        <div className="gradient-bar__edit">
          <ColorField className="min-w-0 flex-1" label={`Stop ${sel + 1} colour`} value={current.color} disabled={disabled} onChange={color => set(sel, { color })} />
          <NumberField className="w-16 flex-none" label={`Stop ${sel + 1} position`} letter="%" value={pct(current.offset)} step={0.1} min={0} max={100} disabled={disabled} onChange={v => set(sel, { offset: v / 100 })} />
          <IconButton size="sm" variant="ghost" icon="delete" label={canRemove ? `Remove stop ${sel + 1}` : 'A gradient keeps at least two stops'} disabled={disabled || !canRemove} onClick={() => remove(sel)} />
        </div>
      )}
    </div>
  );
}

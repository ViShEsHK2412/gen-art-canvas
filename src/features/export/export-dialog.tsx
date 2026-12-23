import { useEffect, useMemo, useRef, useState } from 'react';
import { sourceDocument } from '@/features/document/views';
import { Button } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Message, Progress } from '@/design-system/components/feedback';
import { NumberField } from '@/design-system/components/number-field';
import { Select } from '@/design-system/components/select';
import { formatTimecode } from '@/components/timecode';
import type { Background } from '@/lib/compose';
import { RenderCancelled, RenderError, renderLayers, type RenderDocument, type RenderFrames, type RenderSvg } from '@/lib/render-types';
import { FPS } from '@/lib/sketch-types';
import { slug } from '@/lib/text';
import { FORMATS, RATES, checkSupport, formatInfo, isAnimated, isVideo, save, type Destination, type ExportFormat, type ExportResult, type VideoQuality } from './encode';
import { runExport } from './export-client';
import { buildHtmlPage } from './html-page';

/** Largest side we render; bigger canvases fail or exhaust memory in most browsers. */
const MAX_SIDE = 8192;
const SCALES = [0.25, 0.5, 1, 2, 4] as const;
type Scale = (typeof SCALES)[number];

export type ExportPhase = { kind: 'form'; note?: string } | { kind: 'running'; done: number; total: number; eta: string; stage?: 'colours' } | { kind: 'done'; result: ExportResult } | { kind: 'error'; message: string };

export interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  doc: RenderDocument & { duration: number; loop: boolean };
  /** The offline renderer (from the sketch host), passed in so this feature stays independent of it. */
  render: RenderFrames;
  /** Records a frame as SVG (from the sketch host). Without it, SVG is not offered. */
  renderSvg?: RenderSvg;
  artboard: { width: number; height: number };
  /** The playhead: what a PNG captures. */
  frame: number;
  projectName: string;
  /** While rendering, so the app can pause the preview and leave the machine to the export. */
  onBusy?: (busy: boolean) => void;
  /** Starting state, for the state workbench. */
  initial?: { phase?: ExportPhase; format?: ExportFormat; scale?: number };
}

const count = (n: number) => n.toLocaleString('en-US');

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

/** A GIF longer than this gets a note: every frame is a full image, so long ones grow huge. */
const LONG_GIF_FRAMES = 300;

function formatSeconds(s: number): string {
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** A visible label above a field that already carries the same accessible name. */
function Labeled({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <span className="field__label" aria-hidden="true">
        {text}
      </span>
      {children}
    </div>
  );
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

interface PickerWindow {
  showSaveFilePicker?: (o: object) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: (o?: object) => Promise<FileSystemDirectoryHandle>;
}

/** Ask where to save, inside the click that started the export (pickers need a user gesture). */
async function chooseDestination(format: ExportFormat, name: string): Promise<Destination | null> {
  const w = window as unknown as PickerWindow;
  const info = formatInfo(format);
  try {
    if (format === 'png-sequence') {
      if (!w.showDirectoryPicker) throw new RenderError('A PNG sequence needs folder access, which this browser does not have. Export a video instead.');
      return { kind: 'folder', handle: await w.showDirectoryPicker({ mode: 'readwrite', id: 'gen-art-canvas-export' }) };
    }
    if (w.showSaveFilePicker) {
      const handle = await w.showSaveFilePicker({ suggestedName: name, id: 'gen-art-canvas-export', types: [{ description: info.label, accept: { [info.mime]: [`.${info.ext}`] } }] });
      return { kind: 'file', handle };
    }
    return { kind: 'download', name };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null; // closed the picker
    throw err;
  }
}

/** Export the artboard as a video, a GIF, one PNG or a PNG sequence, rendered frame by frame. */
export function ExportDialog({ open, onClose, doc, render, renderSvg, artboard, frame, projectName, onBusy, initial }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>(initial?.format ?? 'mp4');
  const [scale, setScale] = useState<Scale>((initial?.scale as Scale | undefined) ?? 1);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(doc.duration / FPS);
  const [fps, setFps] = useState(60);
  const [quality, setQuality] = useState<VideoQuality>('high');
  const [background, setBackground] = useState<Background>('black');
  const [phase, setPhase] = useState<ExportPhase>(initial?.phase ?? { kind: 'form' });
  // The codec check is async; keep the answer with the settings it was for, so stale ones never show.
  const [checked, setChecked] = useState<{ key: string; problem: string | null } | null>(null);
  const abort = useRef<AbortController | null>(null);

  const seconds = doc.duration / FPS;
  const layers = renderLayers(doc);
  // Shapes are drawn by the export worker (PNG, video, GIF); the SVG and the web page record sketches only.
  const v2 = sourceDocument(doc);
  const shapesDrawn = format !== 'svg' && format !== 'html' && !!v2 && Object.values(v2.objects).some(o => o.kind === 'shape' && o.visible);
  const empty = !layers.length && !shapesDrawn;
  const animated = isAnimated(format);
  const rates = RATES[format === 'gif' ? 'gif' : 'video'];
  const rate = rates.includes(fps) ? fps : rates[0]!;
  const size = (s: number) => (isVideo(format) ? { width: even(artboard.width * s), height: even(artboard.height * s) } : { width: Math.max(1, Math.round(artboard.width * s)), height: Math.max(1, Math.round(artboard.height * s)) });
  // A size can become too large after the artboard changes: fall back to the largest that fits.
  const fits = (s: number) => Math.max(size(s).width, size(s).height) <= MAX_SIDE;
  const scaleNow: Scale = fits(scale) ? scale : ([...SCALES].reverse().find(fits) ?? 0.25);
  const out = size(scaleNow);
  // The range always fits the timeline, even after its length changes.
  const endS = Math.min(end, seconds);
  const startS = Math.min(start, Math.max(0, endS - 1 / FPS));
  const from = Math.min(Math.round(startS * FPS), doc.duration - 1);
  const to = Math.min(doc.duration - 1, Math.max(from, Math.round(endS * FPS) - 1));
  const frameCount = animated ? Math.floor((to - from) / Math.round(FPS / rate)) + 1 : 1;
  const transparent = background === 'transparent' && (format === 'png' || format === 'png-sequence' || format === 'svg');
  // PixiJS draws with WebGL: nothing to record as shapes.
  const webgl = format === 'svg' ? layers.filter(l => l.runtime === 'pixi') : [];
  const folders = typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function';

  const scaleOptions = useMemo(
    () =>
      SCALES.map(s => {
        const o = size(s);
        const big = Math.max(o.width, o.height) > MAX_SIDE;
        const tag = s === 1 ? 'artboard' : s > 1 ? `${s}×, drawn sharper` : s === 0.5 ? 'half' : 'quarter';
        return { value: String(s) as `${Scale}`, label: `${o.width} × ${o.height} (${tag})${big ? ', too large' : ''}`, disabled: big };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [artboard.width, artboard.height, format],
  );

  // Video codecs have size limits that differ by machine: check this one before the user starts.
  const supportKey = `${format}|${out.width}|${out.height}|${quality}`;
  const support = isVideo(format) && checked?.key === supportKey ? checked.problem : null;
  useEffect(() => {
    if (!open || !isVideo(format)) return;
    let live = true;
    void checkSupport(format, out.width, out.height, quality).then(problem => live && setChecked({ key: supportKey, problem }));
    return () => {
      live = false;
    };
  }, [open, format, out.width, out.height, quality, supportKey]);

  const close = () => {
    abort.current?.abort();
    if (phase.kind !== 'running') setPhase({ kind: 'form' });
    onClose();
  };

  const changeFormat = (f: ExportFormat) => {
    setFormat(f);
    // A GIF re-quantises every frame; full size is slow and huge, so it starts at half.
    if (f === 'gif' && scale >= 1 && Math.max(artboard.width, artboard.height) > 600) setScale(0.5);
    if (f !== 'gif' && format === 'gif' && scale === 0.5) setScale(1);
  };

  const start_ = async () => {
    const base = slug(projectName || 'export');
    const name = format === 'png' ? `${base}-${String(frame).padStart(5, '0')}.png` : `${base}.${formatInfo(format).ext}`;
    let dest: Destination | null;
    try {
      dest = await chooseDestination(format, name);
    } catch (err) {
      setPhase({ kind: 'error', message: err instanceof Error ? err.message : String(err) });
      return;
    }
    if (!dest) return;
    if (format === 'html') {
      setPhase({ kind: 'running', done: 0, total: 1, eta: 'Packing the sketches and their libraries' });
      try {
        const page = await buildHtmlPage(doc, artboard, projectName || 'Generative art');
        const blob = new Blob([page], { type: 'text/html' });
        setPhase({ kind: 'done', result: { name: await save(dest, blob), bytes: blob.size, frames: 0 } });
      } catch (err) {
        setPhase({ kind: 'error', message: `The page could not be made: ${err instanceof Error ? err.message : String(err)}` });
      }
      return;
    }
    if (format === 'svg' && renderSvg) {
      const ctrl = new AbortController();
      abort.current = ctrl;
      setPhase({ kind: 'running', done: 0, total: 1, eta: 'Running the sketches to this frame and recording their shapes' });
      onBusy?.(true);
      try {
        const r = await renderSvg({ doc, width: artboard.width, height: artboard.height, background: transparent ? 'transparent' : 'black', frame, signal: ctrl.signal });
        const blob = new Blob([r.svg], { type: 'image/svg+xml' });
        setPhase({ kind: 'done', result: { name: await save(dest, blob), bytes: blob.size, frames: 1, shapes: r.shapes, notes: r.notes } });
      } catch (err) {
        if (err instanceof RenderCancelled) setPhase({ kind: 'form', note: 'Export cancelled. Nothing was saved.' });
        else setPhase({ kind: 'error', message: err instanceof RenderError ? err.message : `The SVG could not be made: ${err instanceof Error ? err.message : String(err)}` });
      } finally {
        abort.current = null;
        onBusy?.(false);
      }
      return;
    }
    const ctrl = new AbortController();
    abort.current = ctrl;
    let startedAt = performance.now();
    let stage: 'colours' | undefined;
    setPhase({ kind: 'running', done: 0, total: frameCount, eta: 'Starting the sketches…' });
    onBusy?.(true);
    try {
      const result = await runExport(
        render,
        doc,
        { format, width: out.width, height: out.height, artboard, density: scaleNow >= 2 ? scaleNow : 1, background: transparent ? 'transparent' : 'black', from: format === 'png' ? frame : from, to, fps: rate, quality },
        dest,
        ctrl.signal,
        p => {
          // A GIF renders every frame, then writes them in its one palette; the estimate restarts for that.
          if (p.stage !== stage) {
            stage = p.stage;
            startedAt = performance.now();
          }
          const per = (performance.now() - startedAt) / Math.max(1, p.done);
          const eta = p.done < 3 && p.stage === 'colours' ? 'Writing the GIF in one palette…' : p.done < 3 ? 'Starting the sketches…' : `About ${formatSeconds(((p.total - p.done) * per) / 1000)} left`;
          setPhase({ kind: 'running', done: p.done, total: p.total, eta, stage: p.stage });
        },
      );
      setPhase({ kind: 'done', result });
    } catch (err) {
      if (err instanceof RenderCancelled) setPhase({ kind: 'form', note: 'Export cancelled. Nothing was saved.' });
      else setPhase({ kind: 'error', message: err instanceof RenderError ? err.message : `The export failed: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      abort.current = null;
      onBusy?.(false);
    }
  };

  const footer =
    phase.kind === 'running' ? (
      <Button onClick={() => abort.current?.abort()}>Cancel export</Button>
    ) : phase.kind === 'done' ? (
      <>
        <Button onClick={() => setPhase({ kind: 'form' })}>Export another</Button>
        <Button variant="primary" onClick={close} autoFocus>
          Done
        </Button>
      </>
    ) : (
      <>
        <Button onClick={close}>Cancel</Button>
        <Button variant="primary" icon="export" disabled={empty || !!support || webgl.length > 0} onClick={() => void start_()}>
          Export {format === 'html' ? 'page' : format === 'png' ? 'PNG' : format === 'png-sequence' ? `${count(frameCount)} PNGs` : formatInfo(format).ext.toUpperCase()}
        </Button>
      </>
    );

  return (
    <Dialog open={open} onClose={close} title="Export" size="md" footer={footer}>
      {phase.kind === 'running' ? (
        <div className="grid gap-3" aria-live="polite">
          <p className="tabular-nums">{format === 'svg' ? `Recording frame ${formatTimecode(frame, FPS)} as shapes` : phase.stage === 'colours' ? `Writing frame ${count(phase.done)} of ${count(phase.total)} in one palette of 256 colours` : `Rendering frame ${count(phase.done)} of ${count(phase.total)} at ${out.width} × ${out.height}`}</p>
          <Progress label="Export progress" value={format === 'svg' ? undefined : phase.total ? phase.done / phase.total : undefined} />
          <p className="text-caption text-fg-tertiary">{phase.eta}. The preview is paused while the export runs. Closing this cancels it.</p>
        </div>
      ) : phase.kind === 'done' ? (
        <Message tone="info" title={`Saved ${phase.result.name}`} announce="status">
          {format === 'html' ? 'A web page' : format === 'svg' ? `An SVG with ${count(phase.result.shapes ?? 0)} shapes` : phase.result.frames === 1 ? '1 frame' : `${count(phase.result.frames)} frames`}, {formatBytes(phase.result.bytes)}.
          {format === 'html' && ' Open it in a browser: it plays offline. Click or press Space to pause.'}
          {!!phase.result.notes?.length && (
            <ul className="mt-2 grid list-disc gap-1 ps-4">
              {phase.result.notes.map(n => (
                <li key={n} className="wrap-anywhere">
                  {n}
                </li>
              ))}
            </ul>
          )}
        </Message>
      ) : (
        <div className="grid gap-4">
          {empty && (
            <Message tone="error" title="Nothing to export">
              Every layer is hidden or has no code that runs. Show a layer or fix its code first.
            </Message>
          )}
          {phase.kind === 'error' && (
            <Message tone="error" title="The export stopped" announce="alert">
              <span className="wrap-anywhere">{phase.message}</span>
            </Message>
          )}
          {phase.kind === 'form' && phase.note && <p className="text-caption text-fg-secondary">{phase.note}</p>}
          <div className="grid grid-cols-2 gap-4">
            <Select label="Format" options={FORMATS.filter(f => f.value !== 'svg' || renderSvg).map(f => ({ value: f.value, label: f.label, disabled: f.value === 'png-sequence' && !folders }))} value={format} onChange={changeFormat} />
            {format !== 'html' && format !== 'svg' && <Select label="Size" options={scaleOptions} value={String(scaleNow) as `${Scale}`} onChange={v => setScale(Number(v) as Scale)} />}
          </div>
          {format === 'html' ? (
            <p>
              One file that plays the whole timeline in any browser, offline{doc.loop ? ', looping' : ''}. The sketches run live with the same seeds and clock, so it plays like the preview; for a file that
              matches it frame for frame, export a video.
            </p>
          ) : animated ? (
            <div className="grid grid-cols-3 gap-4">
              <Labeled text="Start">
                <NumberField label="Start" letter="S" value={startS} step={0.1} min={0} max={Math.max(0, seconds - 1 / FPS)} unit="s" onChange={v => setStart(Math.min(v, endS - 1 / FPS))} />
              </Labeled>
              <Labeled text="End">
                <NumberField label="End" letter="E" value={endS} step={0.1} min={0.1} max={seconds} unit="s" onChange={v => setEnd(Math.max(v, startS + 1 / FPS))} />
              </Labeled>
              <Select label="Frame rate" options={rates.map(r => ({ value: String(r), label: `${r} fps` }))} value={String(rate)} onChange={v => setFps(Number(v))} />
            </div>
          ) : (
            <p>
              The frame at the playhead, <span className="tabular-nums">{formatTimecode(frame, FPS)}</span>. Move the playhead to choose another.
            </p>
          )}
          {isVideo(format) && (
            <Select
              label="Quality"
              options={[
                { value: 'medium', label: 'Medium (smaller file)' },
                { value: 'high', label: 'High' },
                { value: 'best', label: 'Best (larger file)' },
              ]}
              value={quality}
              onChange={setQuality}
            />
          )}
          {webgl.length > 0 && (
            <Message tone="error" title="PixiJS layers cannot be saved as SVG">
              <span className="wrap-anywhere">
                {webgl.length > 3 ? `${webgl.slice(0, 3).map(l => l.name).join(', ')} and ${webgl.length - 3} more` : webgl.map(l => l.name).join(', ')} {webgl.length === 1 ? 'draws' : 'draw'} with WebGL, so there are no shapes to record. Hide {webgl.length === 1 ? 'it' : 'them'} to export the other layers, or export a PNG.
              </span>
            </Message>
          )}
          {(format === 'png' || format === 'png-sequence' || format === 'svg') && (
            <Select
              label="Background"
              options={[
                { value: 'black', label: 'Black, as in the preview' },
                { value: 'transparent', label: 'Transparent where sketches draw nothing' },
              ]}
              value={background}
              onChange={setBackground}
            />
          )}
          {format === 'gif' && frameCount > LONG_GIF_FRAMES && (
            <Message tone="info" title="This GIF will be large">
              GIFs store every frame as a full image, so {count(frameCount)} frames can take a long time and many megabytes. For anything over about 15 s, export MP4 or WebM instead.
            </Message>
          )}
          {support && (
            <Message tone="error" title="This size cannot be encoded here">
              {support}
            </Message>
          )}
          {format === 'svg' && (
            <p className="text-caption text-fg-tertiary">
              {artboard.width} × {artboard.height}
              {layers.length ? `, ${layers.length} ${layers.length === 1 ? 'layer' : 'layers'}` : ''}. Paths and text are saved as shapes that stay sharp at any size, for print, plotters and editing in Illustrator, Figma or Inkscape. Images, pixel effects and gradients are not; the dialog lists any it meets.
            </p>
          )}
          {format !== 'html' && format !== 'svg' && (
            <p className="text-caption text-fg-tertiary">
              {animated ? `${count(frameCount)} frames at ${rate} fps, ${formatSeconds(frameCount / rate)}` : '1 frame'}, {out.width} × {out.height}
            {layers.length ? `, ${layers.length} ${layers.length === 1 ? 'layer' : 'layers'}` : ''}. Rendered frame by frame, so it matches the preview exactly
              {format === 'gif' ? '; one palette of 256 colours for the whole GIF' : ''}.
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}

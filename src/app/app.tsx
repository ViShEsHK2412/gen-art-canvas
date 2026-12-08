import { useCallback, useEffect, useState } from 'react';
import { IconButton } from '@/design-system/components/button';
import { Badge } from '@/design-system/components/feedback';
import { Select } from '@/design-system/components/select';
import { Toolbar, ToolbarSeparator, ToolbarSpacer } from '@/design-system/components/toolbar';
import { SketchStatusLabel } from '@/components/sketch-status';
import { Timecode } from '@/components/timecode';
import { P5_VERSION, SAMPLES, type Sample } from '@/features/sketch-host/samples';
import { useSketch } from '@/features/sketch-host/use-sketch';
import { SketchViewport } from '@/features/viewport/sketch-viewport';

const FPS = 60;

/** Phase 0 shell: a toolbar, the viewport running one real p5 sketch, and a status bar. */
export function App() {
  const [sampleId, setSampleId] = useState<Sample['id']>('flow-field');
  const [seed, setSeed] = useState(4127);
  const [run, setRun] = useState(0); // bump to restart the same code
  const sample = SAMPLES.find(s => s.id === sampleId) ?? SAMPLES[0]!;
  // The run counter is appended as a comment so Restart gives a fresh worker with the same code.
  const { host, status } = useSketch(`${sample.code}\n// run ${run}`, seed);

  const playing = status.kind === 'running';
  const canPlay = status.kind === 'paused' || status.kind === 'running';
  const toggle = useCallback(() => (playing ? host?.pause() : host?.play()), [host, playing]);
  const restart = useCallback(() => setRun(r => r + 1), []);

  // Space plays and pauses, unless focus is in a control that uses Space itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      // Key events can target window or document, which are not elements.
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('input, textarea, select, button, [role="slider"], [contenteditable="true"]')) return;
      e.preventDefault();
      if (canPlay) toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, canPlay]);

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-surface-base text-fg-primary">
      <Toolbar label="Sketch">
        <Select
          label="Sketch"
          hideLabel
          className="w-40"
          options={SAMPLES.map(s => ({ value: s.id, label: s.name }))}
          value={sampleId}
          onChange={setSampleId}
        />
        <ToolbarSeparator />
        <IconButton variant="ghost" icon="skip-back" label="Restart sketch" onClick={restart} disabled={status.kind === 'booting'} />
        <IconButton
          variant="ghost"
          icon={playing ? 'pause' : 'play'}
          look="fill"
          label={playing ? 'Pause (Space)' : 'Play (Space)'}
          onClick={toggle}
          disabled={!canPlay}
        />
        <Timecode source={host} fps={FPS} />
        <ToolbarSeparator />
        <span className="shrink-0 text-ui text-fg-secondary">
          Seed <span className="tabular-nums text-fg-primary">{seed}</span>
        </span>
        <IconButton variant="ghost" icon="seed" label="New seed" onClick={() => setSeed(Math.floor(Math.random() * 100000))} />
        <ToolbarSpacer />
        <Badge>p5 {P5_VERSION}</Badge>
      </Toolbar>

      <SketchViewport status={status} frames={host} name={sample.name} onRestart={restart} />

      <footer className="flex h-6 items-center gap-4 border-t border-line-subtle px-3 text-caption text-fg-tertiary">
        <SketchStatusLabel status={status} className="min-w-0" />
      </footer>
    </div>
  );
}

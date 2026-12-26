import { useId, useState } from 'react';
import { IconButton } from '@/design-system/components/button';
import { Message } from '@/design-system/components/feedback';
import { NumberField } from '@/design-system/components/number-field';
import { PropertyRow, Section } from '@/design-system/components/section';
import { Select } from '@/design-system/components/select';
import { ARTBOARD_SIZES, choiceFor, clampSide, SIDE_MAX, SIDE_MIN, sizeOf, type ArtboardChoice } from '@/lib/artboard-sizes';
import type { Artboard } from '@/lib/document';

/**
 * The artboard's settings, shown in the inspector when nothing is selected: a size preset, and the
 * width and height (with a swap). "Match bottom layer" follows the bottom layer's canvas.
 */
const noteFor = (width: number, height: number) => {
  const w = clampSide(width), h = clampSide(height);
  return w.clamped || h.clamped ? `Sides go from ${SIDE_MIN} to ${SIDE_MAX} px, so it was set to ${w.value} × ${h.value}.` : null;
};

export function ArtboardSettings({ artboard, size, onChange, typed }: { artboard: Artboard; /** The size in use (for auto, the bottom layer's). */ size: { width: number; height: number }; onChange: (artboard: Artboard) => void; /** State pages: a size as if just typed, to show its note. */ typed?: { width: number; height: number } }) {
  const id = useId();
  const [note, setNote] = useState<string | null>(() => (typed ? noteFor(typed.width, typed.height) : null));
  const choice = choiceFor(artboard);
  const set = (width: number, height: number) => {
    setNote(noteFor(width, height));
    onChange({ width: clampSide(width).value, height: clampSide(height).value });
  };
  const choose = (v: ArtboardChoice) => {
    setNote(null);
    if (v === 'auto') return onChange('auto');
    // Custom keeps the size in use, now as its own numbers to edit.
    const s = sizeOf(v) ?? size;
    onChange({ width: s.width, height: s.height });
  };
  return (
    <Section title="Artboard" remember="document:artboard">
      <PropertyRow label="Size" htmlFor={`${id}-size`}>
        <Select id={`${id}-size`} label="Artboard size" hideLabel options={ARTBOARD_SIZES} value={choice} onChange={choose} />
      </PropertyRow>
      <PropertyRow label="Width" htmlFor={`${id}-w`}>
        <div className="flex gap-1">
          <NumberField id={`${id}-w`} className="flex-1" label="Width" letter="W" plain unit="px" value={size.width} step={1} onChange={v => set(v, size.height)} />
          <IconButton size="sm" icon="swap" label="Swap width and height" disabled={size.width === size.height} onClick={() => set(size.height, size.width)} />
        </div>
      </PropertyRow>
      <PropertyRow label="Height" htmlFor={`${id}-h`}>
        <NumberField id={`${id}-h`} label="Height" letter="H" plain unit="px" value={size.height} step={1} onChange={v => set(size.width, v)} />
      </PropertyRow>
      {note && (
        <Message tone="info" title="Size kept in range" announce="status">
          {note}
        </Message>
      )}
    </Section>
  );
}

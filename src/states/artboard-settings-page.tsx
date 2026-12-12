// State-machine + break-ui workbench for the inspector's Artboard section.
import { useState } from 'react';
import { ArtboardSettings } from '@/components/artboard-settings';
import { ARTBOARD_SIZES, sizeOf } from '@/lib/artboard-sizes';
import type { Artboard } from '@/lib/document';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

/** The section as the inspector shows it, with a live artboard so the controls can be tried. */
function Stage({ start, typed }: { start: Artboard; typed?: { width: number; height: number } }) {
  const [artboard, setArtboard] = useState<Artboard>(start);
  const size = artboard === 'auto' ? { width: 1080, height: 1080 } : artboard;
  return (
    <div className="border border-line-subtle bg-surface-base">
      <ArtboardSettings artboard={artboard} size={size} onChange={setArtboard} typed={typed} />
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const s = (id: string, label: string, group: string, start: Artboard, typed?: { width: number; height: number }): WorkbenchState => ({ id, label, group, render: () => <Stage key={`${id}-${data}`} start={start} typed={typed} /> });
  const presets = ARTBOARD_SIZES.filter(p => p.value !== 'custom').map(p => s(`p-${p.value}`, p.label, 'Presets', sizeOf(p.value) ?? 'auto'));
  return [
    ...presets,
    s('custom', 'Custom (an old 800 × 800)', 'Sizes', { width: 800, height: 800 }),
    s('tiny', '1 × 1', 'Sizes', { width: 1, height: 1 }),
    s('huge', '16384 × 16384', 'Sizes', { width: 16384, height: 16384 }),
    s('typed-0', 'Typed 0 (clamped, with a note)', 'Typed', { width: 1, height: 1080 }, { width: 0, height: 1080 }),
    s('typed-big', 'Typed 99999 (clamped, with a note)', 'Typed', { width: 16384, height: data === 'worst' ? 16384 : 1080 }, { width: 99999, height: data === 'worst' ? 99999 : 1080 }),
  ];
}

export function ArtboardSettingsPage() {
  return <WorkbenchPage states={states} widths={[280, 320]} height={260} />;
}

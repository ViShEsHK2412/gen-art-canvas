// The inspector's complexity rule (Phase 1 gate, AC §9): no section shows more than five rows; the
// rest fold under More, and a parameter the code marks `more: true` starts folded.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveInspector } from '@/states/phase1-pages';
import { layerWithCode, manyParamsCode } from '@/states/fixtures';
import { LIBRARIES } from '@/lib/libraries';
import type { Layer } from '@/lib/document';

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(layer: Layer) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<LiveInspector initial={layer} />));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

/** Rows shown in each open section: those not inside a closed More fold. */
function shownRows(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const section of host!.querySelectorAll<HTMLDetailsElement>('details.section')) {
    section.open = true;
    const title = section.querySelector('summary')!.textContent!.trim();
    out[title] = [...section.querySelectorAll('.prop')].filter(r => !r.closest('details.more:not([open])')).length;
  }
  return out;
}

describe('every inspector section shows at most five rows', () => {
  it('a p5 layer with many parameters, more: true ones and every library on', async () => {
    const libraries = LIBRARIES.filter(l => l.runtimes.includes('p5')).map(l => l.id);
    await mount(layerWithCode('Worst', manyParamsCode(40), { runtime: 'p5', p5: '2', libraries }));
    const rows = shownRows();
    expect(Object.keys(rows).length).toBeGreaterThanOrEqual(4);
    for (const [title, n] of Object.entries(rows)) expect(n, title).toBeLessThanOrEqual(5);
    // Everything is still there, under More.
    expect(host!.querySelectorAll('details.more').length).toBeGreaterThanOrEqual(3);
  });

  it('a parameter marked more: true starts under More even when few are shown', async () => {
    const code = "export const params = {\n  size: { value: 1, min: 0, max: 2, label: 'Size' },\n  count: { value: 1, min: 0, max: 2, label: 'Count' },\n  margin: { value: 1, min: 0, max: 2, label: 'Margin', more: true },\n  drift: { value: 1, min: 0, max: 2, label: 'Drift', more: true },\n};\nfunction draw() {}\n";
    await mount(layerWithCode('Tiers', code));
    const params = [...host!.querySelectorAll<HTMLDetailsElement>('details.section')].find(s => s.querySelector('summary')!.textContent!.includes('Parameters'))!;
    const folded = params.querySelector<HTMLDetailsElement>('details.more')!;
    expect(folded.open).toBe(false);
    expect(folded.querySelector('summary')!.textContent).toBe('More (2)');
    expect([...folded.querySelectorAll('.prop__label')].map(l => l.textContent)).toEqual(['Margin', 'Drift']);
    expect([...params.querySelectorAll('.prop__label')].filter(l => !l.closest('details.more')).map(l => l.textContent)).toEqual(['Size', 'Count']);
  });
});

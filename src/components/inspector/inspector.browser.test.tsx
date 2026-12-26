// The inspector's complexity rule (Phase 1 gate, AC §9): no section shows more than five rows; the
// rest fold under More, and a parameter the code marks `more: true` starts folded.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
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

const TIERS = [
  'export const params = {',
  "  size: { value: 1, min: 0, max: 2, label: 'Size' },",
  "  count: { value: 1, min: 0, max: 2, label: 'Count' },",
  "  margin: { value: 1, min: 0, max: 2, label: 'Margin', more: true, description: 'Space kept clear around the edge' },",
  "  drift: { value: 1, min: 0, max: 2, label: 'Drift', more: true },",
  '};',
  'function draw() {}',
  '',
].join('\n');

const section = (title: string) => [...host!.querySelectorAll<HTMLDetailsElement>('details.section')].find(s => s.querySelector('summary')!.textContent!.includes(title))!;
const labels = () => [...host!.querySelectorAll('.prop__label')].map(l => l.textContent);

describe('inspector filters and folds', () => {
  it('a closed section has nothing inside it in the DOM', async () => {
    await mount(layerWithCode('Tiers', TIERS));
    const params = section('Parameters');
    if (!params.open) await act(async () => params.querySelector('summary')!.click());
    expect(params.querySelector('.section__body')).not.toBeNull();
    await act(async () => params.querySelector('summary')!.click());
    expect(params.open).toBe(false);
    expect(params.querySelector('.section__body')).toBeNull();
    expect(params.children.length).toBe(1); // the summary only
  });

  it('search by label or description opens the fold with the match and leaves only matching rows', async () => {
    await mount(layerWithCode('Tiers', TIERS));
    const params = section('Parameters');
    if (params.open) await act(async () => params.querySelector('summary')!.click());
    const search = host!.querySelector<HTMLInputElement>('input[type="search"]')!;
    await userEvent.type(search, 'EDGE');
    expect(section('Parameters').open).toBe(true);
    expect(labels()).toEqual(['Margin']);
    expect(section('Parameters').querySelector<HTMLDetailsElement>('details.more')!.open).toBe(true);
    // Clearing the search gives back the person's choice: Parameters was closed, so it closes again.
    await userEvent.clear(search);
    expect(section('Parameters').open).toBe(false);
    expect(labels()).toContain('Opacity');
  });

  it('a changed More row is lifted above the fold and named in its summary', async () => {
    const l = layerWithCode('Tiers', TIERS);
    await mount({ ...l, values: { ...l.values, drift: 2 } });
    const params = section('Parameters');
    if (!params.open) await act(async () => params.querySelector('summary')!.click());
    const fold = params.querySelector<HTMLDetailsElement>('details.more')!;
    expect(fold.querySelector('summary')!.textContent).toBe('More (1) · 1 changed above');
    expect([...params.querySelectorAll('.prop__label')].filter(x => !x.closest('details.more')).map(x => x.textContent)).toEqual(['Size', 'Count', 'Drift']);
  });

  it('Changed only leaves only changed rows: none on an untouched layer, the changed one otherwise', async () => {
    await mount(layerWithCode('Tiers', TIERS));
    const toggle = [...host!.querySelectorAll('button')].find(b => b.textContent === 'Changed only')!;
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(host!.querySelectorAll('.prop').length).toBe(0);
    expect(host!.querySelector('.inspector-filter-empty')!.textContent).toContain('No changes');
    await act(async () => [...host!.querySelectorAll('button')].find(b => b.textContent === 'Show all')!.click());
    expect(host!.querySelectorAll('.prop').length).toBeGreaterThan(0);
  });
});

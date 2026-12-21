import { expect, test, type Page } from '@playwright/test';
import './gac';
import { settle } from './helpers';

// Phase 1, 1.5: panels subscribe to their own slice of the document. A parameter scrub re-renders the
// inspector (its row) and nothing else; it reaches the store at most once a frame.

const sketch = (name: string) => `export const params = { size: { value: 40, min: 0, max: 100, step: 1, label: 'Size' } };
export const size = [256, 256];
export function draw({ ctx, width, height, params }) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, params.size * 2, params.size * 2); // ${name}
}`;

const layer = (id: string, name: string, opacity: number) => ({ id, name, runtime: 'canvas', p5: '2', code: sketch(name), seed: 1, visible: true, locked: false, opacity, blend: 'normal', values: {}, transform: { x: 0, y: 0, scale: 1, rotation: 0, anchorX: 0.5, anchorY: 0.5 } });
const TWO = { format: 'gen-art-canvas', version: 1, name: 'Two', savedAt: '2026-12-22T00:00:00.000Z', artboard: { width: 256, height: 256 }, duration: 600, loop: true, tracks: [], layers: [layer('a', 'Alpha', 1), layer('b', 'Beta', 0.5)] };

async function openTwo(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.openProject && !!window.__gac.readComposite && !!window.__gac.store);
  await page.evaluate(d => window.__gac.openProject(d), TWO);
  await page.evaluate(() => window.__gac.transport.pause());
  await settle(page);
}

test('scrubbing a parameter for 2 s re-renders only the inspector, at most one store change a frame', async ({ page }) => {
  await openTwo(page);
  await page.evaluate(() => window.__gac.store.dispatch({ type: 'select', id: 'b' }));
  const slider = page.getByRole('region', { name: 'Inspector' }).getByRole('slider', { name: 'Size' });
  await expect(slider).toBeVisible();
  // One change first: the Undo button and the unsaved mark switch on once, and they are the editor's.
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '41');
  await page.waitForTimeout(300);
  const box = (await slider.boundingBox())!;
  const track = box; // the slider is its own track

  const before = await page.evaluate(() => {
    const w = window as unknown as { __patches: number; __frames: number; __stop: boolean };
    w.__patches = 0;
    w.__frames = 0;
    w.__stop = false;
    window.__gac.store.doc.onPatches(() => w.__patches++);
    const tick = () => {
      w.__frames++;
      if (!w.__stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return { ...window.__gac.perf.commits };
  });

  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  const end = Date.now() + 2000;
  let i = 0;
  while (Date.now() < end) {
    // Back and forth across the track, several pointer moves a frame.
    const u = (Math.sin(i / 6) + 1) / 2;
    await page.mouse.move(track.x + 4 + u * (track.width - 8), y);
    i++;
  }
  await page.mouse.up();
  await page.waitForTimeout(200);

  const after = await page.evaluate(() => {
    const w = window as unknown as { __patches: number; __frames: number; __stop: boolean };
    w.__stop = true;
    return { commits: { ...window.__gac.perf.commits }, patches: w.__patches, frames: w.__frames };
  });
  console.log(`[slices] ${i} pointer moves, ${after.patches} store changes over ${after.frames} frames; commits before ${JSON.stringify(before)} after ${JSON.stringify(after.commits)}`);
  expect(i, 'the scrub moved the pointer many times').toBeGreaterThan(10);
  expect(after.patches, 'the scrub changed the document').toBeGreaterThan(5);
  // The canvas may re-render for its refining mark (the quick redraw while paused); nothing else does.
  expect(after.patches, 'at most one store change a frame').toBeLessThanOrEqual(after.frames + 1);
  expect(after.commits.inspector ?? 0).toBeGreaterThan(before.inspector ?? 0);
  for (const panel of ['editor', 'layers']) expect(after.commits[panel] ?? 0, `${panel} did not re-render`).toBe(before[panel] ?? 0);
  const value = await page.evaluate(() => (window.__gac.store.getState().layers[1] as unknown as { values: { size: number } }).values.size);
  expect(value).not.toBe(40);
});

// The 100 ms budget is measured on the production build (perf/slices.spec.ts); the development build
// renders several times slower, so here the views only have to agree within a second.
test('selecting a layer updates the layer list, the inspector and the canvas together', async ({ page }) => {
  await openTwo(page);
  // The inspector shows the layer's opacity (Alpha 100%, Beta 50%); the layer list marks its row.
  for (const [id, name, opacity] of [['b', 'Beta', '50'], ['a', 'Alpha', '100'], ['b', 'Beta', '50']] as const) {
    const ms = await page.evaluate(
      ([id, name, opacity]) =>
        new Promise<number>(resolve => {
          const t0 = performance.now();
          window.__gac.store.dispatch({ type: 'select', id });
          const check = () => {
            const row = document.querySelector(`[aria-label="Layers"] [aria-selected="true"]`);
            const slider = document.querySelector('[aria-label="Inspector"] [role="slider"][aria-label="Opacity"]');
            const canvas = document.querySelector(`[role="application"][aria-label^="${name} on the artboard"]`);
            const ok = row?.textContent?.includes(name) && slider?.getAttribute('aria-valuenow') === opacity && !!canvas;
            if (ok) resolve(performance.now() - t0);
            else requestAnimationFrame(check);
          };
          check();
        }),
      [id, name, opacity] as const,
    );
    console.log(`[slices] select ${name}: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThanOrEqual(1000);
  }
});

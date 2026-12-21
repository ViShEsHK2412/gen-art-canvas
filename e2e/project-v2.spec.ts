import { expect, test } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

// Phase 1, 1.6: what the app saves is version 2. The autosave goes through the same writer as a
// folder or single-file save (toProjectV2), and a reload opens it again through fromProject.
test('autosave writes a version 2 project, and a reload opens it with the change', async ({ page }) => {
  await openStarter(page);
  const id = await page.evaluate(() => window.__gac.store.getState().layers[0]!.id);
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'rename', id, name: 'Saved as v2' }), id);
  type Saved = { version: number; objects: Record<string, { name: string; kind: string; code?: string }> };
  const read = () =>
    page.evaluate(async () => {
      try {
        const root = await navigator.storage.getDirectory();
        return JSON.parse(await (await (await root.getFileHandle('autosave.gac.json')).getFile()).text()) as Saved;
      } catch {
        return null;
      }
    });
  // Wait for the save that carries the rename (the one written at start-up does not).
  await expect.poll(async () => (await read())?.objects[id]?.name, { timeout: 10_000 }).toBe('Saved as v2');
  const file = (await read())!;
  expect(file.version).toBe(2);
  const object = file.objects[id]!;
  expect(object.name).toBe('Saved as v2');
  expect(object.kind).toBe('sketch');
  expect(object.code, 'the autosave keeps code inline').toContain('export');

  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.store);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().layers.map(l => l.name))).toEqual(['Saved as v2']);
  await expect(page.getByRole('region', { name: 'Layers' }).getByText('Saved as v2')).toBeVisible();
});

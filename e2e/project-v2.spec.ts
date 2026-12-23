import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import './gac';
import { openStarter } from './helpers';

// Phase 1, 1.6: what the app saves is version 2, through the same writer as a folder save
// (toProjectV2), and a reload opens it again through fromProject. 1.20: the autosave is a project
// folder in the browser's private file system (autosave/project.json and autosave/sketches/*.js),
// written by the project worker; an autosave from before (autosave.gac.json) is migrated once.

type Saved = { version: number; name: string; objects: Record<string, { name: string; kind: string; code?: string; file?: string; opacity?: { value: number } }> };

/** autosave/project.json and its sketch files, or null when there is none yet. */
const readAutosave = (page: Page) =>
  page.evaluate(async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('autosave');
      const project = JSON.parse(await (await (await dir.getFileHandle('project.json')).getFile()).text()) as Saved;
      const sketches = await dir.getDirectoryHandle('sketches');
      const files: string[] = [];
      for await (const name of (sketches as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) files.push(name);
      return { project, files };
    } catch {
      return null;
    }
  });

const rootNames = (page: Page) =>
  page.evaluate(async () => {
    const names: string[] = [];
    for await (const name of ((await navigator.storage.getDirectory()) as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) names.push(name);
    return names.sort();
  });

test('autosave writes a version 2 project folder, and a reload opens it with the change', async ({ page }) => {
  await openStarter(page);
  const id = await page.evaluate(() => window.__gac.store.getState().layers[0]!.id);
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'rename', id, name: 'Saved as v2' }), id);
  // Wait for the save that carries the rename (the one written at start-up does not).
  await expect.poll(async () => (await readAutosave(page))?.project.objects[id]?.name, { timeout: 10_000 }).toBe('Saved as v2');
  const { project, files } = (await readAutosave(page))!;
  expect(project.version).toBe(2);
  const object = project.objects[id]!;
  expect(object.kind).toBe('sketch');
  expect(object.code, 'the code is in its own file').toBeUndefined();
  expect(object.file).toMatch(/^sketches\/.+\.js$/);
  expect(files).toEqual([object.file!.replace('sketches/', '')]);
  expect(await rootNames(page), 'no file of the old layout').not.toContain('autosave.gac.json');

  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.store);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().layers.map(l => l.name))).toEqual(['Saved as v2']);
  await expect(page.getByRole('region', { name: 'Layers' }).getByText('Saved as v2')).toBeVisible();
});

test('an autosave from before 1.20 is migrated once, and kept as autosave.v1.bak.json', async ({ page }) => {
  const old = readFileSync('tests/fixtures/projects/composite-groups.json', 'utf8');
  const names = (JSON.parse(old) as { layers: { name: string }[] }).layers.map(l => l.name);
  await openStarter(page);
  // The start-up save has run; put the old autosave in place of the new one, then reload at once.
  await expect.poll(async () => !!(await readAutosave(page)), { timeout: 10_000 }).toBe(true);
  await page.evaluate(async text => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('autosave', { recursive: true });
    const w = await (await root.getFileHandle('autosave.gac.json', { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }, old);
  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.store);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().layers.map(l => l.name))).toEqual(names);
  const files = await rootNames(page);
  expect(files).toContain('autosave.v1.bak.json');
  expect(files).not.toContain('autosave.gac.json');
  const migrated = (await readAutosave(page))!;
  expect(migrated.project.version).toBe(2);
  expect(Object.values(migrated.project.objects).filter(o => o.kind === 'sketch').map(o => o.name).sort()).toEqual([...names].sort());
  const backup = await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('autosave.v1.bak.json')).getFile()).text());
  expect(backup, 'the backup is the old file as it was').toBe(old);

  // Once: the next start opens the new layout and leaves the backup alone.
  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.store);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().layers.map(l => l.name))).toEqual(names);
  expect(await rootNames(page)).toEqual(files);
});

test('killed while editing goes on, a reload restores the state from at most 10 s before', async ({ page }) => {
  test.setTimeout(60_000);
  await openStarter(page);
  const id = await page.evaluate(() => window.__gac.store.getState().layers[0]!.id);
  // 12 s of edits 250 ms apart: the quiet-second wait never passes, so only the 10 s limit saves.
  const marks = await page.evaluate(async id => {
    const out: { at: number; opacity: number }[] = [];
    const t0 = performance.now();
    for (let i = 1; performance.now() - t0 < 12_000; i++) {
      const opacity = Math.round(((i % 90) + 5)) / 100;
      window.__gac.store.dispatch({ type: 'set', id, patch: { opacity } });
      out.push({ at: performance.now() - t0, opacity });
      await new Promise(r => setTimeout(r, 250));
    }
    return out;
  }, id);
  // Killed: the page goes away with no chance to save.
  await page.reload();
  await page.waitForFunction(() => !!window.__gac?.store);
  const restored = await page.evaluate(() => (window.__gac.store.getState().layers[0] as unknown as { opacity: number }).opacity);
  const end = marks.at(-1)!.at;
  const match = marks.filter(m => m.opacity === restored).map(m => m.at);
  expect(match.length, `opacity ${restored} is one the edits set`).toBeGreaterThan(0);
  expect(end - Math.max(...match), 'saved within the last 10 s of editing').toBeLessThanOrEqual(10_000);
});

test('a project opened in the worker is kept there, not sent back: the next autosave holds the edits after it', async ({ page }) => {
  await openStarter(page);
  const raw = JSON.parse(readFileSync('tests/fixtures/projects/composite-groups.json', 'utf8')) as { layers: { name: string }[] };
  await page.evaluate(r => window.__gac.openProject(r), raw);
  await expect.poll(() => page.evaluate(() => window.__gac.store.getState().layers.length)).toBe(raw.layers.length);
  const id = await page.evaluate(() => window.__gac.store.getState().layers[1]!.id);
  await page.evaluate(id => window.__gac.store.dispatch({ type: 'rename', id, name: 'Edited after opening' }), id);
  await expect.poll(async () => (await readAutosave(page))?.project.objects[id]?.name, { timeout: 10_000 }).toBe('Edited after opening');
  const saved = (await readAutosave(page))!.project;
  const names = Object.values(saved.objects).filter(o => o.kind === 'sketch').map(o => o.name).sort();
  const expected = await page.evaluate(() => window.__gac.store.getState().layers.map(l => l.name).sort());
  expect(names, 'every layer, as the page has them').toEqual(expected);
});

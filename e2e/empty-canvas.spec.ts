// A first open is an empty artboard with a hint (2.19): four regions, the hint gone with the first
// object, "Start from an example" opening the preset picker, the ? sheet, and every registered command
// found by its name in Ctrl+K (generated from the registry).
import { expect, test, type Page } from '@playwright/test';
import './gac';

const HINT = 'Draw a shape with the tools on the left, or start from an example';
const panels = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[style*="--bottom"]')!;
    return { left: el.style.getPropertyValue('--left'), right: el.style.getPropertyValue('--right'), bottom: el.style.getPropertyValue('--bottom') };
  });
const objects = (page: Page) => page.evaluate(() => window.__gac.store.doc.getState().doc.root.length);
async function at(page: Page, wx: number, wy: number): Promise<[number, number]> {
  const box = (await page.locator('.canvas-host canvas').first().boundingBox())!;
  const t = await page.evaluate(() => window.__gac.camera.get());
  return [box.x + wx * t.k + t.x, box.y + wy * t.k + t.y];
}

test.beforeEach(async ({ page }) => {
  // A fresh browser context: no autosave, so this is a first open.
  await page.goto('/');
  await page.waitForFunction(() => !!window.__gac?.store && !!window.__gac.camera && !!window.__gac.commands);
});

test('a first open is an empty artboard: four regions and the hint; drawing a shape hides it', async ({ page }) => {
  expect(await objects(page)).toBe(0);
  const p = await panels(page);
  expect(p.left).not.toBe('0px');
  expect(p.right).not.toBe('0px');
  expect(p.bottom).toBe('0px');
  await expect(page.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
  await expect(page.getByText(HINT)).toBeVisible();

  // The hint does not take the pointer: the drag lands on the canvas.
  await page.keyboard.press('KeyR');
  const [x0, y0] = await at(page, 200, 200), [x1, y1] = await at(page, 600, 500);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 6 });
  await page.mouse.up();
  expect(await objects(page)).toBe(1);
  await expect(page.getByText(HINT)).toBeHidden();
  // Undo brings the empty artboard, and the hint, back.
  await page.keyboard.press('Control+KeyZ');
  await expect(page.getByText(HINT)).toBeVisible();
});

test('"Start from an example" opens the preset picker; choosing one fills the artboard', async ({ page }) => {
  await page.getByRole('button', { name: 'Start from an example' }).click();
  const picker = page.getByRole('dialog', { name: 'Add layer' });
  await expect(picker).toBeVisible();
  const card = picker.getByRole('option', { name: /^Flow lines\./ });
  await card.click();
  await card.press('Enter');
  await expect(picker).toBeHidden();
  await expect.poll(() => objects(page)).toBe(1);
  await expect(page.getByText(HINT)).toBeHidden();
});

test('? shows every shortcut by section; Esc closes it', async ({ page }) => {
  await page.locator('.canvas-host').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Shift+Slash');
  const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(sheet).toBeVisible();
  const edit = sheet.getByRole('region', { name: 'Edit' });
  await expect(edit.getByText('Adjust last action', { exact: true })).toBeVisible();
  await expect(sheet.getByRole('region', { name: 'Tools' }).getByText('Rectangle tool', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('every registered command is found by its name in Ctrl+K', async ({ page }) => {
  test.setTimeout(120_000);
  const labels = await page.evaluate(() => [...new Set(window.__gac.commands.registry.list().map(c => c.label))]);
  expect(labels.length).toBeGreaterThan(40);
  await page.keyboard.press('Control+KeyK');
  const search = page.locator('.command-search input');
  await expect(search).toBeFocused();
  const missing: string[] = [];
  for (const label of labels) {
    await search.fill(label);
    const row = page.locator('.command-search__label').getByText(label, { exact: true });
    if (!(await row.first().isVisible())) missing.push(label);
  }
  expect(missing).toEqual([]);
});

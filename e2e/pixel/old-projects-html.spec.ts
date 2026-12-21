import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import '../gac';
import { rgbaOf } from '../helpers';

// Old projects, the web page export: the rest of the Phase 1 old-project gate is the vitest spec
// tests/golden/old-projects.browser.test.ts. Each fixture's page, opened paused (#paused shows
// document frame 0) at the golden size, must screenshot exactly as it did before Phase 1. Its bytes
// cannot be compared: step 1.11 changes the scripts the page inlines on purpose.
// GAC_UPDATE_GOLDENS=1 adds a missing golden; it never rewrites one that exists.

const DIR = 'tests/fixtures/projects';
const UPDATE = process.env.GAC_UPDATE_GOLDENS === '1';
const LONG_SIDE = 540;
const names = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) as string[];
const approved = JSON.parse(readFileSync(`${DIR}/approved-differences.json`, 'utf8')) as Array<{ fixture: string; format?: string }>;

interface Saved {
  artboard?: 'auto' | { width: number; height: number };
  layers: Array<{ code?: string; file?: string }>;
}

/** The fixture as `openProject` takes it: a folder save gets the code files it has put inline. */
function fixture(name: string): Saved {
  if (!name.startsWith('folder-')) return JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')) as Saved;
  const raw = JSON.parse(readFileSync(`${DIR}/${name}/project.json`, 'utf8')) as Saved;
  raw.layers = raw.layers.map(l => (l.file && existsSync(`${DIR}/${name}/${l.file}`) ? { ...l, code: readFileSync(`${DIR}/${name}/${l.file}`, 'utf8') } : l));
  return raw;
}

function sizeOf(raw: Saved): { width: number; height: number } {
  const a = raw.artboard && raw.artboard !== 'auto' ? raw.artboard : { width: 1080, height: 1080 };
  const k = LONG_SIDE / Math.max(a.width, a.height);
  return { width: Math.round(a.width * k), height: Math.round(a.height * k) };
}

async function pagePicture(page: Page, html: string, size: { width: number; height: number }): Promise<Buffer> {
  const exported = await page.context().newPage();
  await exported.setViewportSize(size); // the stage at scale 1
  await exported.route('http://export.test/', r => r.fulfill({ body: html, contentType: 'text/html' }));
  await exported.goto('http://export.test/#paused');
  await exported.waitForFunction(() => [...document.querySelectorAll('iframe')].every(f => (f.contentWindow as unknown as { __ready?: unknown })?.__ready));
  await exported.waitForTimeout(1000);
  const shot = await exported.locator('#stage').screenshot();
  await exported.close();
  return shot;
}

test.describe('old projects: the web page export looks as before', () => {
  test('has all 36 fixtures', () => expect(names).toHaveLength(36));
  for (const name of names) {
    test(name, async ({ page }) => {
      // Not test.skip: the pixel project's reporter fails any skipped test.
      if (approved.some(a => a.fixture === name && a.format === 'html')) return;
      const raw = fixture(name);
      const size = sizeOf(raw);
      await page.goto('/');
      await page.waitForFunction(() => !!window.__gac?.openProject);
      await page.evaluate(r => window.__gac.openProject(r), raw);
      const html = await page.evaluate(([w, h]) => (window as unknown as { __gac: { exportHtml(w: number, h: number): Promise<string> } }).__gac.exportHtml(w, h), [size.width, size.height] as const);
      const shot = await pagePicture(page, html, size);
      const file = `${DIR}/golden/${name}.html.png`;
      if (!existsSync(file)) {
        expect(UPDATE, `no golden for ${name}: run with GAC_UPDATE_GOLDENS=1 on the pre-Phase-1 code`).toBe(true);
        writeFileSync(file, shot);
        return;
      }
      // A PNG's IHDR holds its width and height (bytes 16–23); rgbaOf would scale a wrong size silently.
      const dims = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];
      expect(dims(shot)).toEqual(dims(readFileSync(file)));
      const png = (b: Buffer) => rgbaOf(page, `data:image/png;base64,${b.toString('base64')}`, size.width, size.height);
      const now = await png(shot), golden = await png(readFileSync(file));
      expect(pixelmatch(now, golden, undefined, size.width, size.height, { threshold: 0, includeAA: true }), `${name} web page`).toBe(0);
    });
  }
});

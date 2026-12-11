import { expect, test } from '@playwright/test';

test('the licence page lists every shipped package with its licence', async ({ page }) => {
  await page.goto('/');
  const [tab] = await Promise.all([page.waitForEvent('popup'), page.getByRole('link', { name: 'Licences' }).click()]);
  await tab.waitForLoadState();
  await expect(tab).toHaveTitle(/Licences/);
  const p5 = tab.locator('li', { has: tab.getByRole('heading', { name: /^p5\.js 2/ }) });
  await expect(p5).toContainText('LGPL-2.1');
  await expect(p5).toContainText('unmodified');
  await expect(tab.locator('li', { hasText: 'Mediabunny' })).toContainText('MPL-2.0');
});

// Break-ui: 200 entries, a 50 KB licence text and very long names stay inside a 320 px window.
test('the licence page survives worst-case content at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/licences.html');
  await page.evaluate(() => {
    const list = document.querySelector('ul')!;
    const first = list.querySelector('li')!;
    for (let i = 0; i < 200; i++) {
      const li = first.cloneNode(true) as HTMLElement;
      li.querySelector('h2 a')!.textContent = i % 2 ? 'an-extremely-long-package-name-without-any-break-opportunity-at-all-'.repeat(3) : 'مكتبة الرسم 🎨 بالكود';
      list.append(li);
    }
    const pre = list.querySelector('pre')!;
    pre.textContent = ('Permission is hereby granted, free of charge, '.repeat(20) + 'x'.repeat(400) + '\n').repeat(50);
    pre.closest('details')!.open = true;
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: 'test-results/licences-320.png' });
});

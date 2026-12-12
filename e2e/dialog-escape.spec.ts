import { expect, test } from '@playwright/test';
import { openStarter } from './helpers';

// Opened right after a key press, a dialog's focused close button once showed its tooltip, and the
// first Escape closed the tooltip instead of the dialog.
test('one Escape closes a dialog, every time', async ({ page }) => {
  await openStarter(page);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

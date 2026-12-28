import { expect, test } from '@playwright/test';
import { playToResult, useSettings, watchForErrors } from './helpers';

test('two people on one device can finish a blitz match', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watchForErrors(page);
  await useSettings(page);
  await page.goto('/play/local');
  await page.getByRole('radio', { name: /blitz/i }).first().click();
  await page.getByTestId('start-match').click();
  await expect(page).toHaveURL(/\/match$/);
  await playToResult([page], 100_000);
  expect(problems).toEqual([]);
});

test('the game can be played with the keyboard alone', async ({ page }) => {
  await useSettings(page, { autoMove: false });
  await page.goto('/play/solo');
  await page.getByRole('radio', { name: /blitz/i }).first().click();
  await page.getByTestId('start-match').click();
  await expect(page.getByTestId('roll-dice')).toBeEnabled();
  await page.keyboard.press('Space');
  await expect(page.locator('button[data-testid^="token-0-"][data-movable="true"]').first()).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.locator('[data-testid="token-0-0"]')).not.toHaveAttribute('data-steps', '0');
});

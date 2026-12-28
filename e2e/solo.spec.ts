import { expect, test } from '@playwright/test';
import { playToResult, useSettings, watchForErrors } from './helpers';

test('a full match against the computer reaches a result and pays verified rewards', async ({ page }) => {
  test.setTimeout(150_000);
  const problems = watchForErrors(page);
  await useSettings(page);
  await page.goto('/play/solo');
  await page.getByRole('radio', { name: /^2/ }).first().click();
  await page.getByRole('radio', { name: /blitz/i }).first().click();
  await page.getByTestId('start-match').click();
  await expect(page).toHaveURL(/\/match$/);
  await playToResult([page], 130_000);
  await expect(page.getByTestId('result-screen')).toBeVisible();
  await page.getByTestId('verify-dice').click();
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(/All \d+ rolls check out/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByTestId('rematch-button').click();
  await expect(page).toHaveURL(/\/match$/);
  expect(problems).toEqual([]);
});

test('an unfinished match survives a reload', async ({ page }) => {
  await useSettings(page);
  await page.goto('/play/solo');
  await page.getByTestId('start-match').click();
  await expect(page.getByTestId('roll-dice')).toBeEnabled();
  await page.getByTestId('roll-dice').click();
  await page.waitForTimeout(400);
  await page.goto('/');
  await page.getByRole('button', { name: /continue/i }).first().click();
  await expect(page).toHaveURL(/\/match$/);
  await expect(page.locator('[data-testid^="token-0-"][data-steps]')).toHaveCount(4);
});

test('leaving asks first', async ({ page }) => {
  await useSettings(page);
  await page.goto('/play/solo');
  await page.getByTestId('start-match').click();
  await page.getByTestId('menu-button').click();
  await page.getByTestId('leave-match').click();
  await page.getByTestId('confirm-leave').click();
  await expect(page).not.toHaveURL(/\/match$/);
});

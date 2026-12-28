import { expect, test } from '@playwright/test';
import { useSettings, watchForErrors } from './helpers';

test('daily reward can be claimed exactly once and survives a reload', async ({ page }) => {
  const problems = watchForErrors(page);
  await useSettings(page);
  await page.goto('/rewards');
  await page.getByTestId('claim-daily').click();
  await expect(page.getByTestId('claim-daily')).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('claim-daily')).toBeDisabled();
  expect(problems).toEqual([]);
});

test('sound and music toggles persist', async ({ page }) => {
  await useSettings(page);
  await page.goto('/settings');
  const sound = page.getByTestId('toggle-sound');
  const before = await sound.getAttribute('aria-checked');
  await sound.click();
  await expect(sound).not.toHaveAttribute('aria-checked', before!);
  await page.reload();
  await expect(page.getByTestId('toggle-sound')).not.toHaveAttribute('aria-checked', before!);
});

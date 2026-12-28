import { expect, test } from '@playwright/test';
import { expectNoOverflow, useSettings, watchForErrors } from './helpers';

const ROUTES = ['/', '/play', '/play/solo', '/play/local', '/online', '/profile', '/shop', '/rewards', '/leaderboard', '/settings', '/how-to-play', '/definitely-not-a-page'];

for (const route of ROUTES) {
  test(`${route} renders without errors or horizontal overflow`, async ({ page }) => {
    const problems = watchForErrors(page);
    await useSettings(page);
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#root')).not.toBeEmpty();
    await expectNoOverflow(page);
    expect(problems).toEqual([]);
  });
}

for (const [width, height] of [[360, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [844, 390]] as const) {
  test(`the game fits ${width}x${height} without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await useSettings(page);
    await page.goto('/play/solo');
    await page.getByTestId('start-match').click();
    const dice = page.getByTestId('roll-dice');
    await expect(dice).toBeVisible();
    await expectNoOverflow(page);
    const scroll = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    expect(scroll).toBeLessThanOrEqual(1);
    const box = (await dice.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
  });
}

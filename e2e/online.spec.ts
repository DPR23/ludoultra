import { expect, test, type Browser, type Page } from '@playwright/test';
import { act, playToResult, useSettings, watchForErrors } from './helpers';

async function player(browser: Browser): Promise<{ page: Page; problems: string[] }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await useSettings(page);
  return { page, problems: watchForErrors(page) };
}

async function createRoom(page: Page): Promise<string> {
  await page.goto('/online');
  await page.getByTestId('create-room').click();
  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}$/);
  return page.url().split('/').pop()!;
}

async function startTwoPlayerRoom(browser: Browser) {
  const [host, guest] = await Promise.all([player(browser), player(browser)]);
  const code = await createRoom(host.page);
  await host.page.getByRole('radio', { name: /^2/ }).first().click();
  await host.page.getByRole('radio', { name: /blitz/i }).first().click();
  await guest.page.goto(`/room/${code}`);
  await guest.page.getByTestId('ready-button').click();
  await expect(host.page.getByTestId('start-room')).toBeEnabled();
  await host.page.getByTestId('start-room').click();
  await expect(host.page).toHaveURL(/\/match$/);
  await expect(guest.page).toHaveURL(/\/match$/);
  return { host, guest, code };
}

/** Compares token squares on both screens once each has stopped animating. */
async function board(page: Page): Promise<string> {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid^="token-"][data-steps]')]
    .map((t) => `${t.dataset.testid}@${t.dataset.steps}`).sort().join(' '));
}

test('two people play a private room to the end and see the same board', async ({ browser }) => {
  test.setTimeout(200_000);
  const { host, guest } = await startTwoPlayerRoom(browser);
  for (let i = 0; i < 40; i++) { await Promise.all([act(host.page), act(guest.page)]); await host.page.waitForTimeout(100); }
  await expect.poll(async () => (await board(host.page)) === (await board(guest.page)), { timeout: 15_000 }).toBe(true);
  await playToResult([host.page, guest.page], 160_000);
  expect(host.problems).toEqual([]);
  expect(guest.problems).toEqual([]);
});

test('a player who reloads lands back in the running match', async ({ browser }) => {
  const { host, guest } = await startTwoPlayerRoom(browser);
  await guest.page.reload();
  await expect(guest.page).toHaveURL(/\/match$/);
  await expect(guest.page.locator('[data-testid^="token-"][data-steps]')).toHaveCount(8);
  await expect(host.page.locator('[data-testid^="token-"][data-steps]')).toHaveCount(8);
});

test('matchmaking fills with bots when nobody else is waiting', async ({ page }) => {
  await useSettings(page);
  await page.goto('/online');
  await page.getByTestId('quick-match').click();
  await expect(page).toHaveURL(/\/match$/, { timeout: 15_000 });
  await expect(page.locator('[data-testid^="token-"][data-steps]').first()).toBeVisible();
});

test('a wrong room code gives a clear message', async ({ page }) => {
  await useSettings(page);
  await page.goto('/room/ZZZZZZ');
  await expect(page.getByText(/not found|no longer|doesn.t exist|closed/i).first()).toBeVisible();
});

test('a third person can watch a running match but not touch it', async ({ browser }) => {
  const { host, code } = await startTwoPlayerRoom(browser);
  const { page: watcher, problems } = await player(browser);
  await watcher.goto(`/room/${code}`);
  await watcher.getByRole('button', { name: /watch/i }).first().click();
  await expect(watcher).toHaveURL(/\/match$/);
  await expect(watcher.locator('[data-testid^="token-"][data-steps]')).toHaveCount(8);
  await expect(watcher.locator('button[data-testid="roll-dice"]:not(:disabled)')).toHaveCount(0);
  for (let i = 0; i < 15; i++) { await act(host.page); await host.page.waitForTimeout(120); }
  await expect(watcher.locator('button[data-movable="true"]')).toHaveCount(0);
  expect(problems.filter((p) => !p.includes('409'))).toEqual([]);
});

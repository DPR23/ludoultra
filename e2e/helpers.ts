import { expect, type Page } from '@playwright/test';

/** Fails the test on any console error, page error or failed same-origin request. */
export function watchForErrors(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  return problems;
}

export async function useSettings(page: Page, patch: Record<string, unknown> = {}): Promise<void> {
  const state = { music: false, musicVolume: 0.4, sound: false, soundVolume: 0.8, haptics: false, motion: 'reduced', speed: 'fast', autoMove: true, colorAssist: false, ...patch };
  await page.addInitScript((s) => {
    if (!localStorage.getItem('ludo-ultra:settings')) localStorage.setItem('ludo-ultra:settings', JSON.stringify({ state: s, version: 1 }));
  }, state);
}

/** Does whatever the game currently asks of this page: roll, or move the first movable token. */
export async function act(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const roll = document.querySelector<HTMLButtonElement>('button[data-testid="roll-dice"]:not(:disabled)');
    if (roll) { roll.click(); return true; }
    const token = document.querySelector<HTMLButtonElement>('button[data-movable="true"]:not(:disabled)');
    if (token) { token.click(); return true; }
    return false;
  });
}

export async function playToResult(pages: Page[], timeoutMs: number): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const done = await Promise.all(pages.map((p) => p.getByTestId('result-screen').isVisible()));
    if (done.every(Boolean)) return;
    await Promise.all(pages.map((p, i) => (done[i] ? null : act(p).catch(() => false))));
    await pages[0]!.waitForTimeout(60);
  }
  throw new Error('match did not finish in time');
}

export async function expectNoOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(0);
}

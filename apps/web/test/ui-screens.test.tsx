import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { useMatch } from '../src/match/store';
import { useOnline } from '../src/net/online';
import { createDeviceBackend } from '../src/profile/deviceBackend';
import { useProfile } from '../src/profile/store';
import { DEFAULT_SETTINGS, useSettings } from '../src/stores/settings';

class NoopObserver { observe() {} unobserve() {} disconnect() {} }

/** Opens a route with a fresh offline profile, as if the server did not exist. */
async function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(async () => {
  vi.stubGlobal('ResizeObserver', NoopObserver);
  vi.stubGlobal('scrollTo', () => {});
  Element.prototype.scrollIntoView = () => {};
  localStorage.clear();
  const backend = createDeviceBackend();
  useProfile.setState({ status: 'ready', source: 'device', backend, profile: await backend.load(), init: async () => {} });
  useOnline.setState({ status: 'unavailable', room: null, matchmaking: { status: 'idle' }, connect: async () => false });
  useMatch.getState().clear();
  useMatch.setState({ saved: null });
  useSettings.setState({ ...DEFAULT_SETTINGS, motion: 'reduced', music: false, sound: false });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('routes', () => {
  it.each([
    ['/', 'Ludo Ultra'], ['/play', 'Play'], ['/play/solo', 'Vs computer'], ['/play/local', 'Pass and play'], ['/online', 'Play online'], ['/profile', 'Profile'], ['/shop', 'Shop'],
    ['/rewards', 'Rewards'], ['/leaderboard', 'Leaderboard'], ['/settings', 'Settings'], ['/how-to-play', 'How to play'], ['/nowhere', 'This square is off the board'],
  ])('%s renders', async (path, heading) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await open(path);
    if (path === '/') expect(await screen.findByRole('img', { name: heading })).toBeTruthy();
    else expect(await screen.findByRole('heading', { level: 1, name: heading }, { timeout: 5000 })).toBeTruthy();
    expect(errors.mock.calls.filter(([m]) => !String(m).includes('Not implemented'))).toEqual([]);
    errors.mockRestore();
  });

  it('sends /match and /result somewhere useful when no match is running', async () => {
    const a = await open('/match');
    await waitFor(() => expect(a.state.location.pathname).toBe('/play'));
    cleanup();
    const b = await open('/result');
    await waitFor(() => expect(b.state.location.pathname).toBe('/'));
  });
});

describe('offline profile', () => {
  it('claims the daily reward once', async () => {
    await open('/rewards');
    const claim = await screen.findByTestId('claim-daily');
    const before = useProfile.getState().profile!.coins;
    fireEvent.click(claim);
    await waitFor(() => expect((screen.getByTestId('claim-daily') as HTMLButtonElement).disabled).toBe(true));
    expect(useProfile.getState().profile!.coins).toBeGreaterThan(before);
  });
  it('buys an avatar after asking, and refuses what is too expensive', async () => {
    const before = useProfile.getState().profile!.coins;
    await open('/shop');
    fireEvent.click(await screen.findByRole('tab', { name: 'Avatars' }));
    fireEvent.click(screen.getByRole('button', { name: /^Monkey/ }));
    fireEvent.click(screen.getByRole('button', { name: '300' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Buy and use' }));
    await waitFor(() => expect(useProfile.getState().profile!.loadout.avatar).toBe('monkey'));
    expect(useProfile.getState().profile!.coins).toBe(before - 300);
    fireEvent.click(screen.getByRole('button', { name: /^Parrot/ }));
    expect((screen.getByRole('button', { name: '500' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(`${500 - (before - 300)} coins short`)).toBeTruthy();
  });
  it('explains why there are no global ranks', async () => {
    await open('/leaderboard');
    expect(await screen.findByText('Ranks need the game server')).toBeTruthy();
  });
});

describe('setup', () => {
  it('pass and play needs two players', async () => {
    await open('/play/local');
    const start = await screen.findByTestId('start-match') as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    const yellow = screen.getByRole('radiogroup', { name: 'Yellow seat' });
    fireEvent.click([...yellow.querySelectorAll('button')].find((b) => b.textContent === 'Off')!);
    expect(start.disabled).toBe(true);
    expect(screen.getByText('Add at least one more player.')).toBeTruthy();
  });
  it('starts a match and asks before leaving it', async () => {
    const router = await open('/play/local');
    fireEvent.click(await screen.findByTestId('start-match'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/match'));
    fireEvent.click(await screen.findByTestId('menu-button'));
    fireEvent.click(screen.getByTestId('leave-match'));
    fireEvent.click(await screen.findByTestId('confirm-leave'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(useMatch.getState().controller).toBeNull());
    expect(await screen.findByRole('button', { name: /^Continue match/ })).toBeTruthy();
  });
  it('browser back is held until confirmed', async () => {
    const router = await open('/play/local');
    fireEvent.click(await screen.findByTestId('start-match'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/match'));
    await act(async () => { await router.navigate(-1); });
    expect(router.state.location.pathname).toBe('/match');
    fireEvent.click(await screen.findByRole('button', { name: 'Keep playing' }));
    expect(router.state.location.pathname).toBe('/match');
  });
});

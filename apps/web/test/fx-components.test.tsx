import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { SeatInfo } from '@ludo/shared';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedNumber, Confetti, Dice, DiceFace, EmoteArt, LoadingScreen, ReactionBubble, RewardReveal, ScreenTransition, TokenLayer, usePresentation } from '../src/fx';
import type { DisplayToken, Presentation } from '../src/fx';
import { DemoController } from '../src/fx/dev/DemoController';
import type { MatchController } from '../src/match/types';
import { DEFAULT_SETTINGS, useSettings } from '../src/stores/settings';
import { current, startApp } from './match-support';
import { useMatch } from '../src/match/store';
import { useProfile } from '../src/profile/store';

beforeEach(() => { vi.useFakeTimers(); useSettings.setState({ ...DEFAULT_SETTINGS, autoMove: false }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** `die={false}` leaves out the only part that needs a frame loop: whole matches run much faster in jsdom. */
function Table({ controller, onView, die = true }: { controller: MatchController; onView?: (v: Presentation) => void; die?: boolean }) {
  const { snapshot, view } = usePresentation(controller);
  onView?.(view);
  return (
    <>
      <div style={{ position: 'relative' }}><TokenLayer view={view} seats={snapshot.seats} interactive onSelect={view.select} /></div>
      {die && <Dice value={view.die.value} rolling={view.die.rolling} skin="classic" size={84} onRoll={view.roll} disabled={!view.canRoll} />}
      <output>{view.callout?.text}</output>
    </>
  );
}
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const tokenOf = (seat: number, id: number) => screen.getByTestId(`token-${seat}-${id}`);

describe('a turn on screen', () => {
  it('goes from the die to the token and on to the next player, under StrictMode', () => {
    const controller = new DemoController({ controllable: [0], mySeat: 0, tokens: { 0: [3, 9, -1, -1] }, dice: [4] });
    render(<StrictMode><Table controller={controller} /></StrictMode>);
    const die = screen.getByTestId('roll-dice') as HTMLButtonElement;
    expect(die.tagName).toBe('BUTTON');
    expect(die.disabled).toBe(false);
    expect(document.querySelectorAll('[data-testid^="token-"][data-steps]')).toHaveLength(16);
    fireEvent.click(die);
    expect(die.disabled).toBe(true);
    fireEvent.click(die);
    expect(controller.log.steps).toHaveLength(1);
    pass(1000);

    const movable = [...document.querySelectorAll<HTMLButtonElement>('[data-movable="true"]')];
    expect(movable.map((m) => m.dataset.testid)).toEqual(['token-0-0', 'token-0-1']);
    expect(movable.every((m) => m.tagName === 'BUTTON' && !m.disabled)).toBe(true);
    expect(tokenOf(0, 1).getAttribute('aria-label')).toContain('Move 4 squares');
    expect((tokenOf(0, 2) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(tokenOf(0, 1));
    pass(150);
    expect(tokenOf(0, 1).dataset.steps).toBe('11');
    pass(5 * 150 + 250);
    expect(tokenOf(0, 1).dataset.steps).toBe('13');
    expect(document.querySelector('[data-movable="true"]')).toBe(null);
    expect(controller.log.presented.slice(0, 2)).toEqual([1, 2]);
  });

  it('previews the path of the token under the pointer or focus and hides it again', () => {
    const controller = new DemoController({ controllable: [0], tokens: { 0: [3, 9, -1, -1], 1: [46, -1, -1, -1] } });
    render(<Table controller={controller} />);
    act(() => { controller.play({ type: 'ROLL', seat: 0, value: 4 }); });
    pass(1000);
    expect(screen.queryByTestId('move-preview')).toBe(null);
    fireEvent.pointerEnter(tokenOf(0, 0));
    expect(screen.getByTestId('move-preview').querySelectorAll('.fx-cross')).toHaveLength(1);
    expect(tokenOf(0, 0).getAttribute('aria-label')).toContain('captures Green');
    fireEvent.pointerLeave(tokenOf(0, 0));
    expect(screen.queryByTestId('move-preview')).toBe(null);
    act(() => tokenOf(0, 1).focus());
    expect(screen.getByTestId('move-preview').querySelectorAll('.fx-cross')).toHaveLength(0);
  });

  it('draws a Fortress wall for a standing pair and takes it down when one token takes off', () => {
    const controller = new DemoController({ rules: 'fortress', controllable: [0], tokens: { 0: [3, 3, -1, -1], 1: [5, 5, -1, -1] } });
    render(<Table controller={controller} />);
    expect(screen.getByTestId('wall-0-3')).toBeTruthy();
    expect(screen.getByTestId('wall-1-18')).toBeTruthy();
    act(() => { controller.play({ type: 'ROLL', seat: 0, value: 2 }); });
    pass(1000);
    expect(screen.getByTestId('wall-0-3')).toBeTruthy();
    fireEvent.click(tokenOf(0, 0));
    expect(screen.queryByTestId('wall-0-3')).toBe(null);
    cleanup();
    render(<Table controller={new DemoController({ rules: 'classic', tokens: { 0: [3, 3, -1, -1] } })} />);
    expect(document.querySelector('.fx-wall')).toBe(null);
  });

  it('works from a plain Presentation, without the extras of usePresentation', () => {
    const tokens: DisplayToken[] = [{ seat: 0, token: 0, steps: 4, movable: true }, { seat: 2, token: 3, steps: -1, movable: false }];
    const seats = [0, 2].map((seat) => ({ seat, tokenSkin: 'classic' }) as SeatInfo);
    const view: Presentation = { busy: false, tokens, die: { seat: 0, value: 3, rolling: false }, activeSeat: 0, canRoll: false, mustMove: true, callout: null, homeCount: { 0: 0, 1: 0, 2: 0, 3: 0 }, finished: false, roll() {}, select() {} };
    const onSelect = vi.fn();
    const { rerender } = render(<TokenLayer view={view} seats={seats} interactive onSelect={onSelect} />);
    fireEvent.click(tokenOf(0, 0));
    expect(onSelect).toHaveBeenCalledWith(0);
    rerender(<TokenLayer view={view} seats={seats} interactive={false} onSelect={onSelect} />);
    fireEvent.click(tokenOf(0, 0));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('against the real local controller', () => {
  /** Plays a four-player blitz with a fixed seed. Returns what the screen went through after the human was done. */
  async function playBlitz(seed: string) {
    await startApp();
    useSettings.setState({ autoMove: false, speed: 'fast' });
    vi.spyOn(useProfile.getState().backend!, 'beginSolo').mockResolvedValue({ matchId: seed, seed });
    await act(() => useMatch.getState().startSolo({ playerCount: 4, rules: 'blitz', difficulty: 'easy' }));
    const controller = current();
    const steps: number[] = [];
    controller.onStep((s) => steps.push(s.seq));
    const seen: Presentation[] = [];
    const { unmount } = render(<Table controller={controller} die={false} onView={(v) => { if (v !== seen.at(-1)) seen.push(v); }} />);
    const now = () => seen.at(-1)!;
    let doneAt: number | null = null;
    for (let i = 0; i < 8000 && !now().finished; i++) {
      await act(() => vi.advanceTimersByTimeAsync(250));
      if (now().canRoll) act(() => now().roll());
      const option = now().tokens.find((t) => t.movable);
      if (option) act(() => now().select(option.token));
      const { state } = controller.getSnapshot();
      if (doneAt === null && state.phase !== 'over' && state.players.find((p) => p.seat === 0)!.status === 'finished') doneAt = seen.length;
    }
    const { state } = controller.getSnapshot();
    const rush = doneAt === null ? null : seen.slice(doneAt);
    unmount();
    return { state, last: now(), rush, steps };
  }

  it('glides calmly while the bots race for the last places, then shows the deciding move', async () => {
    const { state, last, rush, steps } = await playBlitz('blitz-8');
    expect(last.finished).toBe(true);
    expect(state.phase).toBe('over');
    expect(last.tokens.map((t) => t.steps)).toEqual(state.players.flatMap((p) => [...p.tokens]));
    expect(rush).not.toBe(null);
    const flips = rush!.filter((v, i) => i > 0 && v.activeSeat !== rush![i - 1]!.activeSeat).length;
    const rolls = rush!.filter((v, i) => i > 0 && v.die.rolling && !rush![i - 1]!.die.rolling).length;
    expect({ calm: flips <= 4 && rolls <= 4, flips, rolls, steps: steps.length }).toMatchObject({ calm: true });
  }, 20_000);
});

describe('small pieces', () => {
  it('DiceFace and EmoteArt render for every id', () => {
    for (const skin of ['classic', 'ruby', 'marigold', 'glacier', 'marble', 'midnight', 'holi', 'royal'] as const) {
      const { container, unmount } = render(<DiceFace value={5} skin={skin} size={48} />);
      expect(container.querySelectorAll('circle').length).toBeGreaterThanOrEqual(5);
      unmount();
    }
    for (const id of ['laugh', 'cool', 'cry', 'angry', 'love', 'shock', 'clap', 'sleepy'] as const) {
      const { container, unmount } = render(<EmoteArt reaction={id} size={48} />);
      expect(container.querySelector('svg')).toBeTruthy();
      unmount();
    }
    render(<ReactionBubble reaction="nice-move" seat={1} side="top" />);
    expect(screen.getByRole('status').textContent).toBe('Nice move');
  });

  it('gives every gradient its own id, across dice and faces', () => {
    const { container } = render(<><Dice value={1} rolling={false} skin="marble" size={80} /><Dice value={2} rolling={false} skin="ruby" size={80} /><DiceFace value={2} skin="royal" size={40} /><DiceFace value={1} skin="holi" size={40} /></>);
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.length).toBeGreaterThan(50);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows one screen at a time and tells back from forward', () => {
    const { rerender, container } = render(<ScreenTransition routeKey="/"><button>home</button></ScreenTransition>);
    rerender(<ScreenTransition routeKey="/shop"><button>shop</button></ScreenTransition>);
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['shop']);
    rerender(<ScreenTransition routeKey="/"><button>home</button></ScreenTransition>);
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['home']);
  });

  it('counts to the new number and starts at the right one', () => {
    const { container, rerender } = render(<AnimatedNumber value={1500} />);
    expect(container.textContent).toBe('1,500');
    rerender(<AnimatedNumber value={1750} />);
    pass(300);
    const halfway = Number(container.textContent!.replace(',', ''));
    expect(halfway).toBeGreaterThan(1500);
    expect(halfway).toBeLessThan(1750);
    pass(1000);
    expect(container.textContent).toBe('1,750');
  });

  it('reveals rewards step by step and ends complete', () => {
    useProfile.setState({ profile: null });
    const done = vi.fn();
    const rewards = { coins: 208, xp: 160, levelBefore: 1, levelAfter: 2, unlocked: ['first-win' as const], lines: [{ label: '1st place', coins: 108, xp: 110 }, { label: 'First Victory', coins: 100, xp: 50 }] };
    const { container } = render(<RewardReveal rewards={rewards} xpAfter={160} onDone={done} />);
    expect(container.querySelectorAll('[data-on]')).toHaveLength(0);
    for (let i = 0; i < 24; i++) pass(250);
    expect(done).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('+208');
    expect(container.textContent).toContain('+160');
    expect(container.textContent).toContain('Level 2 reached');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('60');
    expect(container.querySelectorAll('.fx-reward-awards [data-on]')).toHaveLength(1);
  });

  it('under reduced motion shows rewards at once and no confetti', () => {
    useSettings.setState({ motion: 'reduced' });
    const rewards = { coins: 5, xp: 7, levelBefore: 1, levelAfter: 1, unlocked: [], lines: [{ label: '2nd place', coins: 5, xp: 7 }] };
    const { container } = render(<><RewardReveal rewards={rewards} xpAfter={7} /><Confetti active /></>);
    expect(container.textContent).toContain('+5');
    expect(screen.queryByTestId('confetti')).toBe(null);
  });

  it('announces what is loading', () => {
    render(<LoadingScreen label="Setting up the board" />);
    pass(5000);
    expect(screen.getByRole('status').textContent).toContain('Setting up the board');
  });
});

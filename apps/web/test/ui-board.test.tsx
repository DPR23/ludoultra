import { RULE_PRESETS, SEAT_COLORS, TRACK, HOME_LANES, type RulePresetId } from '@ludo/engine';
import { AVATARS, BOARD_THEMES, TOKEN_SKINS, type AvatarId, type BoardThemeId, type TokenSkinId } from '@ludo/shared';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar } from '../src/components/art/Avatar';
import { TokenArt } from '../src/components/art/TokenArt';
import { BOARD_FRAME, BOARD_LIP, Board } from '../src/components/board';
import { gameLayout } from '../src/components/match/useGameLayout';
import { calloutText } from '../src/screens/Game';
import { ruleLines } from '../src/components/rulesText';

afterEach(cleanup);

describe('Board', () => {
  it('draws one tile for every track and lane square of the engine, in every theme', () => {
    for (const { id } of BOARD_THEMES) {
      const { container, unmount } = render(<Board theme={id as BoardThemeId} />);
      const tiles = [...container.querySelectorAll('use')].filter((u) => u.getAttribute('href')?.endsWith('top'));
      expect(tiles).toHaveLength(TRACK.length + HOME_LANES.flat().length);
      unmount();
    }
  });
  it('keeps the artwork untouched while its children change', () => {
    const { container, rerender } = render(<Board theme="classic"><i>1</i></Board>);
    const art = container.querySelector('svg')!, before = art.innerHTML;
    rerender(<Board theme="classic"><i>2</i></Board>);
    expect(container.querySelector('svg')).toBe(art);
    expect(art.innerHTML).toBe(before);
    expect(container.textContent).toBe('2');
  });
  it('lays its children exactly over the 15 x 15 field', () => {
    const { container } = render(<Board theme="classic"><i id="slot" /></Board>);
    const slot = container.querySelector('#slot')!.parentElement!;
    expect(parseFloat(slot.style.inset || slot.style.top)).toBeCloseTo(BOARD_FRAME * 100, 3);
  });
});

describe('artwork', () => {
  it('has every token skin in every colour, and a different assist shape per colour', () => {
    for (const s of TOKEN_SKINS) {
      const marks = SEAT_COLORS.map((color) => {
        const plain = render(<TokenArt color={color} skin={s.id as TokenSkinId} />).container.innerHTML.length;
        const { container } = render(<TokenArt color={color} skin={s.id as TokenSkinId} assist />);
        expect(container.innerHTML.length).toBeGreaterThan(plain);
        const mark = container.querySelector('svg > g:last-child > g')!.firstElementChild!;
        return `${mark.tagName}${mark.getAttribute('d') ?? ''}`;
      });
      expect(new Set(marks).size).toBe(4);
    }
  });
  it('has a drawing for each of the catalogue avatars', () => {
    const seen = AVATARS.map((a) => render(<Avatar id={a.id as AvatarId} />).container.querySelector('svg > g')!.innerHTML.replace(/_?r_?\w+_?/g, ''));
    expect(new Set(seen).size).toBe(AVATARS.length);
  });
});

describe('gameLayout', () => {
  const PADDING = { x: 12, y: 14 };
  it.each([[360, 640], [390, 844], [412, 915], [768, 1024], [820, 1180], [1024, 768], [1440, 900], [1920, 1080], [844, 390], [667, 375]])('fits %i x %i', (width, height) => {
    const w = width - PADDING.x, h = height - PADDING.y;
    const l = gameLayout(w, h);
    const board = l.board * (1 + BOARD_LIP);
    if (l.mode === 'stack') {
      expect(l.board).toBeLessThanOrEqual(w);
      const dock = l.dice * 1.24 + 16 + 5;
      expect(50 + 2 * l.seat + board + dock).toBeLessThanOrEqual(h + 1);
      expect(l.board / w).toBeGreaterThan(0.85);
    } else {
      expect(board).toBeLessThanOrEqual(h + PADDING.y);
      expect(l.board + 2 * l.side + 32).toBeLessThanOrEqual(w + 1);
    }
    expect(l.dice).toBeGreaterThanOrEqual(56);
  });
});

describe('ruleLines', () => {
  it('describes the switches the engine really uses', () => {
    for (const id of Object.keys(RULE_PRESETS) as RulePresetId[]) {
      const text = ruleLines(id).join(' ');
      expect(text.includes('wall')).toBe(RULE_PRESETS[id].blockades);
      expect(text.includes('All tokens start in the yard')).toBe(RULE_PRESETS[id].tokensOutAtStart === 0);
      expect(text.includes('Bring all four tokens home')).toBe(RULE_PRESETS[id].tokensToWin === 4);
    }
  });
});

describe('calloutText', () => {
  it('names everybody but me, once', () => {
    expect(calloutText('No moves this time', 'Asha', true)).toBe('No moves this time');
    expect(calloutText('Three sixes - turn lost', 'Bot Mira', false)).toBe('Bot Mira: three sixes - turn lost');
    expect(calloutText('No moves for Bot Mira', 'Bot Mira', false)).toBe('No moves for Bot Mira');
  });
});

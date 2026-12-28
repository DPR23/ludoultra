import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDraft } from '../src/screens/useDraft';

interface Settings { players: number; rules: string }

/** A server that answers when told to. It broadcasts the new value before it acknowledges, like the real one. */
function setup() {
  const sent: Settings[] = [];
  const answers: (() => void)[] = [];
  const send = (next: Settings) => { sent.push(next); return new Promise<void>((resolve) => { answers.push(resolve); }); };
  const view = renderHook(({ server }) => useDraft(server, send), { initialProps: { server: { players: 4, rules: 'classic' } } });
  const answer = async (broadcast?: Settings) => {
    if (broadcast) view.rerender({ server: broadcast });
    await act(async () => { answers.shift()!(); });
  };
  return { sent, view, answer };
}

describe('useDraft', () => {
  it('keeps the first of two quick changes', async () => {
    const { sent, view, answer } = setup();
    act(() => view.result.current.patch({ players: 2 }));
    act(() => view.result.current.patch({ rules: 'blitz' }));
    expect(sent).toEqual([{ players: 2, rules: 'classic' }, { players: 2, rules: 'blitz' }]);
    expect(view.result.current).toMatchObject({ value: { players: 2, rules: 'blitz' }, pending: true });
    await answer({ players: 2, rules: 'classic' });
    expect(view.result.current.value).toEqual({ players: 2, rules: 'blitz' });
    await answer({ players: 2, rules: 'blitz' });
    expect(view.result.current).toMatchObject({ value: { players: 2, rules: 'blitz' }, pending: false });
  });

  it('returns to the value of the server when a change was refused', async () => {
    const { view, answer } = setup();
    act(() => view.result.current.patch({ players: 2 }));
    await answer();
    expect(view.result.current).toMatchObject({ value: { players: 4, rules: 'classic' }, pending: false });
  });
});

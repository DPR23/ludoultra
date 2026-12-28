import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, CodeInput, ConfirmDialog, Modal, SegmentedControl, Slider, Stepper, TextField, Toggle, cleanCode } from '../src/components/ui';

afterEach(cleanup);

describe('SegmentedControl', () => {
  function Players() {
    const [v, set] = useState(4);
    return <SegmentedControl label="Players" value={v} onChange={set} options={[{ value: 2, label: '2 players' }, { value: 3, label: '3 players', disabled: true }, { value: 4, label: '4 players' }]} />;
  }
  it('is a radio group named by its visible labels', () => {
    render(<Players />);
    expect(screen.getByRole('radiogroup', { name: 'Players' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /^2/ }));
    expect(screen.getByRole('radio', { name: /^2/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /^4/ }).getAttribute('aria-checked')).toBe('false');
  });
  it('moves with the arrow keys, skips disabled options and keeps one tab stop', () => {
    render(<Players />);
    fireEvent.keyDown(screen.getByRole('radio', { name: /^4/ }), { key: 'ArrowLeft' });
    const two = screen.getByRole('radio', { name: /^2/ });
    expect(two.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(two);
    expect(screen.getAllByRole('radio').filter((r) => r.tabIndex === 0)).toEqual([two]);
  });
});

describe('form controls', () => {
  it('Toggle is a switch that reports the new state', () => {
    const on = vi.fn();
    render(<Toggle label="Sound" checked={false} onChange={on} />);
    const sw = screen.getByRole('switch', { name: 'Sound' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(on).toHaveBeenCalledWith(true);
  });
  it('Slider and Stepper are labelled and bounded', () => {
    const step = vi.fn(), slide = vi.fn();
    render(<><Slider label="Music volume" value={40} onChange={slide} /><Stepper label="Players" value={4} min={2} max={4} onChange={step} /></>);
    fireEvent.change(screen.getByRole('slider', { name: 'Music volume' }), { target: { value: '55' } });
    expect(slide).toHaveBeenCalledWith(55);
    expect((screen.getByRole('button', { name: 'Increase players' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease players' }));
    expect(step).toHaveBeenCalledWith(3);
  });
  it('TextField ties its error to the input', () => {
    render(<TextField label="Name" error="Too short" defaultValue="A" />);
    const input = screen.getByLabelText('Name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Too short');
  });
  it('a busy Button ignores further presses', () => {
    const press = vi.fn();
    const { rerender } = render(<Button onClick={press}>Buy</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Buy' }));
    rerender(<Button onClick={press} busy>Buy</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Buy' }));
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe('room codes', () => {
  it('accepts lower case, spaces, pasted links and drops look-alike characters', () => {
    expect(cleanCode('k7p q2m')).toBe('K7PQ2M');
    expect(cleanCode('https://ludo.example/room/K7PQ2M?watch=1')).toBe('K7PQ2M');
    expect(cleanCode('O0I1L')).toBe('');
    expect(cleanCode('ABCDEFGHJK')).toBe('ABCDEF');
  });
  it('submits with Enter', () => {
    const go = vi.fn(), change = vi.fn();
    render(<CodeInput value="K7PQ2M" onChange={change} onSubmit={go} />);
    const input = screen.getByTestId('join-code-input');
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(change).toHaveBeenCalledWith('ABC');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(go).toHaveBeenCalledOnce();
  });
});

describe('Modal', () => {
  function Demo() {
    const [open, set] = useState(false);
    return <><button onClick={() => set(true)}>Open</button><Modal open={open} onClose={() => set(false)} title="Menu"><button>Last</button></Modal></>;
  }
  it('traps focus, closes on Escape and gives focus back', async () => {
    render(<Demo />);
    const opener = screen.getByText('Open');
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Menu' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(opener);
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('ConfirmDialog focuses the safe choice', () => {
    const yes = vi.fn(), no = vi.fn();
    render(<ConfirmDialog open title="Leave?" body="Sure?" confirm="Leave" cancel="Stay" onConfirm={yes} onCancel={no} confirmTestId="confirm-leave" />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stay' }));
    fireEvent.click(screen.getByTestId('confirm-leave'));
    expect(yes).toHaveBeenCalledOnce();
    expect(no).not.toHaveBeenCalled();
  });
});

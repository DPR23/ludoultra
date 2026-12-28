import { describe, expect, it } from 'vitest';
import { botRandom, commitmentFor, dieAt, newSeed, seededRandom, verifyDice } from '../src';

describe('dice stream', () => {
  const seed = 'a'.repeat(64);
  const rolls = Array.from({ length: 12_000 }, (_, i) => dieAt(seed, i));

  it('is a pure function of seed and index', () => {
    expect(rolls.slice(0, 50)).toEqual(Array.from({ length: 50 }, (_, i) => dieAt(seed, i)));
    expect(rolls.slice(0, 50)).not.toEqual(Array.from({ length: 50 }, (_, i) => dieAt('b'.repeat(64), i)));
  });

  it('is fair: chi-squared over 12,000 rolls', () => {
    const counts = [1, 2, 3, 4, 5, 6].map((v) => rolls.filter((r) => r === v).length);
    const chi = counts.reduce((sum, n) => sum + (n - 2000) ** 2 / 2000, 0);
    expect(counts.reduce((a, b) => a + b)).toBe(12_000);
    expect(chi).toBeLessThan(20.5); // 5 degrees of freedom, p = 0.001
  });

  it('can be checked against the published commitment', () => {
    expect(commitmentFor('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const commitment = commitmentFor(seed);
    expect(verifyDice(seed, commitment, rolls.slice(0, 20))).toBe(true);
    expect(verifyDice(seed, commitment, [((rolls[0]! % 6) + 1) as 1, ...rolls.slice(1, 20)])).toBe(false);
    expect(verifyDice('other', commitment, rolls.slice(0, 20))).toBe(false);
  });

  it('makes fresh 256-bit seeds', () => {
    expect(newSeed()).toMatch(/^[0-9a-f]{64}$/);
    expect(newSeed()).not.toBe(newSeed());
  });
});

describe('seeded random numbers', () => {
  it('repeat for the same seed and stay in [0, 1)', () => {
    const [a, b] = [seededRandom('x'), seededRandom('x')];
    const values = Array.from({ length: 2000 }, a);
    expect(values).toEqual(Array.from({ length: 2000 }, b));
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(values.reduce((s, v) => s + v, 0) / values.length).toBeCloseTo(0.5, 1);
  });

  it('give each bot decision its own stream', () => expect(botRandom('x', 1)()).not.toBe(botRandom('x', 2)()));
});

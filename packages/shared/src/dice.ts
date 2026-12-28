import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { DieValue } from '@ludo/engine';

/**
 * Provably fair dice. Every match owns one secret 256-bit seed. The n-th roll is a pure function of
 * (seed, n), so nobody - including the server - can react to the state of the board.
 *
 * Online: the server publishes `commitment = SHA-256(seed)` before the first roll and reveals the seed
 * when the match ends, so any player can recompute every die (see `verifyDice`).
 */
export function dieAt(seed: string, index: number): DieValue {
  for (let attempt = 0; ; attempt++) {
    const digest = sha256(utf8ToBytes(`${seed}:${index}:${attempt}`));
    for (const byte of digest) {
      // 252 is the largest multiple of 6 below 256: rejecting the rest removes modulo bias.
      if (byte < 252) return ((byte % 6) + 1) as DieValue;
    }
  }
}

export function commitmentFor(seed: string): string {
  return bytesToHex(sha256(utf8ToBytes(seed)));
}

export function verifyDice(seed: string, commitment: string, rolls: readonly DieValue[]): boolean {
  return commitmentFor(seed) === commitment && rolls.every((value, i) => dieAt(seed, i) === value);
}

/** 64 hex characters from the platform CSPRNG (browser and Node 22 both provide globalThis.crypto). */
export function newSeed(): string {
  return bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

/** Small deterministic PRNG (sfc32 seeded from SHA-256) for AI tie-breaking and simulations. Returns [0, 1). */
export function seededRandom(seed: string): () => number {
  const d = new DataView(sha256(utf8ToBytes(seed)).buffer);
  let a = d.getUint32(0), b = d.getUint32(4), c = d.getUint32(8), n = d.getUint32(12);
  return () => {
    const t = (((a + b) | 0) + n) | 0;
    n = (n + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/** The random stream a bot uses for the decision at `actionCount`. Shared by client and server for replay checks. */
export function botRandom(seed: string, actionCount: number): () => number {
  return seededRandom(`${seed}:bot:${actionCount}`);
}

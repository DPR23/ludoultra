import { useSettings } from '../stores/settings';
import { buildGraph, loudness } from './graph';
import type { Graph } from './graph';
import type { MusicTrack, Sfx } from './index';
import { createPiece } from './music';
import type { Piece, Track } from './music';
import { LENGTH, RECIPES, TRIM } from './sfx';
import type { SfxOptions } from './sfx';
import { noise, prepareString } from './synth';

/** Look-ahead: a slow timer writes bars slightly before they sound; the audio clock does the exact timing. */
const TICK_MS = 250;
const AHEAD_S = 0.9;
const FADE_S = 1.4;
/** Simultaneous one-shots; more than this is mud anyway. */
const MAX_VOICES = 14;
const DUCKS: Partial<Record<Sfx, number>> = { victory: 3.6, defeat: 3, 'level-up': 1.8, unlock: 1.2 };

type ContextClass = new (options?: AudioContextOptions) => AudioContext;
function contextClass(): ContextClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: ContextClass; webkitAudioContext?: ContextClass };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface Player {
  track: Track; piece: Piece; gain: GainNode; next: number; bar: number;
  /** Strings still to be rendered; the first bar waits for them. */
  todo: (() => void)[];
}
/** One plucked string takes a few milliseconds to compute; spread out, no frame notices. */
const PREPARE_MS = 45;

/** The one live audio engine. Every public call is safe at any time and in any environment: failures mean silence. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private graph: Graph | null = null;
  private broken = false;
  private started = false;
  private wanted: MusicTrack = null;
  private player: Player | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private voices: number[] = [];
  private lastPlayed = new Map<Sfx, number>();

  init(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    const unlock = (): void => { this.guard(() => this.unlock()); };
    // Stays attached: iOS interrupts the context for calls and alarms, and the next touch must bring it back.
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(type, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.guard(() => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend().catch(() => {}); else void this.ctx.resume().catch(() => {});
    }));
    useSettings.subscribe(() => this.guard(() => this.applySettings()));
  }

  play(name: Sfx, options: SfxOptions = {}): void {
    const { sound, soundVolume } = useSettings.getState();
    if (!sound || soundVolume <= 0) return;
    this.guard(() => {
      const { ctx, graph } = this;
      if (!ctx || !graph || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      this.voices = this.voices.filter((end) => end > now);
      if (this.voices.length >= MAX_VOICES || now - (this.lastPlayed.get(name) ?? -1) < 0.02) return;
      this.lastPlayed.set(name, now);
      this.voices.push(now + LENGTH[name]);
      const out = ctx.createGain();
      out.gain.value = TRIM[name];
      out.connect(graph.sfx);
      RECIPES[name]({ ctx, out, t: now + 0.004, rand: Math.random }, options);
      const hold = DUCKS[name];
      if (hold) {
        graph.duck.gain.cancelScheduledValues(now);
        graph.duck.gain.setTargetAtTime(0.28, now, 0.06);
        graph.duck.gain.setTargetAtTime(1, now + hold, 0.7);
      }
      setTimeout(() => out.disconnect(), (LENGTH[name] + 1) * 1000);
    });
  }

  setMusic(track: MusicTrack): void {
    this.wanted = track;
    this.guard(() => this.syncMusic());
  }

  /* ---------- Internals ---------- */

  /** Audio must never take the game down with it. */
  private guard(fn: () => void): void {
    if (this.broken) return;
    try { fn(); } catch (error) {
      this.broken = true;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      console.warn('[audio] switched off:', error);
    }
  }

  private unlock(): void {
    if (!this.ctx) {
      const Context = contextClass();
      if (!Context) { this.broken = true; return; }
      this.ctx = new Context({ latencyHint: 'interactive' });
      const { soundVolume, musicVolume, music } = useSettings.getState();
      this.graph = buildGraph(this.ctx, { sfx: loudness(soundVolume), music: music ? loudness(musicVolume) : 0 });
      this.syncMusic();
    }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
  }

  private applySettings(): void {
    const { ctx, graph } = this;
    if (!ctx || !graph) return;
    const { soundVolume, musicVolume, music } = useSettings.getState();
    graph.sfxVolume.gain.setTargetAtTime(loudness(soundVolume), ctx.currentTime, 0.03);
    graph.musicVolume.gain.setTargetAtTime(music ? loudness(musicVolume) : 0, ctx.currentTime, 0.12);
    this.syncMusic();
  }

  private syncMusic(): void {
    const { ctx, graph } = this;
    if (!ctx || !graph) return;
    const track = useSettings.getState().music ? this.wanted : null;
    if ((this.player?.track ?? null) === track) return;
    const now = ctx.currentTime;
    const old = this.player;
    this.player = null;
    if (old) {
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setTargetAtTime(0, now, FADE_S / 3.5);
      setTimeout(() => old.gain.disconnect(), (FADE_S + 4) * 1000);
    }
    if (track) {
      const gain = ctx.createGain();
      gain.connect(graph.music);
      const piece = createPiece(track, Math.random);
      gain.gain.value = piece.level;
      const todo = [() => { noise(ctx); }, ...piece.strings.flatMap(([spec, notes]) => notes.map((note) => () => prepareString(ctx, spec, note)))];
      this.player = { track, piece, gain, next: 0, bar: 0, todo };
      this.prepare(this.player);
    }
    if (this.player && !this.timer) this.timer = setInterval(() => this.guard(() => this.schedule()), TICK_MS);
    if (!this.player && this.timer) { clearInterval(this.timer); this.timer = null; }
    this.schedule();
  }

  private prepare(player: Player): void {
    if (this.player !== player) return;
    const job = player.todo.shift();
    if (job) {
      job();
      setTimeout(() => this.guard(() => this.prepare(player)), PREPARE_MS);
      return;
    }
    const now = this.ctx!.currentTime;
    player.gain.gain.setValueAtTime(0, now);
    player.gain.gain.linearRampToValueAtTime(player.piece.level, now + 1);
    player.next = now + 0.1;
    this.schedule();
  }

  private schedule(): void {
    const { ctx, player } = this;
    if (!ctx || !player || player.next === 0 || ctx.state === 'closed') return;
    // After a stall, carry on from now; never try to catch up on bars that should already have sounded.
    if (player.next < ctx.currentTime) player.next = ctx.currentTime + 0.08;
    while (player.next < ctx.currentTime + AHEAD_S) {
      player.piece.write({ ctx, out: player.gain, t: player.next, rand: Math.random }, player.bar++);
      player.next += player.piece.bar;
    }
  }
}

export const engine = new AudioEngine();

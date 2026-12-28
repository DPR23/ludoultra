import { SEATS_FOR } from '@ludo/engine';
import type { Seat } from '@ludo/engine';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, levelFor } from '@ludo/shared';
import type { AvatarId, Difficulty, Profile, RoomBot, RoomSettings, RoomState } from '@ludo/shared';
import { randomInt } from 'node:crypto';
import { IntentError } from '../errors';
import { pickBot } from '../services/bots';

export interface Member {
  playerId: string;
  name: string;
  avatar: AvatarId;
  level: number;
  /** null = spectator. */
  seat: Seat | null;
  ready: boolean;
  connected: boolean;
}

/** Serialisable part of a room, stored next to a running match. */
export interface RoomData {
  code: string;
  kind: 'private' | 'quick';
  hostId: string;
  settings: RoomSettings;
  members: Member[];
  bots: RoomBot[];
}

/** 31^6 codes from a CSPRNG: about 890 million, and wrong guesses are rate limited. */
export function newRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return code;
}

export const memberFrom = (p: Profile, seat: Seat | null): Member => ({
  playerId: p.id, name: p.name, avatar: p.loadout.avatar, level: levelFor(p.xp).level, seat, ready: false, connected: true,
});

/** Who sits where, who is ready, who is in charge. Pure bookkeeping: no timers, no sockets, no database. */
export class Room {
  readonly code: string;
  readonly kind: 'private' | 'quick';
  hostId: string;
  settings: RoomSettings;
  readonly members = new Map<string, Member>();
  bots: RoomBot[];
  status: RoomState['status'] = 'lobby';
  matchId: string | null = null;
  readonly votes = new Set<string>();

  constructor(data: RoomData) {
    this.code = data.code;
    this.kind = data.kind;
    this.hostId = data.hostId;
    this.settings = data.settings;
    this.bots = data.bots.map((b) => ({ ...b }));
    for (const m of data.members) this.members.set(m.playerId, { ...m });
  }

  data(): RoomData {
    return { code: this.code, kind: this.kind, hostId: this.hostId, settings: this.settings, members: [...this.members.values()], bots: this.bots };
  }

  get seats(): readonly Seat[] { return SEATS_FOR[this.settings.playerCount]; }
  get players(): Member[] { return [...this.members.values()].filter((m) => m.seat !== null).sort((a, b) => a.seat! - b.seat!); }
  get spectatorCount(): number { return [...this.members.values()].filter((m) => m.seat === null && m.connected).length; }
  get anyoneConnected(): boolean { return [...this.members.values()].some((m) => m.connected); }

  state(): RoomState {
    return {
      code: this.code, hostId: this.hostId, settings: this.settings, seats: [...this.seats],
      members: [...this.members.values()].map((m) => ({ ...m, ready: m.ready || m.playerId === this.hostId, isHost: m.playerId === this.hostId })),
      bots: this.bots.map((b) => ({ ...b })),
      spectators: this.spectatorCount, status: this.status, matchId: this.matchId, rematchVotes: [...this.votes],
    };
  }

  freeSeat(): Seat | null {
    const taken = new Set<Seat>([...this.players.map((m) => m.seat!), ...this.bots.map((b) => b.seat)]);
    return this.seats.find((s) => !taken.has(s)) ?? null;
  }

  /** A finished room turns back into a lobby as soon as somebody prepares the next match there. */
  private reopen(): void {
    if (this.status === 'finished') this.status = 'lobby';
  }

  private assertLobby(): void {
    if (this.status === 'playing') throw new IntentError('room-in-progress', 'The match has already started.');
  }

  private assertHost(playerId: string): void {
    if (playerId !== this.hostId) throw new IntentError('not-host', 'Only the host can do that.');
  }

  join(profile: Profile, as: 'player' | 'spectator'): void {
    const present = this.members.get(profile.id);
    if (present && (present.seat !== null) === (as === 'player')) {
      present.connected = true;
      return;
    }
    if (as === 'spectator') {
      if (!this.settings.allowSpectators) throw new IntentError('spectators-off', 'This room does not allow spectators.');
      if (present) {
        this.assertLobby();
        present.seat = null;
        present.ready = false;
        this.passHostOn();
      } else this.members.set(profile.id, memberFrom(profile, null));
      return;
    }
    this.assertLobby();
    const seat = this.freeSeat();
    if (seat === null) throw new IntentError('room-full', 'This room is full.');
    this.members.set(profile.id, memberFrom(profile, seat));
    this.reopen();
    this.passHostOn();
  }

  remove(playerId: string): void {
    this.members.delete(playerId);
    this.votes.delete(playerId);
    this.passHostOn();
  }

  /** The host must be a seated, connected player whenever there is one. */
  passHostOn(evenIfAway = false): boolean {
    const host = this.members.get(this.hostId);
    if (host && host.seat !== null && (host.connected || !evenIfAway)) return false;
    const next = this.players.find((m) => m.connected) ?? (host ? undefined : this.players[0] ?? [...this.members.values()][0]);
    if (!next || next.playerId === this.hostId) return false;
    this.hostId = next.playerId;
    return true;
  }

  setReady(playerId: string, ready: boolean): void {
    this.assertLobby();
    const member = this.members.get(playerId);
    if (!member || member.seat === null) throw new IntentError('bad-request', 'Take a seat first.');
    member.ready = ready;
    this.reopen();
  }

  /**
   * Changing the rules asks everybody to confirm again. Players keep a seat whenever there is one.
   * Returns the spectators who have to go because the host no longer allows them.
   */
  configure(playerId: string, settings: RoomSettings): string[] {
    this.assertLobby();
    this.assertHost(playerId);
    const seats = SEATS_FOR[settings.playerCount];
    if (this.players.length > seats.length) throw new IntentError('bad-request', 'There are more players than seats. Remove somebody first.');
    this.settings = settings;
    this.reopen();
    const taken = new Set(this.players.map((m) => m.seat!).filter((s) => seats.includes(s)));
    for (const m of this.players) {
      m.ready = false;
      if (seats.includes(m.seat!)) continue;
      m.seat = seats.find((s) => !taken.has(s))!;
      taken.add(m.seat);
    }
    this.bots = this.bots.flatMap((b) => {
      const seat = seats.includes(b.seat) && !taken.has(b.seat) ? b.seat : seats.find((s) => !taken.has(s));
      if (seat === undefined) return [];
      taken.add(seat);
      return [{ ...b, seat }];
    });
    if (settings.allowSpectators) return [];
    const watching = [...this.members.values()].filter((m) => m.seat === null).map((m) => m.playerId);
    for (const id of watching) this.members.delete(id);
    return watching;
  }

  addBot(playerId: string, difficulty: Difficulty): void {
    this.assertLobby();
    this.assertHost(playerId);
    this.reopen();
    this.seatBot(difficulty);
  }

  seatBot(difficulty: Difficulty): void {
    const seat = this.freeSeat();
    if (seat === null) throw new IntentError('room-full', 'Every seat is taken.');
    this.bots.push({ seat, difficulty, ...pickBot([...this.players, ...this.bots]) });
  }

  /** Frees a seat. Returns the player who was removed, or null for a computer player. */
  clearSeat(playerId: string, seat: Seat): string | null {
    this.assertLobby();
    this.assertHost(playerId);
    const member = this.players.find((m) => m.seat === seat);
    if (member) {
      if (member.playerId === this.hostId) throw new IntentError('bad-request', 'You cannot remove yourself.');
      this.reopen();
      this.remove(member.playerId);
      return member.playerId;
    }
    if (!this.bots.some((b) => b.seat === seat)) throw new IntentError('bad-request', 'That seat is empty.');
    this.reopen();
    this.bots = this.bots.filter((b) => b.seat !== seat);
    return null;
  }

  assertCanStart(playerId: string): void {
    this.assertLobby();
    this.assertHost(playerId);
    if (this.freeSeat() !== null) throw new IntentError('not-ready', 'Fill the empty seats first. Computer players can take them.');
    const waiting = this.players.find((m) => m.playerId !== this.hostId && (!m.ready || !m.connected));
    if (waiting) throw new IntentError('not-ready', `${waiting.name} is not ready yet.`);
  }

  /** Everybody needs a fresh "ready" (or a rematch vote) after a match. */
  matchEnded(): void {
    this.status = 'finished';
    this.votes.clear();
    for (const m of this.members.values()) m.ready = false;
  }

  /** A rematch needs an opponent from the last match: another person who stayed, or a computer player. */
  get rematchPossible(): boolean { return this.status !== 'playing' && this.players.length + this.bots.length >= 2 && this.players.length > 0; }

  /** Somebody who joined after the match cannot vote for a rematch; being ready counts the same. */
  get rematchAgreed(): boolean {
    return this.rematchPossible && this.votes.size > 0 && this.players.every((m) => m.ready || this.votes.has(m.playerId));
  }

  vote(playerId: string): void {
    const member = this.members.get(playerId);
    if (!member || member.seat === null) throw new IntentError('bad-request', 'Only players of the last match can ask for a rematch.');
    if (!this.rematchPossible) throw new IntentError('bad-request', 'Nobody is left to play against.');
    this.votes.add(playerId);
    member.ready = true;
  }
}

import { randomUUID } from 'node:crypto';
import { SEATS_FOR } from '@ludo/engine';
import type { RulePresetId, Seat, TokenId } from '@ludo/engine';
import { levelFor, newSeed, seededRandom } from '@ludo/shared';
import type { Difficulty, MatchView, Profile, ReactionId, RoomSettings, RoomState } from '@ludo/shared';
import type { Timers } from '../config';
import type { Database } from '../db/database';
import { IntentError } from '../errors';
import type { Logger } from '../logger';
import { botLevel } from '../services/bots';
import type { PlayerService } from '../services/players';
import { settleOnlineMatch } from '../services/results';
import type { FinishedMatch, Payout } from '../services/results';
import { Match } from './match';
import type { MatchHooks, MatchSetup, SeatSetup } from './match';
import type { Outbox } from './outbox';
import { Room, memberFrom, newRoomCode } from './room';
import { SnapshotWriter } from './snapshots';

interface Table {
  room: Room;
  /** Running or just finished match. */
  match: Match | null;
  /** Profiles are being loaded for the next match. */
  starting: boolean;
  lastActivity: number;
  hostTimer?: NodeJS.Timeout;
  emptyTimer?: NodeJS.Timeout;
  /** Lobby members who dropped out and have not come back yet. */
  away: Map<string, NodeJS.Timeout>;
}

const MAX_ROOMS = 5_000;
const MAX_SPECTATORS = 50;
/** How long a result can still be fetched: by somebody who was away when the match ended... */
const MISSED_RESULT_MS = 10 * 60_000;
/** ...and by everybody else. Longer than it takes to notice a dead connection, which may have swallowed `match:over`. */
const RECENT_RESULT_MS = 45_000;
const SETTLE_ATTEMPTS = 5;

/** Every room and running match on this server, and which player belongs to which. */
export class Hub {
  private readonly tables = new Map<string, Table>();
  private readonly tableOf = new Map<string, Table>();
  /** Results of finished matches, part of the next `session` until the player moves on or time runs out. */
  private readonly results = new Map<string, { view: MatchView; until: number }>();
  private readonly settling = new Set<Promise<void>>();
  private readonly snapshots: SnapshotWriter;
  private readonly sweeper: NodeJS.Timeout;
  private closed = false;

  constructor(
    private readonly db: Database,
    private readonly players: PlayerService,
    private readonly out: Outbox,
    private readonly isOnline: (playerId: string) => boolean,
    private readonly timers: Timers,
    private readonly log: Logger,
  ) {
    this.snapshots = new SnapshotWriter(db, log);
    this.sweeper = setInterval(() => this.sweep(), Math.min(60_000, timers.idleRoomMs / 2));
    this.sweeper.unref();
  }

  get stats(): { rooms: number; matches: number } {
    return { rooms: this.tables.size, matches: [...this.tables.values()].filter((t) => t.match && !t.match.isOver).length };
  }

  /* ---------- Connections ---------- */

  /** Player is back (or here for the first time): restores whatever they were in. */
  connected(profile: Profile): { room: RoomState | null; match: MatchView | null } {
    const table = this.tableOf.get(profile.id);
    if (!table) return { room: null, match: this.recentResult(profile.id) };
    clearTimeout(table.away.get(profile.id));
    table.away.delete(profile.id);
    clearTimeout(table.emptyTimer);
    const member = table.room.members.get(profile.id)!;
    const returning = !member.connected;
    member.connected = true;
    if (profile.id === table.room.hostId) clearTimeout(table.hostTimer);
    if (returning) {
      table.match?.setConnected(profile.id, true);
      this.roomChanged(table);
      this.seatsChanged(table);
    }
    return {
      room: table.room.kind === 'private' ? table.room.state() : null,
      match: this.currentView(table, profile.id),
    };
  }

  /** The match to show somebody who just arrived. Includes the moment between the last move and the payout: `match:over` follows. */
  private currentView(table: Table, playerId: string): MatchView | null {
    return table.match && table.room.status === 'playing' ? table.match.view(playerId, table.room.spectatorCount) : this.recentResult(playerId);
  }

  private recentResult(playerId: string): MatchView | null {
    const recent = this.results.get(playerId);
    const now = Date.now();
    if (!recent || recent.until < now) return null;
    recent.until = Math.min(recent.until, now + RECENT_RESULT_MS);
    return { ...recent.view, serverNow: now };
  }

  disconnected(playerId: string): void {
    const table = this.tableOf.get(playerId);
    const member = table?.room.members.get(playerId);
    if (!table || !member || this.closed) return;
    member.connected = false;
    if (table.match && !table.match.isOver && member.seat !== null) table.match.setConnected(playerId, false);
    else this.expectBack(table, playerId, table.room.status === 'finished' ? this.timers.hostMigrateMs : this.timers.reconnectGraceMs);
    if (playerId === table.room.hostId) {
      clearTimeout(table.hostTimer);
      table.hostTimer = setTimeout(() => { if (table.room.passHostOn(true)) this.roomChanged(table); }, this.timers.hostMigrateMs);
    }
    this.roomChanged(table);
    this.seatsChanged(table);
    this.watchForEmpty(table);
  }

  private expectBack(table: Table, playerId: string, withinMs: number): void {
    clearTimeout(table.away.get(playerId));
    table.away.set(playerId, setTimeout(() => {
      table.away.delete(playerId);
      if (!table.room.members.get(playerId)?.connected) this.drop(table, playerId);
    }, withinMs));
  }

  private watchForEmpty(table: Table): void {
    clearTimeout(table.emptyTimer);
    if (table.room.anyoneConnected || (table.match && !table.match.isOver)) return;
    table.emptyTimer = setTimeout(() => { if (!table.room.anyoneConnected) this.closeTable(table, 'empty'); }, this.timers.emptyRoomMs);
  }

  /** Name, avatar or level changed: keep lobbies current. Seats of a running match stay as they started. */
  profileChanged(profile: Profile): void {
    this.out.send([profile.id], 'profile', profile);
    const table = this.tableOf.get(profile.id);
    const member = table?.room.members.get(profile.id);
    if (!table || !member) return;
    const { name, avatar, level } = memberFrom(profile, null);
    if (member.name === name && member.avatar === avatar && member.level === level) return;
    Object.assign(member, { name, avatar, level });
    this.roomChanged(table);
  }

  /* ---------- Rooms ---------- */

  /** True while the player holds a seat in a running match. */
  inMatch(playerId: string): boolean {
    return this.tableOf.get(playerId)?.match?.isPlaying(playerId) ?? false;
  }

  assertFree(playerId: string): void {
    if (this.inMatch(playerId)) throw new IntentError('already-in-match', 'Finish or leave your current match first.');
  }

  create(profile: Profile, settings: RoomSettings): RoomState {
    this.assertFree(profile.id);
    this.leave(profile.id);
    const table = this.openTable(new Room({ code: this.freeCode(), kind: 'private', hostId: profile.id, settings, members: [], bots: [] }));
    table.room.join(profile, 'player');
    this.tableOf.set(profile.id, table);
    return table.room.state();
  }

  join(profile: Profile, code: string, as: 'player' | 'spectator'): { room: RoomState; match: MatchView | null } {
    const table = this.tables.get(code);
    if (!table || table.room.kind !== 'private') throw new IntentError('room-not-found', 'There is no room with that code.');
    const current = this.tableOf.get(profile.id);
    if (current !== table) {
      this.assertFree(profile.id);
      if (as === 'spectator' && table.room.spectatorCount >= MAX_SPECTATORS) throw new IntentError('room-full', 'This room has too many spectators already.');
      table.room.join(profile, as);
      if (current) this.detach(current, profile.id);
      this.tableOf.set(profile.id, table);
    } else if (table.room.status !== 'playing') table.room.join(profile, as);
    clearTimeout(table.emptyTimer);
    this.results.delete(profile.id);
    this.roomChanged(table);
    this.seatsChanged(table);
    return { room: table.room.state(), match: this.currentView(table, profile.id) };
  }

  /** Leaves the room for good; a running match is forfeited. */
  leave(playerId: string): void {
    this.results.delete(playerId);
    const table = this.tableOf.get(playerId);
    if (table) this.detach(table, playerId);
  }

  private detach(table: Table, playerId: string): void {
    this.tableOf.delete(playerId);
    table.room.remove(playerId);
    clearTimeout(table.away.get(playerId));
    table.away.delete(playerId);
    table.match?.forfeit(playerId);
    this.afterDeparture(table);
  }

  /** Removes somebody who did not come back in time. */
  private drop(table: Table, playerId: string): void {
    if (this.tableOf.get(playerId) === table) this.detach(table, playerId);
  }

  private afterDeparture(table: Table): void {
    if (table.room.members.size === 0) {
      if (!table.match || table.match.isOver) this.closeTable(table, 'empty');
      return;
    }
    this.roomChanged(table);
    this.seatsChanged(table);
    this.watchForEmpty(table);
    this.maybeRematch(table);
  }

  private tableFor(playerId: string): Table {
    const table = this.tableOf.get(playerId);
    if (!table) throw new IntentError('not-in-room', 'You are not in a room.');
    return table;
  }

  setReady(playerId: string, ready: boolean): void {
    const table = this.tableFor(playerId);
    table.room.setReady(playerId, ready);
    this.results.delete(playerId);
    this.roomChanged(table);
  }

  configure(playerId: string, settings: RoomSettings): void {
    const table = this.tableFor(playerId);
    const removed = table.room.configure(playerId, settings);
    for (const id of removed) this.kick(table, id);
    this.roomChanged(table);
  }

  addBot(playerId: string, difficulty: Difficulty): void {
    const table = this.tableFor(playerId);
    table.room.addBot(playerId, difficulty);
    this.roomChanged(table);
  }

  clearSeat(playerId: string, seat: Seat): void {
    const table = this.tableFor(playerId);
    const removed = table.room.clearSeat(playerId, seat);
    if (removed !== null) this.kick(table, removed);
    this.roomChanged(table);
  }

  private kick(table: Table, playerId: string): void {
    this.tableOf.delete(playerId);
    clearTimeout(table.away.get(playerId));
    table.away.delete(playerId);
    this.out.send([playerId], 'room:closed', { code: table.room.code, reason: 'kicked' });
  }

  private roomChanged(table: Table): void {
    table.lastActivity = Date.now();
    this.out.send(table.room.members.keys(), 'room:state', table.room.state());
  }

  private seatsChanged(table: Table): void {
    const { match, room } = table;
    if (match && !match.isOver) this.out.send(room.members.keys(), 'match:seats', { matchId: match.id, seats: match.seatInfos(), spectators: room.spectatorCount });
  }

  private freeCode(): string {
    if (this.tables.size >= MAX_ROOMS) throw new IntentError('server-error', 'The server is full right now. Please try again later.');
    for (;;) {
      const code = newRoomCode();
      if (!this.tables.has(code)) return code;
    }
  }

  private openTable(room: Room): Table {
    const table: Table = { room, match: null, starting: false, lastActivity: Date.now(), away: new Map() };
    this.tables.set(room.code, table);
    return table;
  }

  private closeTable(table: Table, reason: 'empty' | 'expired'): void {
    clearTimeout(table.emptyTimer);
    clearTimeout(table.hostTimer);
    for (const t of table.away.values()) clearTimeout(t);
    table.match?.dispose();
    this.tables.delete(table.room.code);
    const members = [...table.room.members.keys()].filter((id) => this.tableOf.get(id) === table);
    for (const id of members) this.tableOf.delete(id);
    this.out.send(members, 'room:closed', { code: table.room.code, reason });
  }

  private sweep(): void {
    const now = Date.now();
    for (const table of [...this.tables.values()]) {
      if (table.room.status !== 'playing' && !table.starting && now - table.lastActivity > this.timers.idleRoomMs) this.closeTable(table, 'expired');
    }
    for (const [id, r] of this.results) if (r.until < now) this.results.delete(id);
  }

  /* ---------- Matches ---------- */

  async start(playerId: string): Promise<void> {
    const table = this.tableFor(playerId);
    table.room.assertCanStart(playerId);
    await this.launch(table);
  }

  /** Seats people from matchmaking at a private table of their own; computer players take what is left. */
  async startQuick(playerIds: readonly string[], playerCount: 2 | 4, rules: RulePresetId, announce: (matchId: string) => void): Promise<void> {
    const profiles = await Promise.all(playerIds.map((id) => this.players.profile(id)));
    const settings: RoomSettings = { playerCount, rules, turnSeconds: 20, allowSpectators: false };
    const room = new Room({ code: this.freeCode(), kind: 'quick', hostId: playerIds[0]!, settings, members: [], bots: [] });
    // Random seats: joining first must not decide the colour or who follows whom.
    const seats = [...SEATS_FOR[playerCount]];
    const random = seededRandom(newSeed());
    for (const profile of profiles) {
      const [seat] = seats.splice(Math.floor(random() * seats.length), 1);
      room.members.set(profile.id, { ...memberFrom(profile, seat!), connected: this.isOnline(profile.id) });
    }
    while (room.freeSeat() !== null) room.seatBot('medium');
    const table = this.openTable(room);
    for (const id of playerIds) {
      this.leave(id);
      this.tableOf.set(id, table);
    }
    try {
      await this.launch(table, announce);
    } catch (err) {
      this.closeTable(table, 'empty');
      throw err;
    }
  }

  private async launch(table: Table, announce?: (matchId: string) => void): Promise<void> {
    if (table.starting) return;
    table.starting = true;
    try {
      const { room } = table;
      const people = room.players;
      const profiles = new Map((await Promise.all(people.map((m) => this.players.profile(m.playerId)))).map((p) => [p.id, p]));
      if (this.closed) return;
      const seated = room.players;
      if (seated.length !== people.length || seated.some((m, i) => m.playerId !== people[i]!.playerId || m.seat !== people[i]!.seat)) {
        throw new IntentError('not-ready', 'Somebody left. Please try again.');
      }
      const seats: SeatSetup[] = [
        ...seated.map((m): SeatSetup => {
          const p = profiles.get(m.playerId)!;
          return { seat: m.seat!, kind: 'human', playerId: p.id, name: p.name, avatar: p.loadout.avatar, level: levelFor(p.xp).level, difficulty: null, tokenSkin: p.loadout.token, diceSkin: p.loadout.dice };
        }),
        ...room.bots.map((b): SeatSetup => ({ ...b, kind: 'bot', playerId: null, level: botLevel(b.difficulty), tokenSkin: 'classic', diceSkin: 'classic' })),
      ].sort((a, b) => a.seat - b.seat);
      const seed = newSeed();
      const first = seats[Math.floor(seededRandom(`${seed}:first`)() * seats.length)]!.seat;
      const setup: MatchSetup = {
        matchId: randomUUID(), mode: room.kind === 'quick' ? 'quick' : 'room', roomCode: room.code, rules: room.settings.rules,
        turnSeconds: room.settings.turnSeconds, seed, firstTurn: first, startedAt: Date.now(), seats,
      };
      const match = new Match(setup, this.timers, this.hooksFor(table, () => match));
      table.match?.dispose();
      table.match = match;
      room.status = 'playing';
      room.matchId = match.id;
      room.votes.clear();
      for (const id of room.members.keys()) this.results.delete(id);
      announce?.(match.id);
      match.begin((id) => this.isOnline(id), true);
      this.sendViews(table, match);
      this.roomChanged(table);
      this.save(table, match);
      this.log.info({ matchId: match.id, mode: setup.mode, rules: setup.rules, people: seated.length, bots: room.bots.length }, 'match started');
    } finally {
      table.starting = false;
    }
  }

  private sendViews(table: Table, match: Match): void {
    for (const id of table.room.members.keys()) this.out.send([id], 'match:start', match.view(id, table.room.spectatorCount));
  }

  private save(table: Table, match: Match): void {
    this.snapshots.save(match.id, () => ({ match: match.snapshot(), room: table.room.data() }));
  }

  private hooksFor(table: Table, self: () => Match): MatchHooks {
    return {
      update: (u) => this.out.send(table.room.members.keys(), 'match:update', u),
      seatsChanged: () => this.seatsChanged(table),
      jumped: () => this.sendViews(table, self()),
      changed: () => this.save(table, self()),
      over: (finished) => {
        const work: Promise<void> = this.settle(table, self(), finished).finally(() => this.settling.delete(work));
        this.settling.add(work);
      },
    };
  }

  /** Pays everybody, then tells them. A database hiccup is retried; the snapshot stays until the payout is committed. */
  private async settle(table: Table, match: Match, finished: FinishedMatch): Promise<void> {
    await this.snapshots.close(match.id);
    let payouts = new Map<string, Payout>();
    for (let attempt = 1; ; attempt++) {
      try {
        payouts = await settleOnlineMatch(this.db, finished);
        break;
      } catch (err) {
        this.log.error({ err, matchId: match.id, attempt }, 'could not settle a match');
        if (attempt >= SETTLE_ATTEMPTS || this.closed) break;
        await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
      }
    }
    match.payouts = payouts;
    this.log.info({ matchId: match.id, actions: finished.actions.length, durationMs: finished.finishedAt - finished.startedAt }, 'match finished');
    for (const [id, { profile }] of payouts) {
      this.out.send([id], 'profile', profile);
      const member = table.room.members.get(id);
      if (member) this.results.set(id, { view: match.view(id, 0), until: Date.now() + (member.connected ? RECENT_RESULT_MS : MISSED_RESULT_MS) });
    }
    for (const id of table.room.members.keys()) this.out.send([id], 'match:over', { matchId: match.id, result: match.resultFor(id) });
    if (this.tables.get(table.room.code) !== table) return;
    table.room.matchEnded();
    // Whoever is not here any more does not hold up a rematch.
    for (const m of [...table.room.members.values()]) if (!m.connected) this.drop(table, m.playerId);
    if (table.room.members.size === 0) this.closeTable(table, 'empty');
    else this.roomChanged(table);
  }

  private matchFor(playerId: string, matchId: string): { table: Table; match: Match } {
    const table = this.tableOf.get(playerId);
    if (!table?.match || table.match.id !== matchId) throw new IntentError('match-not-found', 'This match is not available any more.');
    return { table, match: table.match };
  }

  roll(playerId: string, matchId: string, seq: number): void { this.matchFor(playerId, matchId).match.roll(playerId, seq); }

  move(playerId: string, matchId: string, seq: number, token: TokenId): void { this.matchFor(playerId, matchId).match.move(playerId, seq, token); }

  react(playerId: string, matchId: string, reaction: ReactionId): void {
    const { table, match } = this.matchFor(playerId, matchId);
    const seat = match.seatOf(playerId);
    if (seat === null) throw new IntentError('bad-request', 'Spectators cannot send reactions.');
    match.touch(playerId);
    this.out.send(table.room.members.keys(), 'match:reaction', { matchId, seat, reaction });
  }

  sync(playerId: string, matchId: string): MatchView {
    const { table, match } = this.matchFor(playerId, matchId);
    return match.view(playerId, table.room.spectatorCount);
  }

  leaveMatch(playerId: string, matchId: string): void {
    this.matchFor(playerId, matchId);
    this.leave(playerId);
  }

  rematch(playerId: string, matchId: string): void {
    const { table } = this.matchFor(playerId, matchId);
    table.room.vote(playerId);
    this.roomChanged(table);
    this.maybeRematch(table);
  }

  /** Same people, same seats. Seats of players who left go to computer players. */
  private maybeRematch(table: Table): void {
    const { room } = table;
    if (table.starting || !room.rematchAgreed || room.players.some((m) => !m.connected)) return;
    while (room.freeSeat() !== null) room.seatBot('medium');
    this.launch(table).catch((err: unknown) => this.log.warn({ err, code: room.code }, 'rematch did not start'));
  }

  /* ---------- Restart ---------- */

  /** Brings back every match that was running when the server stopped. Players have the usual grace period to return. */
  async resume(): Promise<number> {
    let resumed = 0;
    for (const { match: data, room } of await this.snapshots.load()) {
      try {
        const table = this.openTable(new Room({ ...room, members: room.members.map((m) => ({ ...m, connected: false })) }));
        const match = Match.restore(data, this.timers, this.hooksFor(table, () => match));
        table.match = match;
        table.room.status = 'playing';
        table.room.matchId = match.id;
        for (const m of table.room.members.values()) {
          this.tableOf.set(m.playerId, table);
          if (m.seat === null) this.expectBack(table, m.playerId, this.timers.reconnectGraceMs);
        }
        match.begin(() => false);
        resumed++;
      } catch (err) {
        this.log.error({ err, matchId: data?.matchId }, 'could not resume a match');
        if (data?.matchId) await this.snapshots.discard(data.matchId);
      }
    }
    return resumed;
  }

  /** Freezes everything; running matches stay in the database and resume with the next start. */
  async close(): Promise<void> {
    this.closed = true;
    clearInterval(this.sweeper);
    for (const table of this.tables.values()) {
      clearTimeout(table.emptyTimer);
      clearTimeout(table.hostTimer);
      for (const t of table.away.values()) clearTimeout(t);
      table.match?.dispose();
    }
    await Promise.all(this.settling);
    await this.snapshots.flush();
  }
}

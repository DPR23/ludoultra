import type { Difficulty, ErrorCode, MatchView, MatchmakingState, ClientToServer, RoomSettings, RoomState, ServerToClient } from '@ludo/shared';
import type { RulePresetId, Seat } from '@ludo/engine';
import type { Socket } from 'socket.io-client';
import { create } from 'zustand';
import { useMatch } from '../match/store';
import { useProfile } from '../profile/store';
import { currentToken, ensureToken, rejectToken } from './api';
import { OnlineMatchController } from './OnlineMatchController';
import type { MatchLink } from './OnlineMatchController';

export type OnlineResult<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode | 'offline' | 'timeout'; message: string };

/** Owner: Agent 4. Everything the online screens need. Signatures frozen. */
export interface OnlineStore {
  /** unavailable = standalone build or server unreachable. */
  status: 'idle' | 'connecting' | 'online' | 'reconnecting' | 'unavailable';
  playerId: string | null;
  /** The private room I am in. Matchmaking tables never show up here. */
  room: RoomState | null;
  matchmaking: MatchmakingState;
  /** Latest message worth showing as a toast (kicked, room expired, playing in another tab...). `id` changes every time. */
  notice: { id: number; text: string } | null;
  connect(): Promise<boolean>;
  createRoom(settings: RoomSettings): Promise<OnlineResult<{ code: string }>>;
  joinRoom(code: string, as: 'player' | 'spectator'): Promise<OnlineResult>;
  leaveRoom(): Promise<OnlineResult>;
  setReady(ready: boolean): Promise<OnlineResult>;
  updateSettings(settings: RoomSettings): Promise<OnlineResult>;
  addBot(difficulty: Difficulty): Promise<OnlineResult>;
  removeSeat(seat: Seat): Promise<OnlineResult>;
  startMatch(): Promise<OnlineResult>;
  findMatch(playerCount: 2 | 4, rules: RulePresetId): Promise<OnlineResult>;
  cancelSearch(): Promise<OnlineResult>;
}

type Sent<E extends keyof ClientToServer> = Parameters<ClientToServer[E]>[0];

const ANSWER_MS = 6_000;
/** connect() gives up waiting after this; the socket keeps trying in the background. */
const CONNECT_MS = 6_000;
/** Without a match on screen, a connection that stays away this long counts as "no server". */
const GIVE_UP_MS = 20_000;

const OFFLINE = { ok: false, error: 'offline', message: 'The game server cannot be reached.' } as const;
const CLOSED_TEXT = { kicked: 'The host removed you from the room.', expired: 'The room was closed because nothing happened for a while.', empty: null } as const;

export const useOnline = create<OnlineStore>()((set, get) => {
  let socket: Socket<ServerToClient, ClientToServer> | null = null;
  let opening: Promise<void> | null = null;
  let giveUpTimer: ReturnType<typeof setTimeout> | undefined;
  let controller: OnlineMatchController | null = null;
  /** Matchmaking games and the hidden rooms behind them: needed for rematch votes, never shown as a lobby. */
  const quickMatches = new Set<string>();
  const quickRooms = new Set<string>();
  /** Matches the player left while the connection was down: they must not come back with the next session. */
  const left = new Set<string>();
  /** Matches whose result was on screen: a reconnect must not bring them back. */
  const seen = new Set<string>();
  /** Search to repeat when the connection drops while waiting for opponents. */
  let search: { playerCount: 2 | 4; rules: RulePresetId } | null = null;
  let noticeId = 0;

  const notice = (text: string) => set({ notice: { id: ++noticeId, text } });

  /* ---------- Requests ---------- */

  async function request<E extends keyof ClientToServer, T = object>(event: E, payload: Sent<E>): Promise<OnlineResult<T>> {
    if (!socket?.connected) return OFFLINE;
    try {
      const timed = socket.timeout(ANSWER_MS) as unknown as { emitWithAck(event: E, payload: Sent<E>): Promise<OnlineResult<T>> };
      return await timed.emitWithAck(event, payload);
    } catch {
      return { ok: false, error: 'timeout', message: 'The server did not answer. Please try again.' };
    }
  }

  /** For screens: connects first when necessary. */
  async function ask<E extends keyof ClientToServer, T = object>(event: E, payload: Sent<E>): Promise<OnlineResult<T>> {
    return (await get().connect()) ? request<E, T>(event, payload) : OFFLINE;
  }

  /* ---------- Matches ---------- */

  const link: MatchLink = {
    request,
    notify: notice,
    gone(c) {
      notice('This match is no longer available.');
      if (useMatch.getState().controller === c) useMatch.getState().clear();
      else c.dispose();
    },
    disposed(c, how) {
      if (controller !== c) return;
      controller = null;
      const { matchId, mode, result } = c.getSnapshot();
      if (result) seen.add(matchId);
      if (how === 'left') {
        left.add(matchId);
        if (mode === 'room') set({ room: null });
      } else if (mode === 'quick' && result) {
        // Closing the result of a matchmaking game ends the table; others must not wait for a vote that never comes.
        void request('match:leave', { matchId });
      }
      if (get().matchmaking.status === 'found') set({ matchmaking: { status: 'idle' } });
    },
  };

  /** Puts a match on screen, or refreshes it when it is there already. */
  function showMatch(view: MatchView, restored: boolean): void {
    if (left.has(view.matchId)) {
      void request('match:leave', { matchId: view.matchId });
      return;
    }
    if (restored && view.result && seen.has(view.matchId)) return;
    if (view.mode === 'quick') quickMatches.add(view.matchId);
    if (controller?.matchId === view.matchId) return controller.applyView(view);
    // A restored session never throws the player out of a match they are playing on this device.
    const current = useMatch.getState().controller;
    if (restored && current && current !== controller && current.getSnapshot().result === null) return;
    const { room } = get();
    const next = new OnlineMatchController(view, link, room?.matchId === view.matchId ? room : null);
    controller = next;
    useMatch.getState().attach(next); // disposes the previous controller, which must not reset `controller`
    search = null;
  }

  function takeRoom(room: RoomState | null): void {
    if (room?.matchId && controller?.matchId === room.matchId) controller.applyRoom(room);
    if (room?.matchId && quickMatches.has(room.matchId)) quickRooms.add(room.code);
    if (!room || !quickRooms.has(room.code)) set({ room });
  }

  /* ---------- Connection ---------- */

  function lost(): void {
    controller?.setLink('reconnecting');
    if (get().status === 'online') set({ status: 'reconnecting' });
    clearTimeout(giveUpTimer);
    giveUpTimer = setTimeout(() => {
      if (socket?.connected) return;
      set({ status: 'unavailable', room: null, matchmaking: { status: 'idle' } });
    }, GIVE_UP_MS);
  }

  async function open(): Promise<void> {
    await ensureToken();
    const { io } = await import('socket.io-client');
    const s: Socket<ServerToClient, ClientToServer> = io({
      // Read on every attempt, so a replaced token is picked up by the next reconnect.
      auth: (cb) => cb({ token: currentToken() }),
      reconnectionDelay: 400, reconnectionDelayMax: 4_000, timeout: 8_000,
    });
    socket = s;

    s.on('session', ({ profile, room, match }) => {
      clearTimeout(giveUpTimer);
      set({ status: 'online', playerId: profile.id, matchmaking: { status: 'idle' } });
      if (useProfile.getState().source === 'server') useProfile.getState().setProfile(profile);
      else void useProfile.getState().init(); // the server is back: move over from the device profile
      set({ room });
      if (match) showMatch(match, true);
      else if (controller) {
        // The match ended (or was closed) while the connection was down.
        if (controller.getSnapshot().result) { controller.setLink('online'); if (room) controller.applyRoom(room); }
        else link.gone(controller);
      }
      if (search && !match) void request('mm:join', search);
    });
    s.on('profile', (profile) => { if (useProfile.getState().source === 'server') useProfile.getState().setProfile(profile); });
    s.on('room:state', takeRoom);
    s.on('room:closed', ({ code, reason }) => {
      if (get().room?.code !== code) return;
      set({ room: null });
      const text = CLOSED_TEXT[reason];
      if (text) notice(text);
    });
    s.on('mm:state', (matchmaking) => {
      if (matchmaking.status === 'found') quickMatches.add(matchmaking.matchId);
      set({ matchmaking });
    });
    s.on('match:start', (view) => showMatch(view, false));
    s.on('match:update', (u) => controller?.applyUpdate(u));
    s.on('match:seats', (m) => { if (controller?.matchId === m.matchId) controller.applySeats(m.seats, m.spectators); });
    s.on('match:reaction', (m) => { if (controller?.matchId === m.matchId) controller.applyReaction(m.seat, m.reaction); });
    s.on('match:over', (m) => { if (controller?.matchId === m.matchId) controller.applyResult(m.result); });

    s.on('disconnect', (reason) => {
      lost();
      // The server closed the connection on purpose (restart, restore problem): socket.io does not retry by itself then.
      if (reason === 'io server disconnect') setTimeout(() => s.connect(), 1_000);
    });
    s.on('connect_error', (err) => {
      lost();
      const code = (err as Error & { data?: { code?: ErrorCode } }).data?.code;
      if (code === undefined) return; // network trouble: socket.io keeps trying
      if (code === 'unauthorized') {
        // The guest no longer exists on the server: become a new one.
        const token = currentToken();
        if (token) rejectToken(token);
        ensureToken().then(async () => {
          s.connect();
          const { backend, source, setProfile } = useProfile.getState();
          if (backend && source === 'server') setProfile(await backend.load());
        }).catch(() => { setTimeout(() => s.connect(), 4_000); });
      } else setTimeout(() => s.connect(), 4_000);
    });
  }

  async function connect(): Promise<boolean> {
    if (__STANDALONE__) { set({ status: 'unavailable' }); return false; }
    if (socket?.connected && get().status === 'online') return true;
    if (get().status !== 'reconnecting') set({ status: 'connecting' });
    if (!socket) {
      opening ??= open().finally(() => { opening = null; });
      try {
        await opening;
      } catch {
        set({ status: 'unavailable' });
        return false;
      }
    } else if (!socket.active) socket.connect();
    if (get().status === 'online') return true;
    return new Promise((resolve) => {
      const done = (online: boolean) => { clearTimeout(timer); stop(); resolve(online); };
      const timer = setTimeout(() => {
        if (get().status === 'connecting') set({ status: 'unavailable' });
        done(false);
      }, CONNECT_MS);
      const stop = useOnline.subscribe((s) => { if (s.status === 'online') done(true); });
    });
  }

  return {
    status: 'idle', playerId: null, room: null, matchmaking: { status: 'idle' }, notice: null,
    connect,
    async createRoom(settings) {
      const r = await ask<'room:create', { room: RoomState }>('room:create', { settings });
      if (!r.ok) return r;
      takeRoom(r.room);
      return { ok: true, code: r.room.code };
    },
    async joinRoom(code, as) {
      const r = await ask<'room:join', { room: RoomState; match: MatchView | null }>('room:join', { code: code.trim().toUpperCase(), as });
      if (!r.ok) return r;
      takeRoom(r.room);
      if (r.match) { left.delete(r.match.matchId); showMatch(r.match, false); }
      return { ok: true };
    },
    async leaveRoom() {
      const r = await request('room:leave', {});
      set({ room: null });
      return r;
    },
    setReady: (ready) => ask('room:ready', { ready }),
    updateSettings: (settings) => ask('room:settings', { settings }),
    addBot: (difficulty) => ask('room:add-bot', { difficulty }),
    removeSeat: (seat) => ask('room:remove-seat', { seat }),
    startMatch: () => ask('room:start', {}),
    async findMatch(playerCount, rules) {
      const r = await ask('mm:join', { playerCount, rules });
      if (r.ok) search = { playerCount, rules };
      return r;
    },
    async cancelSearch() {
      search = null;
      const r = await request('mm:cancel', {});
      if (get().matchmaking.status === 'searching') set({ matchmaking: { status: 'idle' } });
      return r;
    },
  };
});

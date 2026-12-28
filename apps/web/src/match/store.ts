import type { RulePresetId, Seat } from '@ludo/engine';
import { newSeed } from '@ludo/shared';
import type { AvatarId, Difficulty, MatchOutcome } from '@ludo/shared';
import { create } from 'zustand';
import { useProfile } from '../profile/store';
import { LocalMatchController } from './LocalMatchController';
import type { LocalMatchHooks } from './LocalMatchController';
import { forgetMatch, loadMatch, rebuildState, saveMatch } from './savedMatch';
import type { SavedMatch } from './savedMatch';
import { createSetup } from './setup';
import type { LocalMatchRequest } from './setup';
import type { MatchController } from './types';

export interface SoloConfig { playerCount: 2 | 3 | 4; rules: RulePresetId; difficulty: Difficulty; color?: Seat }
export interface LocalConfig { rules: RulePresetId; players: { seat: Seat; name: string; avatar: AvatarId; kind: 'human' | 'bot'; difficulty?: Difficulty }[] }

/**
 * Holds the match on screen. Every mode ends up here; the /match route renders `controller`.
 * Solo and pass-and-play run in a LocalMatchController; online play calls `attach` with its own controller.
 */
export interface MatchStore {
  controller: MatchController | null;
  /** Description of an unfinished solo/local match saved on this device, for a "Continue" button. */
  saved: { mode: 'solo' | 'local'; rules: RulePresetId; playerCount: number; savedAt: number } | null;
  /** Never rejects: without a server the match still starts, but it cannot earn rewards. */
  startSolo(config: SoloConfig): Promise<void>;
  /** Throws RangeError when the config is not 2 to 4 players on different seats. */
  startLocal(config: LocalConfig): void;
  /** False when there is nothing (usable) to continue. */
  resume(): boolean;
  discardSaved(): void;
  attach(controller: MatchController): void;
  /** Disposes the controller. Does not forfeit - call controller.leave() for that. */
  clear(): void;
}

/** A server that does not answer must not keep the player on a loading screen. */
const START_TIMEOUT_MS = 4000;

type Ticket = Pick<SavedMatch, 'matchId' | 'seed' | 'issuer'>;

const unpaidTicket = (): Ticket => ({ matchId: `local-${newSeed().slice(0, 16)}`, seed: newSeed(), issuer: null });

/** Asks whoever keeps the profile for a seed, so that the finished match can be paid. */
async function requestTicket(config: SoloConfig): Promise<Ticket> {
  const { backend } = useProfile.getState();
  if (!backend) return unpaidTicket();
  return new Promise((resolve) => {
    const giveUp = setTimeout(() => resolve(unpaidTicket()), START_TIMEOUT_MS);
    backend.beginSolo(config)
      .then(({ matchId, seed }): Ticket => ({ matchId, seed, issuer: backend.source }), unpaidTicket)
      .then((ticket) => { clearTimeout(giveUp); resolve(ticket); });
  });
}

async function claimRewards({ issuer, matchId }: Ticket, outcome: MatchOutcome, actions: SavedMatch['actions']) {
  const { backend, setProfile } = useProfile.getState();
  // Only the issuer of the seed can pay: a match begun on the device means nothing to the server, and vice versa.
  if (!backend || backend.source !== issuer) return null;
  const paid = await backend.finishSolo(matchId, [...actions], outcome);
  if (!paid.ok) return null;
  setProfile(paid.profile);
  return { rewards: paid.rewards, verified: backend.source === 'server' };
}

function describe({ request, savedAt }: Pick<SavedMatch, 'request' | 'savedAt'>): NonNullable<MatchStore['saved']> {
  const playerCount = request.mode === 'solo' ? request.config.playerCount : request.config.players.length;
  return { mode: request.mode, rules: request.config.rules, playerCount, savedAt };
}

export const useMatch = create<MatchStore>()((set, get) => {
  /** Changes whenever another match takes over, so a slow start cannot replace what the player opened meanwhile. */
  let latestStart = 0;

  const show = (controller: MatchController | null): void => {
    latestStart++;
    get().controller?.dispose();
    set({ controller });
  };

  const forget = (): void => {
    forgetMatch();
    set({ saved: null });
  };

  const begin = (request: LocalMatchRequest): void => {
    if (request.mode === 'solo') void get().startSolo(request.config);
    else get().startLocal(request.config);
  };

  const hooksFor = (request: LocalMatchRequest, ticket: Ticket): LocalMatchHooks => ({
    save(actions, elapsedMs) {
      const match = { ...ticket, request, actions, elapsedMs, savedAt: Date.now() };
      saveMatch(match);
      set({ saved: describe(match) });
    },
    forget,
    claimRewards: (outcome, actions) => claimRewards(ticket, outcome, actions),
    rematch: () => begin(request),
  });

  const open = (request: LocalMatchRequest, ticket: Ticket): void => {
    const setup = createSetup(ticket.matchId, ticket.seed, request, useProfile.getState().profile);
    show(new LocalMatchController(setup, hooksFor(request, ticket)));
  };

  const saved = loadMatch();

  return {
    controller: null,
    saved: saved && describe(saved),

    async startSolo(config) {
      const start = ++latestStart;
      const ticket = await requestTicket(config);
      if (start === latestStart) open({ mode: 'solo', config }, ticket);
    },

    startLocal(config) {
      open({ mode: 'local', config }, unpaidTicket());
    },

    resume() {
      const match = loadMatch();
      if (!match) { forget(); return false; }
      const { request, actions, elapsedMs, matchId, seed, issuer } = match;
      const setup = createSetup(matchId, seed, request, useProfile.getState().profile);
      const state = rebuildState(setup.gameConfig, actions);
      if (!state) { forget(); return false; }
      show(new LocalMatchController(setup, hooksFor(request, { matchId, seed, issuer }), { state, actions, elapsedMs }));
      return true;
    },

    discardSaved: forget,
    attach: show,
    clear: () => show(null),
  };
});

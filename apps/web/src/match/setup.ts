import { SEAT_COLORS } from '@ludo/engine';
import type { GameConfig, RulePresetId, Seat } from '@ludo/engine';
import { SOLO_HUMAN_SEAT, levelFor, seededRandom, soloGameConfig } from '@ludo/shared';
import type { Profile, SeatInfo } from '@ludo/shared';
import { botLevel, createBots } from './bots';
import type { LocalConfig, SoloConfig } from './store';

export type LocalMatchRequest = { mode: 'solo'; config: SoloConfig } | { mode: 'local'; config: LocalConfig };

/** Everything needed to play - or rebuild - a match on this device. */
export interface LocalMatchSetup {
  matchId: string;
  /** Source of every die and of the bots' tie-breaks. */
  seed: string;
  rules: RulePresetId;
  mode: 'solo' | 'local';
  gameConfig: GameConfig;
  seats: SeatInfo[];
  mySeat: Seat | null;
}

const FALLBACK_HUMAN = { id: null, name: 'You', loadout: { dice: 'classic', token: 'classic', avatar: 'tiger' }, xp: 0 } as const;

type SeatDetails = Pick<SeatInfo, 'seat' | 'kind' | 'playerId' | 'name' | 'avatar' | 'level' | 'difficulty' | 'tokenSkin' | 'diceSkin'>;
const seatInfo = (details: SeatDetails): SeatInfo => ({ ...details, color: SEAT_COLORS[details.seat], connected: true, autopilot: false });

function soloSeats({ playerCount, rules, difficulty }: SoloConfig, seed: string, profile: Profile | null): SeatInfo[] {
  const me = profile ?? FALLBACK_HUMAN;
  const opponents = soloGameConfig(playerCount, rules).seats.filter((s) => s !== SOLO_HUMAN_SEAT);
  const bots = createBots(seed, opponents.length, difficulty, me.loadout.avatar);
  return [
    seatInfo({
      seat: SOLO_HUMAN_SEAT, kind: 'human', playerId: me.id, name: me.name, avatar: me.loadout.avatar, level: levelFor(me.xp).level,
      difficulty: null, tokenSkin: me.loadout.token, diceSkin: me.loadout.dice,
    }),
    ...opponents.map((seat, i) => seatInfo({ ...bots[i]!, seat, kind: 'bot', playerId: null, difficulty, tokenSkin: 'classic', diceSkin: 'classic' })),
  ];
}

function passAndPlaySeats({ players }: LocalConfig, seed: string, profile: Profile | null): SeatInfo[] {
  const { token: tokenSkin, dice: diceSkin } = (profile ?? FALLBACK_HUMAN).loadout;
  const random = seededRandom(`${seed}:bot-identities`);
  return [...players].sort((a, b) => a.seat - b.seat).map(({ seat, name, avatar, kind, difficulty = 'medium' }) => (kind === 'bot'
    ? seatInfo({ seat, kind, playerId: null, name, avatar, level: botLevel(difficulty, random), difficulty, tokenSkin: 'classic', diceSkin: 'classic' })
    : seatInfo({ seat, kind, playerId: null, name, avatar, level: 1, difficulty: null, tokenSkin, diceSkin })));
}

export function createSetup(matchId: string, seed: string, request: LocalMatchRequest, profile: Profile | null): LocalMatchSetup {
  const base = { matchId, seed, mode: request.mode, rules: request.config.rules };
  if (request.mode === 'solo') {
    const { playerCount, rules } = request.config;
    return { ...base, gameConfig: soloGameConfig(playerCount, rules), seats: soloSeats(request.config, seed, profile), mySeat: SOLO_HUMAN_SEAT };
  }
  const seats = passAndPlaySeats(request.config, seed, profile);
  return { ...base, gameConfig: { seats: seats.map((s) => s.seat), rules: request.config.rules }, seats, mySeat: null };
}

/** Everything a player can own. Prices are in coins, an earned-only soft currency (no real money anywhere). */
export type ItemKind = 'dice' | 'token' | 'board' | 'avatar';
export type DiceSkinId = 'classic' | 'ruby' | 'marigold' | 'glacier' | 'marble' | 'midnight' | 'holi' | 'royal';
export type TokenSkinId = 'classic' | 'gem' | 'lotus' | 'crown' | 'robot' | 'diya';
export type BoardThemeId = 'classic' | 'walnut' | 'midnight' | 'holi' | 'mint' | 'royal';
export type AvatarId =
  | 'tiger' | 'elephant' | 'peacock' | 'fox' | 'panda' | 'owl'
  | 'monkey' | 'rhino' | 'cobra' | 'lion' | 'parrot' | 'yak';

export type Unlock =
  | { type: 'free' }
  | { type: 'coins'; price: number }
  | { type: 'level'; level: number }
  | { type: 'achievement'; achievement: AchievementId };

export interface CatalogItem<Id extends string = string> {
  id: Id; kind: ItemKind; name: string; blurb: string; unlock: Unlock;
}

const free: Unlock = { type: 'free' };
const coins = (price: number): Unlock => ({ type: 'coins', price });
const level = (l: number): Unlock => ({ type: 'level', level: l });
const ach = (achievement: AchievementId): Unlock => ({ type: 'achievement', achievement });

export const DICE_SKINS: readonly CatalogItem<DiceSkinId>[] = [
  { id: 'classic', kind: 'dice', name: 'Ivory', blurb: 'Warm ivory with ink pips.', unlock: free },
  { id: 'ruby', kind: 'dice', name: 'Ruby', blurb: 'Translucent casino red.', unlock: coins(400) },
  { id: 'marigold', kind: 'dice', name: 'Marigold', blurb: 'Saffron with maroon pips.', unlock: coins(600) },
  { id: 'glacier', kind: 'dice', name: 'Glacier', blurb: 'Frosted ice, white pips.', unlock: coins(900) },
  { id: 'marble', kind: 'dice', name: 'Marble', blurb: 'Veined stone, gold pips.', unlock: coins(1400) },
  { id: 'midnight', kind: 'dice', name: 'Midnight', blurb: 'Black lacquer, glowing pips.', unlock: level(5) },
  { id: 'holi', kind: 'dice', name: 'Holi', blurb: 'A different powder colour on every face.', unlock: level(10) },
  { id: 'royal', kind: 'dice', name: 'Royal Gold', blurb: 'Solid gold for proven champions.', unlock: ach('champion') },
];

export const TOKEN_SKINS: readonly CatalogItem<TokenSkinId>[] = [
  { id: 'classic', kind: 'token', name: 'Pawn', blurb: 'The glossy original.', unlock: free },
  { id: 'gem', kind: 'token', name: 'Gem', blurb: 'Cut stones on a gold ring.', unlock: coins(700) },
  { id: 'lotus', kind: 'token', name: 'Lotus', blurb: 'Petals that open on their square.', unlock: coins(1000) },
  { id: 'robot', kind: 'token', name: 'Robot', blurb: 'Small, round and determined.', unlock: coins(1500) },
  { id: 'crown', kind: 'token', name: 'Crown', blurb: 'For players who like to be noticed.', unlock: level(8) },
  { id: 'diya', kind: 'token', name: 'Diya', blurb: 'A clay lamp with a live flame.', unlock: ach('hunter') },
];

export const BOARD_THEMES: readonly CatalogItem<BoardThemeId>[] = [
  { id: 'classic', kind: 'board', name: 'Peacock', blurb: 'Cream board on deep peacock teal.', unlock: free },
  { id: 'walnut', kind: 'board', name: 'Walnut', blurb: 'Carved wood with inlaid lanes.', unlock: coins(800) },
  { id: 'mint', kind: 'board', name: 'Mint', blurb: 'Fresh, bright and airy.', unlock: coins(800) },
  { id: 'midnight', kind: 'board', name: 'Midnight', blurb: 'Dark board, easy on the eyes.', unlock: coins(1200) },
  { id: 'holi', kind: 'board', name: 'Holi', blurb: 'Colour powder everywhere.', unlock: level(6) },
  { id: 'royal', kind: 'board', name: 'Maharaja', blurb: 'Maroon velvet and gold thread.', unlock: level(12) },
];

export const AVATARS: readonly CatalogItem<AvatarId>[] = [
  { id: 'tiger', kind: 'avatar', name: 'Tiger', blurb: '', unlock: free },
  { id: 'elephant', kind: 'avatar', name: 'Elephant', blurb: '', unlock: free },
  { id: 'peacock', kind: 'avatar', name: 'Peacock', blurb: '', unlock: free },
  { id: 'fox', kind: 'avatar', name: 'Fox', blurb: '', unlock: free },
  { id: 'panda', kind: 'avatar', name: 'Panda', blurb: '', unlock: free },
  { id: 'owl', kind: 'avatar', name: 'Owl', blurb: '', unlock: free },
  { id: 'monkey', kind: 'avatar', name: 'Monkey', blurb: '', unlock: coins(300) },
  { id: 'rhino', kind: 'avatar', name: 'Rhino', blurb: '', unlock: coins(300) },
  { id: 'parrot', kind: 'avatar', name: 'Parrot', blurb: '', unlock: coins(500) },
  { id: 'yak', kind: 'avatar', name: 'Yak', blurb: '', unlock: coins(500) },
  { id: 'cobra', kind: 'avatar', name: 'Cobra', blurb: '', unlock: level(4) },
  { id: 'lion', kind: 'avatar', name: 'Lion', blurb: '', unlock: level(7) },
];

export const CATALOG: readonly CatalogItem[] = [...DICE_SKINS, ...TOKEN_SKINS, ...BOARD_THEMES, ...AVATARS];

export function findItem(kind: ItemKind, id: string): CatalogItem | undefined {
  return CATALOG.find((i) => i.kind === kind && i.id === id);
}

export type AchievementId =
  | 'first-win' | 'first-capture' | 'hunter' | 'homebody' | 'lucky-six' | 'untouchable'
  | 'bot-slayer' | 'social' | 'regular' | 'veteran' | 'streak-3' | 'champion';

export interface Achievement { id: AchievementId; name: string; description: string; goal: number; coins: number; xp: number }

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-win', name: 'First Victory', description: 'Win a match.', goal: 1, coins: 100, xp: 50 },
  { id: 'first-capture', name: 'Gotcha', description: 'Capture an opponent token.', goal: 1, coins: 50, xp: 25 },
  { id: 'hunter', name: 'Hunter', description: 'Capture 50 tokens.', goal: 50, coins: 500, xp: 250 },
  { id: 'homebody', name: 'Homebody', description: 'Bring 40 tokens home.', goal: 40, coins: 300, xp: 150 },
  { id: 'lucky-six', name: 'Lucky Six', description: 'Roll 100 sixes.', goal: 100, coins: 300, xp: 150 },
  { id: 'untouchable', name: 'Untouchable', description: 'Win a match without being captured.', goal: 1, coins: 250, xp: 120 },
  { id: 'bot-slayer', name: 'Bot Slayer', description: 'Beat the Hard computer 5 times.', goal: 5, coins: 300, xp: 150 },
  { id: 'social', name: 'Good Company', description: 'Finish 5 online matches.', goal: 5, coins: 250, xp: 120 },
  { id: 'regular', name: 'Regular', description: 'Claim 7 daily rewards.', goal: 7, coins: 300, xp: 100 },
  { id: 'veteran', name: 'Veteran', description: 'Finish 50 matches.', goal: 50, coins: 600, xp: 300 },
  { id: 'streak-3', name: 'On Fire', description: 'Win 3 matches in a row.', goal: 3, coins: 250, xp: 120 },
  { id: 'champion', name: 'Champion', description: 'Win 25 matches.', goal: 25, coins: 1000, xp: 500 },
];

export type ReactionId =
  | 'laugh' | 'cool' | 'cry' | 'angry' | 'love' | 'shock' | 'clap' | 'sleepy'
  | 'hello' | 'good-luck' | 'nice-move' | 'oops' | 'your-turn' | 'so-close' | 'well-played' | 'again';

export interface Reaction { id: ReactionId; kind: 'emote' | 'chat'; text: string }

/** Preset-only chat: no free text means nothing to moderate. */
export const REACTIONS: readonly Reaction[] = [
  { id: 'laugh', kind: 'emote', text: 'Laughing' }, { id: 'cool', kind: 'emote', text: 'Cool' },
  { id: 'cry', kind: 'emote', text: 'Crying' }, { id: 'angry', kind: 'emote', text: 'Angry' },
  { id: 'love', kind: 'emote', text: 'Love it' }, { id: 'shock', kind: 'emote', text: 'Shocked' },
  { id: 'clap', kind: 'emote', text: 'Applause' }, { id: 'sleepy', kind: 'emote', text: 'Sleepy' },
  { id: 'hello', kind: 'chat', text: 'Hello!' }, { id: 'good-luck', kind: 'chat', text: 'Good luck!' },
  { id: 'nice-move', kind: 'chat', text: 'Nice move' }, { id: 'oops', kind: 'chat', text: 'Oops!' },
  { id: 'your-turn', kind: 'chat', text: 'Your turn' }, { id: 'so-close', kind: 'chat', text: 'So close!' },
  { id: 'well-played', kind: 'chat', text: 'Well played' }, { id: 'again', kind: 'chat', text: 'One more?' },
];

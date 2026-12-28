# Agent 1 - engine, economy, local matches

Status: complete. Tests: `npx vitest run --project engine --project shared` and `npx vitest run --project web apps/web/test/match apps/web/test/device`.

## Engine (`@ludo/engine`)

* `applyAction(state, action)` is the only way forward. It never throws and never mutates; hostile JSON gives
  `{ ok: false, reason: 'malformed-action' }`. Extra fields are ignored, and a missing/NaN/string field is malformed.
* Check order: malformed -> game-over -> unknown-seat -> seat-not-playing -> not-your-turn -> wrong-phase -> token-not-movable.
* `createGame` (and `replay`, which calls it) throws `RangeError` for a bad *config*. Validate configs before calling.
* Extras besides the frozen API: `playerAt(state, seat)`, `isSafeCell(global, rules)`, `resolveRules(rules)`,
  `blockadeCells(state)` -> `[{ seat, cell }]` (walls to draw in Fortress).

Event order inside one action:

| Action | Events |
| --- | --- |
| ROLL, something can move | `DICE_ROLLED` |
| ROLL, nothing can move | `DICE_ROLLED(movable: [])`, `TURN_PASSED(no-moves)` |
| ROLL, third six | `DICE_ROLLED(movable: [])`, `THREE_SIXES`, `TURN_PASSED(three-sixes)` |
| MOVE | `TOKEN_RELEASED` **or** `TOKEN_MOVED`, `TOKEN_CAPTURED`..., `TOKEN_HOME`, then one of: `EXTRA_TURN` / `TURN_PASSED(moved)` / `PLAYER_FINISHED` + (`TURN_PASSED(finished)` or `GAME_OVER`) |
| FORFEIT | `PLAYER_FORFEITED`, then `GAME_OVER`, `TURN_PASSED(forfeit)` (only when it was their turn) or nothing |

Decisions where ARCHITECTURE.md left room:

* Leaving the yard emits only `TOKEN_RELEASED` (no `TOKEN_MOVED`) and adds nothing to `stepsMoved`.
* A six that cannot be used passes the turn like any other unusable roll (rule 2 beats rule 3).
* `sixStreak` counts sixes; an extra roll earned by capture/home after a non-six starts from 0.
* A sole survivor gets the best open rank but no `PLAYER_FINISHED`; their status stays `playing`.
* Forfeited tokens leave the track *and the home lane*; tokens already home stay home.
* After finishing in Quick/Blitz, leftover tokens stay on the board and can be captured, but this no longer changes the
  finished player's stats, and they never form a wall (otherwise the track could lock forever).
* States get an optional `forfeitOrder` once somebody forfeits (needed for the final ranking). Keep it when serialising.

## Shared

* `soloGameConfig(playerCount, rules)` and `SOLO_HUMAN_SEAT`: browser and server must both use them.
* `levelFor` at level 100 returns `intoLevel === needed` (full bar).
* `equip` fails with `not-owned` for shop items and `locked` for level/achievement items.
* `dailyStatus().streak` is the 0-based position of the next reward, already reset if a day was missed.
* Forfeit: matches, losses (and onlineMatches) go up, win streak resets, nothing is paid; an achievement completed by a
  forfeit pays with the next finished match.
* Tournament: `round`/`slot` are 0-based; `null` in round 0 is a bye, later it means "not decided yet".

## Matches on this device (`apps/web/src/match`)

`useMatch` -> `startSolo(config)`, `startLocal(config)`, `resume()`, `discardSaved()`, `attach(controller)`, `clear()`; read `controller`, `saved`.

| File | Job |
| --- | --- |
| `store.ts` | wires controller, storage and profile backend |
| `LocalMatchController.ts` | runs one match; no knowledge of storage or profile (gets hooks) |
| `setup.ts`, `bots.ts` | seats, bot names/levels, bot reactions - deterministic from the seed |
| `pacing.ts` | think times and `PresentationGate` (wait for `presented(seq)`, at most 6 s) |
| `savedMatch.ts`, `outcome.ts` | save format + validation, `MatchOutcome` and dice reveal |

For screens:

* `startSolo` never rejects. It resolves once `controller` is set (at most 4 s if the server does not answer).
  `startLocal` throws `RangeError` for fewer than 2 players or a repeated seat.
* Leaving for good: `controller.leave()` (drops the save) then `useMatch.getState().clear()`. Going home but keeping
  "Continue": only `clear()`.
* Call `controller.presented(seq)` after each step, otherwise every bot action waits 6 s.
* `rematch()` sets `snapshot.rematch.requested`, then the store swaps in a **new controller** - key the game screen on
  `snapshot.matchId`.
* `result` appears shortly after `state.phase === 'over'` (at most 6 s; late rewards update it). `rewards: null` in solo
  means nobody could pay: the server was unreachable or the match was begun with another profile source.
* When every human has finished, the remaining bots play on at 25 ms per action without waiting for the animation, so
  the result does not take minutes. The presentation queue is expected to snap ahead.
* `autoMove` also picks for the player when all movable tokens stand on the same square (e.g. all in the yard).

For the server (solo verification): config `soloGameConfig(playerCount, rules)`; the n-th ROLL is `dieAt(seed, state.rollCount)`;
a bot's MOVE is `chooseMove(state, difficulty, botRandom(seed, state.actionCount))`, both read from the state *before* the
action. The log always runs until `phase === 'over'` and contains no FORFEIT.

Storage keys: `ludo-ultra:match` (unfinished match), `ludo-ultra:device-profile` (offline profile + last 50 matches).
Both are versioned; damaged data is repaired or dropped, never thrown on. The weekly device leaderboard is computed from
those 50 matches.

# Ludo Ultra - architecture

## Shape

```
packages/engine   pure rules: types, board geometry, reducer            (no deps, no clock, no randomness)
packages/ai       chooseMove(state, difficulty, rand)                   (engine only)
packages/shared   dice stream, catalog, economy, protocol, schemas      (engine + ai types)
apps/web          React client; plays solo and pass-and-play by itself
apps/server       Express + Socket.IO; authoritative for online matches, profiles and rewards
```

Data flows one way: **intent -> MatchController -> engine -> MatchStep{events} -> presentation -> pixels**.

* The engine is a reducer. The die arrives inside the ROLL action, so any match is replayable from its log.
* `MatchController` (apps/web/src/match/types.ts) hides where a match runs. `LocalMatchController` runs the engine in the
  browser; `OnlineMatchController` mirrors the server. The game screen is identical for both.
* `usePresentation` turns events into timed animation and tells the screen what is visible *now*. Screens render from
  `view`, never straight from `snapshot.state`, so nothing is spoiled before it is animated.
* Online clients send intents only (`match:roll`, `match:move {token}`), tagged with `seq`. The server rolls, validates
  and broadcasts. Nothing the client says about state is trusted.
* Dice: `dieAt(seed, rollIndex)`. Online the server publishes SHA-256(seed) up front and reveals the seed at the end. The
  client checks the seed against the hash and the dice it recorded during play, not against the server's closing message.
* Solo rewards: the server issues the seed, the client returns the action log, the server replays it, re-derives every die
  and every bot move, and only then pays. If the server is unreachable a separate on-device profile is used and labelled.

## Rules (single source of truth)

1. 52-square track, 5-square home lane, exact roll to reach home (step 56).
2. A six releases a token from the yard onto the start square. Rolling with no legal move passes the turn automatically.
3. Six, capture and reaching home each grant an extra roll. Reasons combine into ONE extra roll, never several.
4. Third consecutive six is void: no move, turn ends. Moves made with the first two stand. A non-six resets the streak.
5. Start squares are always safe; star squares are safe when `starsAreSafe`. Several colours may share a safe square.
6. Landing on an unprotected square sends every opponent token there back to its yard.
7. With `blockades`, two same-colour tokens on one track square cannot be landed on or passed by opponents (so they can
   neither be captured nor jumped, and an opponent pair on your start square stops your release). Never blocks its owner.
8. A player finishes with `tokensToWin` tokens home; the rest keep playing for places until one is left. Finishing ends
   the turn even after a six.
9. Forfeit: the player's tokens leave the track (back to yard), they are skipped, and rank last (later forfeits above
   earlier ones). When fewer than two seats are still playing the game is over; a sole survivor takes the best open rank.

## Ownership - never edit files you do not own

| Owner | Files |
| --- | --- |
| Lead | root configs, `packages/engine/src/{types,board,rules}.ts`, `packages/shared/src/{dice,catalog,profile,protocol}.ts`, `apps/web/src/{match/types,profile/types,fx/types,lib/storage,stores/settings}.ts`, `docs/`, `e2e/` |
| Agent 1 | `packages/engine/src/engine.ts` + other new engine files, `packages/engine/test`, `packages/shared/src/{economy,tournament}.ts`, `packages/shared/test`, `apps/web/src/match/{store,LocalMatchController,...}.ts` (not `types.ts`), `apps/web/src/profile/deviceBackend.ts`, `apps/web/test/match*`, `apps/web/test/device*` |
| Agent 2 | `apps/web/src/{app,screens,components,styles}`, `apps/web/src/main.tsx`, `apps/web/index.html`, `apps/web/public`, `apps/web/test/ui*` |
| Agent 3 | `apps/web/src/{fx,audio}` (not `fx/types.ts`), `apps/web/test/{fx,audio}*` |
| Agent 4 | `apps/server`, `packages/ai`, `packages/shared/src/schemas.ts`, `apps/web/src/net`, `apps/web/src/profile/{store,serverBackend}.ts`, `apps/web/test/net*`, `Dockerfile`, `docker-compose.yml`, `.env.example` |

Need a contract change? Additions are fine if optional - tell the Lead in your report. Do not break signatures.
Write notes others need in `docs/integration/agent-N.md` (your own file only).

## Art direction - "Peacock & Marigold"

Ludo descends from Pachisi. The look is a lacquered festival board game under warm light, rendered as a premium toy: deep
peacock-teal rooms, marigold as the single action colour, a warm cream board, glossy moulded pieces with real thickness.
Not a navy/neon dashboard, not purple gradients, not glassmorphism, no emoji used as art or icons.

| Token | Value | Use |
| --- | --- | --- |
| `--peacock-950 / 900 / 800 / 700 / 600` | `#03222B #063642 #0A4A58 #0F6172 #177C8E` | room, surfaces |
| `--marigold-300 / 400 / 500 / 600 / 700` | `#FFDB7A #FFC53D #FFAE0D #E88C00 #B86700` | primary buttons, coins, focus, active state |
| `--cream-50 / 100 / 200 / 300` | `#FFFBF2 #FFF4DF #F6E4C3 #E6CC9C` | board, light cards, light text |
| `--seat-red / -light / -dark` | `#E5322D #FF7A66 #A3161B` | seat 0 |
| `--seat-green / -light / -dark` | `#1FA548 #6FDC7E #0C6B32` | seat 1 |
| `--seat-yellow / -light / -dark` | `#FFC21A #FFE27A #C98800` | seat 2 |
| `--seat-blue / -light / -dark` | `#2468E8 #7FB0FF #123F9E` | seat 3 |

Agent 2 defines these in `apps/web/src/styles/`; everybody else uses the CSS variables. Type: `Baloo 2 Variable` for
display, numerals and buttons (weight 700-800); `Figtree Variable` for body. Buttons are physical: a darker lower edge that
compresses on press. Depth comes from light and thickness (inner highlight, bottom edge, soft contact shadow), not from outlines
and blur. Background ornament: a faint radial rangoli / peacock-feather pattern, never busy behind text.
Text: sentence case, plain words, minimum 13px, contrast at least 4.5:1.

## Layout targets

360x640 phone up to 1440x900 desktop. The game screen never scrolls: board as large as fits, dice and seats around it.
Touch targets at least 44px. Everything reachable by keyboard, visible focus ring. `prefers-reduced-motion` and the in-app
setting both honoured through `useReducedMotion()`.

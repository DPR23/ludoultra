# Agent 4 - server, multiplayer client, computer players

## Run it

| Command | What |
| --- | --- |
| `npm run dev` | server on 4000 (embedded database in `.data/`) and web on 5173 |
| `npm run build && npm start` | one process on `PORT` serving web, REST and Socket.IO |
| `POSTGRES_PASSWORD=... docker compose up --build` | the same with PostgreSQL 16 |
| `npx vitest run --project server` / `--project ai` | tests; `TEST_DATABASE_URL=postgres://...` runs the server suite on a real PostgreSQL |

Environment (all optional, empty = unset): `PORT` 4000, `HOST` 0.0.0.0, `DATABASE_URL` (else PGlite), `PGLITE_DIR` (folder or
`memory://`), `LOG_LEVEL` info, `MATCHMAKING_FILL_MS` 12000, `RATE_LIMIT_SCALE` 1, `RECONNECT_GRACE_MS` 60000,
`SOLO_DAILY_CAP` 60, `CORS_ORIGINS`, `TRUST_PROXY` 0, `WEB_DIR`. `/api/health` answers 200 once the database is ready.

## For the screens

* `useProfile.init()` once at start-up. Server within 2.5 s, otherwise device profile; it keeps looking and switches to the
  server later, never during a match. With the server it also opens the socket, so a reload lands back in a running match:
  while `useOnline.status` is `connecting`, `/match` without a controller should wait instead of redirecting.
* A match starts by `useMatch.controller` changing (room start, matchmaking, rematch, spectating, reload). Navigate on that.
* `useOnline.notice {id, text}` (added, optional): show as a toast when `id` changes - kicked, room expired, "You are playing
  in another tab", rematch refused.
* `useOnline.room` is only ever a private room. Matchmaking games have no room and no `roomCode`.
* `controller.leave()` = forfeit and leave the room. After a finished room match use `useMatch.clear()` to go back to the lobby
  (`useOnline.room` is still there); `leaveRoom()` to go home.
* `snapshot.rematch` is null when impossible, else votes/needed. The new match arrives as a new controller.
* A seat with `autopilot` is played by the computer. Any click or key press of its owner takes it back automatically.
* `status: 'finished'` rooms accept every lobby action; the first one turns them back into `lobby`.

## Protocol notes

* `seq` must equal the current `actionCount`, otherwise `stale`; the client then resyncs. A gap in updates triggers
  `match:sync`. `match:start` with the id of the match on screen is a full refresh, not a new match.
* When no person is left playing, the bots' remaining turns are settled at once (after the last move was shown) and sent as
  such a refresh followed by `match:over`.
* Newest tab plays, all tabs follow. Older tabs get `bad-request` for match intents.
* One person against computers - also in a room or after a matchmaking bot fill - is rewarded and recorded as mode `solo`.
* Legal intents are never refused for being fast. The only speed check is the solo log: 10 ms per action on average.
* Dice: `commitment` in the first view, seed and rolls in `match:over`; check with `verifyDice`. First turn:
  `seededRandom(seed + ':first')`.

## Timers

| What | Default |
| --- | --- |
| Turn | 15 / 20 / 30 s (quick matches 20 s), starting after the animation of the previous action; roll and move each |
| Bot thinks | 0.35-0.65 s after the animation; standing in for a person 2.5 s |
| Idle | a timeout plays the rest of that turn; three in a row = autopilot |
| Disconnect | autopilot at once, seat held 60 s, then forfeit |
| Rooms | host passed on after 10 s away, empty room removed after 60 s, idle lobby after 30 min |
| Matchmaking | bots after 12 s, counted from the longest-waiting player |

A running match is saved after every action (as its action log) and continues after a server restart or crash. Lobbies are kept
in memory only and are lost on a restart.

## Computer players

* **Easy** picks at random and is attentive in about 30% of its moves (capture, home, release).
* **Medium** scores each move by rules of thumb: capture, escape, safe squares, home, release, walls. No look-ahead. Also plays for
  idle or disconnected people.
* **Hard** looks two dice rolls ahead (expectimax, extra rolls included, every player playing for themselves) and judges positions
  with a win-probability model trained by self-play, one per rule set and table size. Hit chances come from real dice odds.

Win rates of one stronger bot against all others being the weaker one, 95% interval, shipped code, same dice for every seat:

| Rules | Hard vs Medium, 2 players (fair 50%) | Hard vs 3 Medium (fair 25%) | Medium vs Easy, 2 players | Medium vs 3 Easy |
| --- | --- | --- | --- | --- |
| Classic | 64.1% ±1.7 | 29.8% ±2.0 | 91.7% ±1.4 | 79.3% ±2.5 |
| Quick | 70.7% ±1.6 | 38.4% ±2.1 | 94.8% ±1.1 | 78.9% ±2.5 |
| Blitz | 78.1% ±1.5 | 50.9% ±2.2 | 97.0% ±0.9 | 76.0% ±2.6 |
| Fortress | 64.8% ±1.7 | 32.9% ±2.1 | 90.7% ±1.5 | 79.9% ±2.5 |

(3,000 / 2,000 / 1,500 / 1,000 games per cell.) Hard decides in 0.14-0.36 ms on average, 99% within 4 ms, on the development machine;
not measured on a phone. Bots must stay deterministic: only `+ - * /` and comparisons are used, never `Math.exp` and the like, because
the server re-derives every bot move. **Changing the AI or its weights invalidates solo matches that are in progress**: deploy web
and server together.

## Known limits

* A solo player knows the seed of their match (the browser needs it), so a modified client could look ahead at the dice. The server
  proves that dice and bot moves are genuine, not that the human played blind. Hence the daily cap.
* Rooms, queues and rate limits live in one process. Running several servers would need sticky rooms and a shared adapter.
* Two accounts of one person can still trade wins in private rooms.

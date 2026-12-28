# Ludo Ultra

**[Play Ludo Ultra now](https://ludo-ultra-lwwx.onrender.com)** (if nobody has played for a while, the first load takes about a minute)

A complete Ludo game for the browser: play the computer, pass one device around, or play online with friends and strangers.
React and SVG on the front, an authoritative Node server behind it, and one shared rules engine for every mode.

## Play it

Needs Node 22 or newer. No database to install: development uses an embedded PostgreSQL (PGlite) stored in `.data/`.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. To play online with yourself, open a second private window.

For production, one process serves the game, the REST API and the sockets:

```bash
npm run build && npm start
```

Or with PostgreSQL 16 in containers:

```bash
POSTGRES_PASSWORD=change-me docker compose up --build
```

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/DPR23/ludoultra)

The button creates the game server and its PostgreSQL database on Render's free plan, as described in `render.yaml`. Two things
to know about that plan: the server sleeps after 15 minutes without visitors, so the next one waits about a minute, and **the
free database is deleted after 30 days**. For lasting profiles, switch to a paid plan or set `DATABASE_URL` to another PostgreSQL.

Any host that runs a Docker image as **one** long-lived process works too: set `DATABASE_URL`, `PORT` and, behind a proxy,
`TRUST_PROXY`. Do not run several copies at once; rooms and matchmaking live in memory.

## What is in it

| Area | Details |
| --- | --- |
| Modes | vs computer (easy, medium, hard), pass and play, private rooms with a 6-character code or link, matchmaking, spectating |
| Rule sets | Classic, Quick, Blitz, Fortress (two of your tokens on one square form a wall) |
| Progress | coins, XP and levels, 7-day rewards, 12 achievements, match history, leaderboards |
| Collection | 8 dice, 6 token sets, 6 boards, 12 avatars. Earned with play only; there are no real-money purchases |
| Comfort | sound, music and vibration controls, reduced motion, colour shapes, game speed, keyboard play, resume after reload |

Coming soon, and labelled so in the game: tournaments. The bracket logic exists and is tested (`packages/shared/src/tournament.ts`).

## How it is built

```
packages/engine   rules as a pure reducer: no clock, no randomness, no UI
packages/ai       computer players
packages/shared   dice stream, catalogue, economy, network protocol and validation
apps/web          React client
apps/server       Express, Socket.IO, PostgreSQL or PGlite
e2e               Playwright tests against the production build
```

- **The server decides.** Clients send intents ("roll", "move token 2"). The server rolls, checks and broadcasts.
- **Dice can be checked.** Each match has one secret seed. Online, its SHA-256 is published before the first roll and the seed is
  revealed at the end; "Verify dice" on the result screen recomputes every roll.
- **Solo rewards are checked too.** The server replays the finished match, including every computer move, before paying.
- **Offline still works.** Without a server the game uses a separate profile on the device and says so.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the module notes in [docs/integration](docs/integration).

## Tests

| Command | Runs |
| --- | --- |
| `npm run typecheck` | TypeScript over the whole repository |
| `npm test` | engine, economy, AI, server and client tests |
| `npm run build && npm run test:e2e` | the production build in a real browser, including two players in one room |

The browser tests need Playwright's Chromium once: `npx playwright install chromium`.

## Configuration

All optional, see `.env.example`: `PORT` (4000), `DATABASE_URL`, `PGLITE_DIR`, `LOG_LEVEL`, `CORS_ORIGINS`, `TRUST_PROXY`,
`MATCHMAKING_FILL_MS`, `RECONNECT_GRACE_MS`, `RATE_LIMIT_SCALE`, `SOLO_DAILY_CAP`.

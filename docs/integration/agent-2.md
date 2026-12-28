# Agent 2 - interface and graphics

Tests: `npx vitest run --project web apps/web/test/ui`.

## Routes (`app/router.tsx`)

| Path | Screen |
| --- | --- |
| `/` | Home: continue card, daily reward, modes |
| `/play`, `/play/solo`, `/play/local` | mode list, setup vs computer, setup pass and play |
| `/online` (`?tab=room` puts the room card first) | quick match and searching state, create / join / watch |
| `/room/:code` (`?watch=1` joins as spectator) | lobby; opening the link joins |
| `/match` | game; without a controller it resumes the saved match, or waits for the server session, else goes to `/play` |
| `/result` | places, rewards, statistics, rematch, dice check; without a finished match it goes to `/` or `/match` |
| `/profile`, `/shop`, `/rewards`, `/leaderboard`, `/settings`, `/how-to-play` | |
| anything else | not found, with ways back |

`/dev/gallery` (dev server only) shows all artwork. In dev, `window.__ludo` holds the stores and the router, for scripts.
The standalone build uses a memory router and labels online play as not available.

## Behaviour worth knowing

* `useFollowOnlineMatch` opens `/match` when a **new** online controller is attached. Navigating away does not bounce back.
* Leaving: solo and local only `clear()`, so "Continue" stays; online also calls `leave()`. The store is cleared after the
  game screen has unmounted - earlier, `/match` would restore the match that is being left. Browser back asks first.
* Unmounting the lobby gives up the seat after 250 ms, unless the match has started.
* Callouts carry the actor's avatar and name; an icon, not a colour, says good or bad. They vanish when a token must be picked.
* The room around the board follows the equipped board (`BOARD_THEME_SPECS[theme].room`), only on `/match`.
* `gameLayout(w, h)` is pure: upright screens stack, wide ones (ratio above 1.12) put players beside the board.

## Components for others

* `components/art`: `TokenArt`, `Avatar`, `Logo`, `HeroBoard`, `ModeArt`, `Coin`, `RankBadge`, `LevelBadge`, `Trophy`, `Chest`, `DieArt`, `AchievementArt`
* `components/board`: `Board` (children cover the 15 x 15 field exactly), `BoardArt`, `MiniBoard`, `roomVars(theme)`
* `components/ui`: buttons, `Modal`, `ConfirmDialog`, `SegmentedControl`, `RadioCards`, `Toggle`, `Slider`, `Stepper`, `TextField`, `CodeInput`, `Tabs`, `toast()`
* CSS: `.plate` (cream), `.tray` (teal), `.well` (recess); `data-seat-color="red"` sets `--seat`, `--seat-light`, `--seat-dark`, `--seat-ink`.

## data-testid

play-button, mode-solo, mode-local, mode-online, mode-room, mode-join, open-profile, open-settings, open-daily, start-match,
seat-0..3 (game and lobby), menu-button, leave-match, confirm-leave, callout, quick-match, cancel-search, create-room,
join-code-input, join-room, watch-room, room-code, add-bot, ready-button, start-room, result-screen, rematch-button, verify-dice,
claim-daily, toggle-sound, toggle-music. From Agent 3: roll-dice, token-S-T, token-layer, reaction-bubble.

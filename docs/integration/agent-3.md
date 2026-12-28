# Agent 3 - presentation, motion, sound

Status: complete. Tests: `npx vitest run --project web apps/web/test/fx apps/web/test/audio`.
Everything is exported from `apps/web/src/fx` and `apps/web/src/audio`.

## Presentation

`const { snapshot, view } = usePresentation(controller)`; draw the board from `view`, never from `snapshot.state`.

* `fx/PresentationQueue.ts` holds the timeline (no React, no DOM; clock, visibility and sound are injected). Each
  `MatchStep` is compiled into beats; when the last beat ends it calls `controller.presented(seq)`, exactly once per step.
* `view.roll()` starts the die at once and `view.select(token)` locks the choice at once. If nothing comes back in 1.2 s
  (local) or 5 s (online) the player gets the button back. Always use these two, not `controller.roll()/move()`: they
  ignore double taps and moves that are not legal at this moment.
* `canRoll` / `mustMove` are false while anything animates and while `snapshot.link === 'reconnecting'`.
* `view.finished` turns true after the winning animation: open the result screen then.
* Auto-move (`settings.autoMove`) is handled here for every controller: one legal token, or several on one square.
* Falling behind: more than 2 waiting steps play faster and faster; more than 14 glide to the newest state. When no seat
  on this device is still playing, more than 3 waiting steps glide (bots settling the last places): HUD and die hold
  still, only important sounds are heard, and the deciding move is always played properly. Hidden tab: no animation, steps
  are acknowledged at once, and the newest state is on screen when the player returns.
* The returned view is a `StageView`: `Presentation` plus `state` (as displayed), `bursts`, `chosen`, `cut`, and per-token
  `motion`. Plain `Presentation` objects also work with `TokenLayer`.

| Beat | ms at normal | Reduced motion |
| --- | --- | --- |
| die in the air (minimum once the answer is known) | 520 (200) | 200 (80) |
| die shows its value | 220 | 160 |
| hop, per square | 150 | whole move: 200, one fade |
| leave the yard / last hop into home | 380 / 440 | 200 |
| hold after arriving home | 360 | 260 |
| capture (+90 per extra victim) | 600 | 260 |
| extra roll | 160 | same |
| no moves / three sixes (reading time) | 560 / 900 | same |
| turn change | 250 | same |
| player finishes / game over | 700 / 1300 | same |

Speed setting: relaxed x1.25, fast x0.6. All numbers live in `fx/timing.ts`.

## Components

* `TokenLayer` fills its positioned parent (the 15 x 15 grid itself, without the frame). The layer ignores pointers except
  on movable tokens. Every token has `data-testid="token-<seat>-<token>"`, `data-movable="true|false"`, `data-steps="<displayed>"`.
  All are `<button>`; the ones that cannot move are disabled. Touch areas are at least 44 px and never overlap.
  Fortress walls carry `data-testid="wall-<seat>-<cell>"`. Do not put `overflow: hidden` on the board: pieces jump over it.
* `Dice`: keeps lying as it fell when `value` becomes null. It leaps about half its size above its box and the hint halo
  reaches 24% beyond it, so leave that uncovered. `data-testid="roll-dice"` exists only when `onRoll` is given.
* `ReactionBubble`: put it in a zero-size anchor at the middle of the avatar; it opens towards `side`, slides back inside
  the window and is gone after `BUBBLE_MS` (2.5 s). Remove it no earlier. `EmoteArt` takes optional `seat` and `still`.
* `Confetti`: three volleys, then stops by itself. Fires again when `active` goes false and true.
* `ScreenTransition`: the old screen is removed in the same commit and only the new one is animated, 260 ms. A key seen before counts as "back".
* `RewardReveal`: inherits its text colour. It reads lifetime XP from the profile store; pass `xpAfter` to be exact.
* `AnimatedNumber`: optional `from`, `ms`, `format`. `LoadingScreen`: `label`.
* Keyboard: the die and the first movable token take focus by themselves, only for players using the keyboard and only when nothing else has it.

## Sound

* `initAudio()` once at startup. The context is created by the first gesture; before that every call does nothing.
* `setMusic('menu' | 'match' | null)` may be called at any time and as often as you like. Settings are followed live.
* The queue already plays: dice, six, release, step, land-safe, capture, home, my-turn, pass, victory, defeat.
  `RewardReveal` plays coin, level-up and unlock. Do not play these again from a screen.
* Everything is tuned to D, music and effects alike. Levels: `TRIM` in `audio/sfx.ts`, `level` in `audio/music.ts`.

## Dev harness

`cd apps/web && npx vite --config src/fx/dev/vite.config.ts`, then
`http://localhost:5183/src/fx/dev/harness.html?view=board|dice|emotes|reward|confetti|screen|loading&o={json}` (options: `DemoOptions` in
`fx/dev/DemoController.ts`). In the console: `__c` the controller, `__audio.sfxLevels()` the loudness report. Nothing in the app imports `fx/dev`.

## Gotchas

* No CSS `perspective` above the die: Chromium then paints its faces at 1x density and they look soft on phones.
* The board layer uses container query units (`cqw`), so it must have a definite size. In jsdom there is no layout and no
  `element.animate`; tokens are then simply placed.

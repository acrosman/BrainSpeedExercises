# app/

The renderer shell, shared components, styles, and the preload and progress modules. Everything
here except `preload.js`, `progress/`, `settings/`, and `menu/` runs in the renderer. Components are documented in
[components/CLAUDE.md](components/CLAUDE.md) and game plugins in
[games/CLAUDE.md](games/CLAUDE.md).

## Shell page (`index.html`)

Static structure that `interface.js` wires up by ID:

- A "Skip to games" link targeting `#game-selector`. Any rebuilt selector must keep that ID.
- `<header>`, `<nav aria-label="Game selection">`, and `<footer>`.
- `#settings-panel`: the Settings modal, wired by `components/settingsPanel.js`.
- `<main id="game-container">`: holds `<section id="game-selector">` on the menu. While a game
  is running, it holds the game's HTML instead.
- `#play-time-bar`: today's total play time and the `#view-history-btn` button. It is hidden
  while a game is running.
- `#history-panel`: the History modal. It contains `#history-panel-body`, which is rebuilt on
  every open, the close button, and the Clear History confirmation zone
  (`#clear-history-confirm`).

The CSP meta tag is `default-src 'self'; script-src 'self'`, which blocks inline scripts and
styles. Build DOM nodes instead, as `gameCard.js` and `historyView.js` do.

## Renderer shell (`interface.js`)

On `DOMContentLoaded` it:

1. Creates a shared `sr-only` `aria-live` announcer used for shell-level messages.
2. Registers the `app:before-quit` handler. It awaits `activePlugin.stop()`, then invokes
   `app:quit-ready`, after `flushScores()` and `flushSettings()`.
3. Loads the settings, applies the master volume, and wires the Settings dialog to
   `app:open-settings`.
4. Loads progress for the `'default'` player and the game manifests, and renders one
   `createGameCard` per manifest.
5. Listens for `game:select` (dispatched by a game card). It removes the selector, hides the
   play-time bar, remembers the game ID, and loads the game (`loadAndInitGame`), passing
   `createGameContext(manifest)` to `init()`. After
   `init()`, focus moves to the game's title `<h2>` (`focusHeading`).
6. Listens for `bsx:return-to-main-menu`. It clears the container, removes the game's
   stylesheet (`#active-game-stylesheet`), rebuilds `#game-selector` **inside
   `#game-container`**, reloads progress and manifests, and refreshes the cards, play-time bar,
   and History button handler. When it returns from a game, `focusGameCard` moves focus to the
   Play button of that game's card (found by `data-game-id`). After Clear History no game was
   open, so focus stays on View History.

Each of these screen changes removes or hides the control that had focus. Without a new
target, focus falls to `<body>` and a screen reader announces nothing (WCAG 2.4.3). Any new
screen change must move focus too.

The selector is built twice: once from `index.html` and again in the return-to-menu handler.
Any menu change must keep both paths identical, including the `game:select` listener.

Keep `interface.js` limited to connecting pieces together. Put rendering in `components/`.

## Components (`components/`)

Shared renderer services and UI for the shell and the games. Every module, its API, and the
rules for writing one are in [components/CLAUDE.md](components/CLAUDE.md).

## Modal pattern (History panel)

`openHistoryPanel` rebuilds the panel body and then shows it. It sets `inert` and
`aria-hidden="true"` on every other `body > *`, and moves focus to the close button.
`closeHistoryPanel` reverses both. The panel closes on the close button, a backdrop click, or
Escape. Clear History first shows an inline confirmation; confirming it clears the data and then
fires `bsx:return-to-main-menu` so the menu rebuilds. Build any new modal the same way. A
modal that is not a direct child of `<body>`, such as the tutorial overlay, must make the
siblings at every level inert instead (see "Slides" in
[components/CLAUDE.md](components/CLAUDE.md)).

The Settings dialog reuses the `.history-panel*` modal classes. It has no button on
the page: it opens from the application menu (see "Application menu"), so it returns focus to
whatever had it, or to the screen's heading if that control is gone. Because it can open during
a game, it also stops `keydown` from reaching the games' `document` listeners, and it pauses the
game (see `gamePause.js` in [components/CLAUDE.md](components/CLAUDE.md)). Closing it during play
shows the `#resume-countdown` modal before the game continues.

## Styles (`style.css`, `styles/`)

**Design motif: Field Notebook.** The app looks like a naturalist's notebook: warm paper
backgrounds, ink-green text, and a clay accent for eyebrow labels and markers, with hairline
rules and soft warm shadows. Fraunces sets names and numbers (the wordmark, game titles,
"Session Ended", tutorial titles, stats, and results). Atkinson Hyperlegible Next sets
everything meant for reading. Pen blue is kept for focus rings and the tutorial marker, and
forest for primary actions. The notebook styles the chrome only: it never touches stimuli,
which keep their own frozen `--stim-*` colors (see below and
[games/CLAUDE.md](games/CLAUDE.md)).

`style.css` only `@import`s the sub-files, in this order: `fonts` → `variables` → `base` →
`layout` → `game-card` → `history` → `game-shared` → `settings`.

| File | Contents |
| --- | --- |
| `fonts.css` | `@font-face` rules for the bundled fonts in `app/fonts/` (Fraunces, Atkinson Hyperlegible Next; OFL licenses alongside). The CSP blocks font CDNs, so fonts must be bundled |
| `variables.css` | All design tokens: theme colors (backgrounds, text, accent, borders, focus ring, buttons, status, answer feedback and selection, results, tutorial marker and callouts, trend, charts), then type (`--font-display`, `--font-body`), radii, shadows, spacing, transitions, and the `--stim-*` stimulus surfaces |
| `base.css` | Reset, body defaults, `.sr-only`, `.eyebrow`, `kbd` key caps, global focus ring |
| `layout.css` | Paper masthead (`.masthead__title`), nav, main, footer, game-selector grid |
| `game-card.css` | Game cards (specimen plates: framed thumbnail, stats list, Play button) and the play-time ledger strip |
| `history.css` | History modal (uses `--scrim` for its backdrop), charts, table |
| `game-shared.css` | Shared game title rule, stats strip (`.game-hud`), welcome panel and its photosensitivity warning (`.game-flash-warning`), end panel, results ledger, buttons, trend chart, tutorial overlay, callout halo (`.tutorial-callout`), practice coach and marker |
| `settings.css` | The Settings dialog's width and slider |

- Use `var(--token)` instead of hard-coded colors, radii, or transitions. When you add a token
  to `variables.css`, record its contrast ratio in a comment, as the text tokens do. All
  pairings must meet WCAG AA.
- Theme colors live in one group at the top of `variables.css`, so a dark theme can override only
  that group. Its subgroups:
  - surfaces and ink: `--bg-*` (paper, card, sunken), `--text-*`, `--accent` (clay),
    `--border-*`, `--focus-ring` (pen blue), and `--scrim` for modal backdrops;
  - actions: `--btn-primary-*` (forest), `--btn-secondary-*` (outlined ink), and
    `--btn-danger-*` (Clear History only);
  - status: `--color-*` warning and danger;
  - game chrome: `--feedback-correct-*`, `--feedback-wrong-*`, and `--selected-bg` for answer
    states; `--game-results-*`; `--tutorial-marker`; `--callout-1..5` and `--callout-halo` for
    tutorial screenshot callouts; `--trend-*`, including `--trend-line` and `--trend-line-max`;
  - charts: `--chart-color-0..9` and `--chart-color-total`.
- `--stim-*` tokens hold the colors and corners of stimulus surfaces (what the player sees during
  a trial). They are frozen: changing them changes difficulty and makes saved thresholds
  incomparable. Never retune them with the theme, and never style a stimulus surface with a theme
  token.
- History chart series use `--chart-color-0` through `--chart-color-9`, applied through
  `history-chart__bar--color-N` classes. Games beyond ten reuse the colors from the start.
  To add slots, change the CSS and `COLOR_SLOT_COUNT` in `historyView.js` together.
- Game-specific styles belong in the game's own `style.css`. The shell adds it when the game
  loads and removes it when the player leaves.
- Reduced motion: every stylesheet that adds a hover lift, press shift, or decorative
  animation turns it off in its own `@media (prefers-reduced-motion: reduce)` block at the end
  of that file. A central block in `base.css` would lose to the later imports at equal
  specificity. Never turn off a stimulus animation or transition (flashes, pulses, card flips):
  those are part of the trial.

## Preload (`preload.js`)

This is a CommonJS module. It exposes exactly two functions:

- `window.api.invoke(channel, data)`: rejects with `Blocked IPC channel` if the channel is not in
  its allowlist.
- `window.api.receive(channel, cb)`: registers a listener, which fires once for
  `app:before-quit` and every time for `app:open-settings`. It silently ignores channels that are not in its receive allowlist.

Do not expose anything else on `window.api`.

## Application menu (`menu/appMenu.js`)

`buildMenuTemplate` runs in the main process and replaces Electron's default menu. Settings
(Cmd+, or Ctrl+,) is in the app menu on macOS and the File menu elsewhere. Choosing it sends
`app:open-settings`; `openSettings` in `main.js` first creates a window if macOS has none open.

## Settings persistence (`settings/settingsManager.js`)

This runs in the main process only, behind the `settings:*` IPC handlers. It reads and writes
`<userData>/settings.json` atomically. A missing or corrupt file loads as `{}`. Settings of
renamed games load under their current IDs (`migrateSettings`). Defaults and per-setting
validation live in `components/settingsService.js`.

## Progress persistence (`progress/progressManager.js`)

This runs in the main process only. It is reached through the `progress:*` IPC handlers.

- Each player's file is `<userData>/<playerId>.json`. `validatePlayerId` rejects empty IDs and
  any ID containing `..`, `/`, or `\`. Keep that check on every entry point.
- `loadProgress` returns a default `{ playerId, lastUpdated, games: {} }` when the file does not
  exist, and **throws** on corrupt JSON. The shell treats a failed load as empty progress.
- `loadProgress` also moves the records of renamed games to their current IDs
  (`migrateProgress`; see "Renaming a game" in [games/CLAUDE.md](games/CLAUDE.md)).
- `saveProgress` stamps `lastUpdated`, writes `<file>.tmp`, and renames it over the old file so
  a crash cannot leave a half-written file. Keep writes atomic.
- `resetProgress` deletes the file and does not treat a missing file as an error.

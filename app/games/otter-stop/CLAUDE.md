# Otter Stop (`otter-stop`)

A go/no-go task that trains inhibitory control. Otter images ("go") flash in quick succession,
and the player presses Space (or clicks) for each one. When the fish ("no-go") appears, the
player must hold back.

CSS classes and element IDs use the `os-` prefix.

## Stimuli and assets

- Go images are the files in `images/go/`, discovered at init by `loadGoImages()` through
  `games:listImages` and passed to `game.setGoKeys()`. Go keys are **full file names**, such as
  `go-1.png`. The defaults in `GO_KEYS` are used until the list arrives or if it is empty. To add
  an otter, drop a PNG/JPEG into `images/go/`; no code change is needed.
- The no-go key is `'no-go'`, which resolves to `images/no-go.png`. Feedback images are
  `images/success.png` and `images/failure.png`.
- `GO_KEYS` and `IMAGE_KEYS` are exported `let` bindings that `setGoKeys` reassigns. Import them
  as live bindings; do not copy them.

## Screen and stimulus surfaces

The stats row uses the shared `.game-hud` classes next to `.os-stats`, `.os-stats-live`, and
`.os-stat` (see [../CLAUDE.md](../CLAUDE.md)). The result captions on the feedback overlay use
`--feedback-correct-text` and `--feedback-wrong-text`.

Stimulus surfaces keep their own colors and never take theme tokens:

- `.os-stimulus`: `--stim-surface` background, a 3px `--stim-frame` border, and 12px corners.
  It is also the response target (click or Space).
- `.os-stimulus__img`: the otter and fish images, and the 80ms opacity fade between trials.
- `.os-feedback`: the `rgba(255, 255, 255, 0.93)` overlay and the success and failure images.

## Trial logic (`game.js`)

- `pickNextImage()` shows a run of go images and then one no-go. Run length is random in
  `[0, 5 + level]` (0 means the fish comes next). After any wrong outcome, `forceGoNext`
  guarantees the next stimulus is a go image.
- `recordResponse(isNoGo, spacePressed)` scores the trial:
  - Go + press: correct.
  - No-go + no press: correct, and **the only outcome that counts toward the level-up streak**.
  - Go + no press: a miss.
  - No-go + press: a no-go hit.

  The HUD and the end panel show no-go hits and misses together as one "Errors" count
  (`getErrors()`); the tutorial's practice feedback still tells them apart.

  Three wrong in a row costs two levels.
- The display interval is `1500 × 0.88^level` ms, with a floor of 150 ms. The trend chart
  marks the level as the maximum from the floor on (level 19), although runs keep getting
  longer.
- Go reaction times feed `getAverageResponseMs()`. The UI refreshes the average only after a
  no-go trial.
- `sessionBestScore` deliberately survives `initGame()`.

## Controller (`index.js`)

`playTrials(run)` plays any `TrialRun`: `next()` gives each stimulus (`null` ends the run) and
`record(stimulus, pressed, responseMs)` scores it. A session plays `SESSION_TRIALS`, which
picks from and records to `game.js`. `stopTrials()` ends a run and is the cleanup that
`init()`, `stop()`, and `reset()` share.

`beginTrial` shows the stimulus for its `displayMs` (`null` waits for a press). Space or a
click on the stimulus (`respond`) ends the trial early. `endTrial` records the result. Feedback
(800 ms) appears only after a no-go trial or a missed go. Trials are separated by a 120 ms
`ISI_MS`. Only one of these timeouts is pending at a time, so they share `_timer`. The Space
listener is attached only while a run is playing. A session starts with focus on the stimulus
(`#os-stimulus`).

A pause hides the stimulus and `next()` is called again afterward. `SESSION_TRIALS` then picks a
new one. The practice run moves on only in `record()`, so it shows the same one again.

## Tutorial

See [tutorial/CLAUDE.md](tutorial/CLAUDE.md). Practice rounds use `isCorrectResponse`,
`createPracticeSequence(round)`, and `getIntervalMs(level)`, none of which change game state.

`stop()` with no session running returns the idle result without saving. During the tutorial
it cancels the tutorial and returns to the welcome panel.

## Saved fields

`score`, `sessionDurationMs`, and `level`. `lowestDisplayTime` is the current interval.
`maxSequenceLength` (max) is passed through `extraFields`.

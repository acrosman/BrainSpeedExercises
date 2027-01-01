# Card Rat (`card-rat`)

A go/no-go reaction task modeled on Egyptian Rat Screw. Cards are dealt one at a time on a timer.
The player "slaps" (Space or click) only on trigger cards:

- **Pair:** same rank as the previous card.
- **Sandwich:** same rank as the card two back, with a different card between them.
- **Joker:** any joker.

A joker never forms a pair or sandwich with a card next to it.

## Files

- `game.js`: builds a 55-card deck (52 + `joker1..3`), reshuffles after each full pass
  (`deckPasses`), and detects triggers. `dealNextCard()` sets `deckExhausted` on the last card
  of a pass; the controller then calls `shuffleForNextPass()`, which only replaces the deck.
  The last card stays current through the shuffle, so slaps on it score as usual, and pairs
  and sandwiches carry across into the new pass.
  `dealNextCard()` first calls `finalizeCurrentCard()`, so **a miss is scored when the next
  card is dealt**, not when a timer fires.
  `respondToCurrentCard()` returns `'hit' | 'false-alarm' | 'ignored'`. A second slap on the
  same trigger returns `'ignored'`. A late slap is also `'ignored'`: when the previous card was a
  missed trigger and the current card is not a trigger, the first slap on it scores nothing,
  since the miss already counted (`lateSlapPending`). Further slaps on that card are false
  alarms. If the current card is itself a trigger, the slap is a hit. `getSlapReason()` is the pure trigger check
  (`'joker' | 'pair' | 'sandwich' | null`) that `dealNextCard()` and practice rounds share.
  `PRACTICE_SEQUENCES` / `getPracticeSequence(round)` hold the scripted practice cards.
- `cardSvg.js`: despite the name, it has no SVG. It returns CSS background-position styles that
  cut cards out of `images/cards-sprite.png`, plus the paths for the joker and card-back PNGs.
  The sprite geometry constants must match that image exactly. Update them together if the
  sprite changes.
- `tutorial/`: the first-run tutorial. See [tutorial/CLAUDE.md](tutorial/CLAUDE.md).

## Shuffling between passes

After the last card's display time, `beginShuffle()` in `index.js` shuffles a new deck and sets
the status line to "Shuffling"; the last card stays on the table. After `SHUFFLE_PAUSE_MS`,
`playShuffle()` wiggles the deck card (`card-rat__card--shuffling`, off under reduced motion)
and plays `playShuffleSound()` unless Card sound is off. The next deal comes
`SHUFFLE_DURATION_MS` later. Both steps run on `_dealTimer`, so End Game cancels them.

## Pausing

The deck order matters, so a pause does not replace the card on the table: it gets its full
display time again. A pause during the shuffle replays the whole shuffle.

## Difficulty

Display time per card is `round(1400 × 0.85^level)`, with a floor of 120 ms and a maximum level
of 50. Hits count as correct. Misses and false alarms both count as wrong, so the standard
3-up / 3-down staircase applies to both.

Each hit, miss, and false alarm adds a point to the level history (`speedLevel + 1`). The trend
chart marks the level as the maximum once display time reaches the 120 ms floor (level 17),
since the levels above it are no faster.

## Saved fields

`score`, `sessionDurationMs`, and `lowestDisplayTime`, plus `bestTriggerHits` (max) through
`extraFields`. It does not save `level`.

## Controls

A `document`-level Space listener (`attachGlobalKeyListener` / `detachGlobalKeyListener`) makes
Space work wherever focus is. The reaction-zone button also slaps when clicked. A checkbox toggles
the hint text under the cards (`updateHintVisibility()`). Both checkboxes are saved as the
`cardSound` and `showHints` settings. A session starts with focus on the
reaction zone. The Space handler calls `preventDefault()`, so Space on the focused button counts
once, not twice.

## Screen and stimulus surfaces

The stats row uses the shared `.game-hud` classes next to `.card-rat__stats` and
`.card-rat__stats-live` (see [../CLAUDE.md](../CLAUDE.md)). The setting checkboxes take the
primary forest color through `accent-color`.

Stimulus surfaces keep their own colors and never take theme tokens:

- `.card-rat__card`: the `#f8f4e8` card face, its 14px corners, and its shadow, plus the card
  images cut from `images/cards-sprite.png` and the joker and card-back PNGs.
- `.card-rat__card--deck`: the rotated deck card.
- `.card-rat__reaction-zone`: a transparent button around the cards; keep it unstyled so it
  does not frame the stimulus.


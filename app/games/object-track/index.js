/**
 * index.js — Object Track game plugin entry point.
 *
 * Handles DOM wiring, animation loop, phase transitions, and plugin lifecycle.
 * Pure game logic lives in game.js.
 *
 * @file Object Track plugin (UI/controller layer).
 */

import * as game from './game.js';
import { saveScore } from '../../components/scoreService.js';
import * as gameClock from '../../components/gameClock.js';
import * as timerService from '../../components/timerService.js';
import { playSuccessSound, playFailureSound } from '../../components/audioService.js';
import {
  focusHeading,
  keepFocusInside,
  returnToMainMenu,
} from '../../components/gameUtils.js';
import { renderTrendChart } from '../../components/trendChartService.js';
import {
  finishPracticeRound,
  guidePracticeResponse,
  isPracticing,
  promptPracticeResponse,
  setPracticeControls,
  tutorial,
} from './tutorial/tutorial.js';

// ── Exported constants ────────────────────────────────────────────────────────

/** Duration (ms) targets are highlighted before tracking begins. */
export const MARKING_DURATION_MS = 2000;

/** Duration (ms) feedback is shown before the next round begins. */
export const FEEDBACK_DURATION_MS = 1500;

/**
 * Background image filenames for the arena (populated at runtime by
 * loadBackgroundImages via the games:listImages IPC channel).
 * Starts empty; the arena falls back to its CSS background-color.
 *
 * @type {string[]}
 */
export const ARENA_BACKGROUNDS = [];

/** Color palettes for the circles (hi/mid/lo gradient stops). */
export const CIRCLE_PALETTES = [
  { hi: '#7ec8f7', mid: '#1a73c8', lo: '#0a3a6e' },
  { hi: '#7de88b', mid: '#24943a', lo: '#0a4d1a' },
  { hi: '#c89af5', mid: '#8b3fd4', lo: '#4a1470' },
  { hi: '#f78080', mid: '#d42020', lo: '#701010' },
  { hi: '#ffd975', mid: '#e0a000', lo: '#7a5600' },
  { hi: '#5de8e8', mid: '#15adad', lo: '#075757' },
];

// ── Private constants ─────────────────────────────────────────────────────────

/** Base URL path for game assets (used when setting background images). */
const GAME_ASSET_BASE = './games/object-track/images/bg/';

// ── Private DOM references ────────────────────────────────────────────────────

/** @type {HTMLElement|null} */
let _container = null;
/** @type {HTMLElement|null} */
let _instructionsEl = null;
/** @type {HTMLElement|null} */
let _playAreaEl = null;
/** @type {HTMLElement|null} */
let _endPanelEl = null;
/** @type {HTMLElement|null} */
let _arenaEl = null;
/** @type {HTMLElement|null} */
let _scoreEl = null;
/** @type {HTMLElement|null} */
let _levelEl = null;
/** @type {HTMLElement|null} */
let _roundEl = null;
/** @type {HTMLElement|null} */
let _phaseLabel = null;
/** @type {HTMLElement|null} */
let _feedbackEl = null;
/** @type {HTMLButtonElement|null} */
let _stopBtn = null;
/** @type {HTMLButtonElement|null} */
let _startBtn = null;
/** @type {HTMLButtonElement|null} */
let _replayTutorialBtn = null;
/** @type {HTMLButtonElement|null} */
let _playAgainBtn = null;
/** @type {HTMLButtonElement|null} */
let _returnBtn = null;
/** @type {HTMLElement|null} */
let _finalScoreEl = null;
/** @type {HTMLElement|null} */
let _finalLevelEl = null;
/** @type {HTMLElement|null} */
let _finalRoundsEl = null;
/** @type {HTMLElement|null} */
let _sessionTimerEl = null;
/** @type {SVGPolylineElement|null} */
let _trendLineEl = null;
/** @type {SVGPathElement|null} */
let _trendMaxLineEl = null;
/** @type {HTMLElement|null} */
let _trendEmptyEl = null;
/** @type {HTMLElement|null} */
let _trendLatestEl = null;

// ── Private state ─────────────────────────────────────────────────────────────

/** @type {Array<object>} Circles of the round in progress, as last moved by stepCircles. */
let _roundCircles = [];

/** @type {number} How long (ms) the round in progress tracks before the response phase. */
let _trackingDurationMs = 0;

/** @type {Set<number>} Circle IDs selected by the player during response phase. */
let _selectedIds = new Set();

/** @type {number|null} requestAnimationFrame handle. */
let _rafHandle = null;

/** @type {ReturnType<typeof setInterval>|null} Blink interval handle. */
let _blinkInterval = null;

/** @type {import('../../components/gameClock.js').GameTimer|null} Feedback phase timer handle. */
let _feedbackTimer = null;

/** @type {import('../../components/gameClock.js').GameTimer|null} Tracking phase timer handle. */
let _trackingTimer = null;

/** @type {import('../../components/gameClock.js').GameTimer|null} Marking phase timer handle. */
let _markingTimer = null;

/** @type {number|null} Timestamp of the previous animation frame. */
let _lastFrameMs = null;

/** @type {{ hi: string, mid: string, lo: string }} Current circle color palette. */
let _currentPalette = CIRCLE_PALETTES[0];

/** @type {number} Number of targets for the current round (cached at response phase entry). */
let _numTargets = 0;

// ── Timer management ──────────────────────────────────────────────────────────

/**
 * Cancel all active timers and animation frames.
 *
 * @returns {void}
 */
export function clearAllTimers() {
  gameClock.endStimulus();
  gameClock.clearTimer(_markingTimer);
  _markingTimer = null;
  gameClock.clearTimer(_trackingTimer);
  _trackingTimer = null;
  gameClock.clearTimer(_feedbackTimer);
  _feedbackTimer = null;
  if (_blinkInterval !== null) { clearInterval(_blinkInterval); _blinkInterval = null; }
  if (_rafHandle !== null) { cancelAnimationFrame(_rafHandle); _rafHandle = null; }
}

// ── Accessibility helpers ─────────────────────────────────────────────────────

/**
 * Post a message to the ARIA live region for screen readers.
 *
 * @param {string} message - Text to announce.
 * @returns {void}
 */
export function announce(message) {
  if (_feedbackEl) _feedbackEl.textContent = message;
}

// ── Stats display ─────────────────────────────────────────────────────────────

/**
 * Refresh the score, level, and round counter elements from game state.
 *
 * @returns {void}
 */
export function updateStats() {
  if (_scoreEl) _scoreEl.textContent = String(game.getScore());
  if (_levelEl) _levelEl.textContent = String(game.getLevel() + 1);
  if (_roundEl) _roundEl.textContent = String(game.getRoundsPlayed() + 1);
}

/**
 * Render the level trend chart with the latest level history.
 *
 * @returns {void}
 */
export function updateTrendChart() {
  renderTrendChart(
    {
      lineEl: _trendLineEl,
      maxLineEl: _trendMaxLineEl,
      emptyEl: _trendEmptyEl,
      latestEl: _trendLatestEl,
    },
    game.getLevelHistory(),
    game.getLevel() + 1,
  );
}

// ── Arena ─────────────────────────────────────────────────────────────────────

/**
 * Measure the arena, falling back to 600×400 when it has no layout (for example in jsdom).
 *
 * @returns {{ width: number, height: number }} Arena dimensions in pixels.
 */
export function getArenaBounds() {
  return {
    width: (_arenaEl && _arenaEl.offsetWidth) || 600,
    height: (_arenaEl && _arenaEl.offsetHeight) || 400,
  };
}

// ── Arena background ──────────────────────────────────────────────────────────

/**
 * Scan the game's `images/bg/` directory via IPC and populate ARENA_BACKGROUNDS
 * with the discovered PNG filenames.
 *
 * Falls back silently when `window.api` is unavailable (e.g. in tests) or the
 * IPC call rejects.
 *
 * @returns {Promise<void>}
 */
export async function loadBackgroundImages() {
  if (typeof window === 'undefined' || !window.api) return;
  try {
    const files = await window.api.invoke('games:listImages', {
      gameId: game.GAME_ID,
      subfolder: 'bg',
    });
    if (files && files.length > 0) {
      ARENA_BACKGROUNDS.length = 0;
      files.forEach((f) => ARENA_BACKGROUNDS.push(f));
    }
  } catch {
    // Silently fall back — arena will use its CSS background-color.
  }
}

/**
 * Apply a random background image to the arena element.
 * No-op when no backgrounds have been loaded.
 *
 * @param {HTMLElement|null} arenaEl - The arena container element.
 * @returns {void}
 */
export function setRandomBackground(arenaEl) {
  if (!arenaEl || ARENA_BACKGROUNDS.length === 0) return;
  const bg = ARENA_BACKGROUNDS[Math.floor(Math.random() * ARENA_BACKGROUNDS.length)];
  arenaEl.style.backgroundImage = `url('${GAME_ASSET_BASE}${bg}')`;
}

// ── Circle rendering ──────────────────────────────────────────────────────────

/**
 * Find the button for a circle ID in the arena.
 *
 * @param {number} id - Circle ID.
 * @returns {HTMLElement|null} The circle's button, or null if it is not rendered.
 */
export function getCircleEl(id) {
  return _arenaEl ? _arenaEl.querySelector(`#mot-circle-${id}`) : null;
}

/**
 * Render circle DOM elements into the arena, replacing any existing content.
 *
 * @param {Array<object>} roundCircles - Circle state array.
 * @returns {void}
 */
export function renderCircles(roundCircles) {
  if (!_arenaEl) return;
  _arenaEl.innerHTML = '';
  roundCircles.forEach((c) => {
    // A native <button> fires `click` on Enter and Space, so keyboard players
    // reach the same arena click handler as mouse players.
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'mot-circle';
    el.id = `mot-circle-${c.id}`;
    el.dataset.circleId = String(c.id);
    el.style.width = `${c.radius * 2}px`;
    el.style.height = `${c.radius * 2}px`;
    el.style.left = `${c.x - c.radius}px`;
    el.style.top = `${c.y - c.radius}px`;
    el.style.setProperty('--mot-c-hi', _currentPalette.hi);
    el.style.setProperty('--mot-c-mid', _currentPalette.mid);
    el.style.setProperty('--mot-c-lo', _currentPalette.lo);
    el.setAttribute('aria-label', `Circle ${c.id + 1}`);
    el.setAttribute('aria-pressed', 'false');
    _arenaEl.appendChild(el);
  });
}

/**
 * Move existing circle elements to their updated positions.
 *
 * @param {Array<object>} roundCircles - Circle state array with updated coordinates.
 * @returns {void}
 */
export function repositionCircleElements(roundCircles) {
  if (!_arenaEl) return;
  roundCircles.forEach((c) => {
    const el = getCircleEl(c.id);
    if (!el) return;
    el.style.left = `${c.x - c.radius}px`;
    el.style.top = `${c.y - c.radius}px`;
  });
}

// ── Target highlighting ───────────────────────────────────────────────────────

/**
 * Add the target-reveal CSS class to all target circles.
 *
 * @returns {void}
 */
export function highlightTargets() {
  if (!_arenaEl) return;
  _roundCircles.forEach((c) => {
    if (!c.isTarget) return;
    const el = getCircleEl(c.id);
    if (el) el.classList.add('mot-circle--target-reveal');
  });
}

/**
 * Remove the target-reveal CSS class from all circles.
 *
 * @returns {void}
 */
export function unhighlightTargets() {
  if (!_arenaEl) return;
  _arenaEl.querySelectorAll('.mot-circle--target-reveal').forEach((el) => {
    el.classList.remove('mot-circle--target-reveal');
  });
}

// ── Tracking animation ────────────────────────────────────────────────────────

/**
 * Start the rAF-driven animation loop and schedule the end of the tracking phase.
 *
 * @param {number} durationMs - How long (ms) the tracking phase should last.
 * @returns {void}
 */
export function startTrackingAnimation(durationMs) {
  _lastFrameMs = null;
  const bounds = getArenaBounds();

  /** @param {number} timestamp - DOMHighResTimeStamp from rAF. */
  const tick = (timestamp) => {
    const delta = _lastFrameMs === null ? 0 : timestamp - _lastFrameMs;
    _lastFrameMs = timestamp;
    _roundCircles = game.stepCircles(_roundCircles, delta, bounds);
    repositionCircleElements(_roundCircles);
    _rafHandle = requestAnimationFrame(tick);
  };

  _rafHandle = requestAnimationFrame(tick);
  _trackingTimer = gameClock.startTimeout(() => {
    stopTrackingAnimation();
    enterResponsePhase();
  }, durationMs);
}

/**
 * Cancel the rAF animation loop and tracking timer.
 *
 * @returns {void}
 */
export function stopTrackingAnimation() {
  if (_rafHandle !== null) { cancelAnimationFrame(_rafHandle); _rafHandle = null; }
  gameClock.clearTimer(_trackingTimer);
  _trackingTimer = null;
}

// ── Response phase ────────────────────────────────────────────────────────────

/**
 * Transition into the response phase where the player selects circles.
 *
 * @returns {void}
 */
export function enterResponsePhase() {
  gameClock.endStimulus();
  _selectedIds = new Set();
  _numTargets = _roundCircles.filter((c) => c.isTarget).length;
  if (_arenaEl) {
    _arenaEl.classList.add('mot-arena--response');
    _arenaEl.addEventListener('click', handleCircleClick);
  }
  if (_phaseLabel) _phaseLabel.textContent = 'Click the targets you tracked!';
  announce('Circles stopped. Click each target you tracked.');
  if (isPracticing()) promptPracticeResponse();
}

/**
 * Handle a click on the arena during the response phase.
 *
 * Toggles the selected state of the clicked circle element. When the
 * player has selected as many circles as there are targets the response
 * is submitted automatically.
 *
 * @param {MouseEvent} event - The click event from the arena.
 * @returns {void}
 */
export function handleCircleClick(event) {
  const el = event.target.closest('.mot-circle');
  if (!el) return;
  const id = Number(el.dataset.circleId);
  if (_selectedIds.has(id)) {
    _selectedIds.delete(id);
    el.classList.remove('mot-circle--selected');
    el.setAttribute('aria-pressed', 'false');
  } else {
    _selectedIds.add(id);
    el.classList.add('mot-circle--selected');
    el.setAttribute('aria-pressed', 'true');
  }
  // Auto-submit once the player has selected all required targets.
  if (_selectedIds.size >= _numTargets) {
    submitResponse();
  } else if (isPracticing()) {
    guidePracticeResponse(_selectedIds);
  }
}

/**
 * Evaluate the player's current selection and transition to feedback. In a practice round
 * nothing is scored: the targets are marked and the tutorial takes the result.
 *
 * @returns {Promise<void>}
 */
export async function submitResponse() {
  if (_arenaEl) {
    _arenaEl.classList.remove('mot-arena--response');
    _arenaEl.removeEventListener('click', handleCircleClick);
  }
  const evalResult = game.evaluateResponse(_roundCircles, _selectedIds);
  _roundCircles.forEach((c) => {
    const el = getCircleEl(c.id);
    if (!el || !c.isTarget) return;
    el.classList.add(_selectedIds.has(c.id) ? 'mot-circle--correct' : 'mot-circle--missed');
  });

  if (isPracticing()) {
    if (_phaseLabel) _phaseLabel.textContent = '';
    if (evalResult.correct) {
      playSuccessSound();
    } else {
      playFailureSound();
    }
    finishPracticeRound(evalResult);
    return;
  }

  game.recordRoundResult(evalResult.correct);
  updateStats();
  updateTrendChart();

  const msg = evalResult.correct
    ? `Perfect! All ${evalResult.totalTargets} targets found!`
    : `${evalResult.correctCount} of ${evalResult.totalTargets} targets found.`;
  announce(msg);
  if (_phaseLabel) {
    _phaseLabel.textContent = evalResult.correct ? 'Correct!' : 'Not quite...';
  }
  if (evalResult.correct) {
    playSuccessSound();
  } else {
    playFailureSound();
  }

  _feedbackTimer = gameClock.startTimeout(() => {
    _feedbackTimer = null;
    beginRound();
  }, FEEDBACK_DURATION_MS);
}

// ── End panel ─────────────────────────────────────────────────────────────────

/**
 * Display the end panel with session results.
 *
 * @param {{ score: number, level: number, roundsPlayed: number }} result - Session summary.
 * @returns {void}
 */
export function showEndPanel(result) {
  if (_playAreaEl) _playAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = false;
  // Move focus off the hidden game area so it does not fall to <body> (WCAG 2.4.3).
  focusHeading(_endPanelEl);
  if (_finalScoreEl) _finalScoreEl.textContent = String(result.score);
  if (_finalLevelEl) _finalLevelEl.textContent = String(result.level + 1);
  if (_finalRoundsEl) _finalRoundsEl.textContent = String(result.roundsPlayed);
}

// ── Round lifecycle ───────────────────────────────────────────────────────────

/**
 * Play a round with `roundCircles`: pick a palette and background, show the circles with
 * their targets highlighted, then track for `trackingDurationMs` and take the response.
 *
 * @param {Array<object>} roundCircles - The round's circles, with their targets chosen.
 * @param {number} trackingDurationMs - How long (ms) the circles move before they stop.
 * @returns {void}
 */
export function playRound(roundCircles, trackingDurationMs) {
  _roundCircles = roundCircles;
  _trackingDurationMs = trackingDurationMs;
  _selectedIds = new Set();
  _currentPalette = CIRCLE_PALETTES[Math.floor(Math.random() * CIRCLE_PALETTES.length)];
  setRandomBackground(_arenaEl);
  unhighlightTargets();
  // Each round replaces the circles, so keep focus in the arena if a circle had it.
  keepFocusInside(_arenaEl, () => renderCircles(_roundCircles));
  if (_phaseLabel) _phaseLabel.textContent = 'Watch for targets!';
  highlightTargets();
  _markingTimer = gameClock.startTimeout(() => endMarkingPhase(), MARKING_DURATION_MS);
}

/**
 * Start a new session round at the current level.
 *
 * @returns {void}
 */
export function beginRound() {
  const level = game.getLevel();
  const bounds = getArenaBounds();
  gameClock.runStimulus(() => {
    playRound(
      game.createRoundCircles(level, bounds.width, bounds.height),
      game.getLevelConfig(level).trackingDurationMs,
    );
  }, cancelRound);
  updateStats();
}

/**
 * End the marking phase: remove highlights and begin the tracking animation.
 *
 * @returns {void}
 */
export function endMarkingPhase() {
  _markingTimer = null;
  unhighlightTargets();
  if (_phaseLabel) _phaseLabel.textContent = 'Track the targets...';
  startTrackingAnimation(_trackingDurationMs);
}

/**
 * Stop the round in progress: cancel its timers and animation and ignore further clicks
 * on the circles.
 *
 * @returns {void}
 */
export function stopRound() {
  clearAllTimers();
  if (_arenaEl) {
    _arenaEl.removeEventListener('click', handleCircleClick);
    _arenaEl.classList.remove('mot-arena--response');
  }
}

/**
 * Cut off a round before the circles stop: leave them where they are, with no targets shown.
 *
 * @returns {void}
 */
function cancelRound() {
  stopRound();
  unhighlightTargets();
}

// ── Plugin lifecycle ──────────────────────────────────────────────────────────

/**
 * Wire up DOM references and attach event listeners.
 *
 * @param {HTMLElement|null} gameContainer - The container element for this game.
 * @returns {void}
 */
function init(gameContainer) {
  _container = gameContainer;
  game.initGame();
  setPracticeControls(PRACTICE_CONTROLS);
  if (!_container) return;

  /** @param {string} id - Element ID to query. */
  const q = (id) => _container.querySelector(id);

  _instructionsEl = q('#mot-instructions');
  _playAreaEl = q('#mot-play-area');
  _endPanelEl = q('#mot-end-panel');
  _arenaEl = q('#mot-arena');
  _scoreEl = q('#mot-score');
  _levelEl = q('#mot-level');
  _roundEl = q('#mot-round');
  _phaseLabel = q('#mot-phase-label');
  _feedbackEl = q('#mot-feedback');
  _stopBtn = q('#mot-stop');
  _startBtn = q('#mot-start');
  _replayTutorialBtn = q('#mot-replay-tutorial');
  _playAgainBtn = q('#mot-play-again');
  _returnBtn = q('#mot-return');
  _finalScoreEl = q('#mot-final-score');
  _finalLevelEl = q('#mot-final-level');
  _finalRoundsEl = q('#mot-final-rounds');
  _sessionTimerEl = q('#mot-session-timer');
  _trendLineEl = q('#mot-trend-line');
  _trendMaxLineEl = q('#mot-trend-max');
  _trendEmptyEl = q('#mot-trend-empty');
  _trendLatestEl = q('#mot-trend-latest');

  if (_startBtn) _startBtn.addEventListener('click', () => { void start(); });
  // Replay always shows the tutorial, then starts a session.
  if (_replayTutorialBtn) {
    _replayTutorialBtn.addEventListener('click', () => {
      void tutorial.replay(tutorialOptions());
    });
  }
  if (_stopBtn) _stopBtn.addEventListener('click', () => stop());
  if (_playAgainBtn) _playAgainBtn.addEventListener('click', () => { reset(); void start(); });
  if (_returnBtn) _returnBtn.addEventListener('click', () => returnToMainMenu());

  // Load background images asynchronously; silently falls back if unavailable.
  loadBackgroundImages();
}

/**
 * Show the game area, with no leftover feedback, in place of the welcome and end panels.
 *
 * @returns {void}
 */
function showGameArea() {
  if (_instructionsEl) _instructionsEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  if (_playAreaEl) _playAreaEl.hidden = false;
  if (_phaseLabel) _phaseLabel.textContent = '';
  announce('');
}

/**
 * Start a gameplay session immediately without tutorial gating.
 *
 * @returns {void}
 */
function beginGameSession() {
  game.startGame();
  timerService.startTimer((elapsedMs) => {
    if (_sessionTimerEl) {
      _sessionTimerEl.textContent = timerService.formatDuration(elapsedMs);
    }
  });
  showGameArea();
  beginRound();
  // The Start or Play Again button is now hidden; move focus into the game (WCAG 2.4.3).
  if (_arenaEl) _arenaEl.focus();
}

/**
 * Round controls the tutorial uses to play practice rounds with the real marking, tracking,
 * and response phases.
 *
 * @type {import('./tutorial/tutorial.js').PracticeRoundControls}
 */
const PRACTICE_CONTROLS = Object.freeze({
  showGameArea,
  getArenaBounds,
  playRound,
  cancelRound,
  stopRound,
  getCircle: getCircleEl,
  announce,
});

/**
 * Options for launching the tutorial from this game.
 *
 * @returns {import('../../components/tutorialLauncher.js').TutorialLaunchOptions}
 */
function tutorialOptions() {
  return { container: _container, onComplete: beginGameSession };
}

/**
 * Start a gameplay session, showing the tutorial first if the player has not seen it.
 *
 * @returns {Promise<void>}
 */
function start() {
  return tutorial.startIfNeeded(tutorialOptions());
}

/**
 * Stop the current session, persist results, and show the end panel.
 *
 * With no session running (on the welcome screen, during the tutorial, or when the app
 * quits after a session ended) there is nothing to save and the screen is left alone,
 * except that leaving a tutorial this way cancels it and returns to the welcome screen.
 *
 * @returns {Promise<{ score: number, level: number, roundsPlayed: number,
 *   duration: number }>} Session summary object.
 */
async function stop() {
  stopRound();
  if (!game.isRunning()) {
    if (tutorial.isActive()) reset();
    return {
      score: game.getScore(),
      level: game.getLevel(),
      roundsPlayed: game.getRoundsPlayed(),
      duration: 0,
    };
  }
  const result = game.stopGame();
  const sessionDurationMs = timerService.stopTimer();
  await saveScore(game.GAME_ID, {
    score: result.score,
    sessionDurationMs,
    level: result.level,
  });
  showEndPanel(result);
  return result;
}

/**
 * Reset the plugin to its initial pre-game state.
 *
 * @returns {void}
 */
function reset() {
  tutorial.cancel();
  stopRound();
  game.initGame();
  timerService.resetTimer();
  if (_arenaEl) _arenaEl.innerHTML = '';
  _roundCircles = [];
  _selectedIds = new Set();
  if (_phaseLabel) _phaseLabel.textContent = '';
  if (_feedbackEl) _feedbackEl.textContent = '';
  if (_sessionTimerEl) _sessionTimerEl.textContent = '00:00';
  if (_instructionsEl) _instructionsEl.hidden = false;
  if (_playAreaEl) _playAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  updateTrendChart();
}

export default {
  name: 'Object Track',
  init,
  start,
  stop,
  reset,
};

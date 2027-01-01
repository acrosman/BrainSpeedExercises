/**
 * index.js — Sound Sweep game plugin entry point.
 *
 * Handles DOM wiring, the sweep playback / response trial cycle, keyboard
 * shortcut interception, feedback, and plugin lifecycle (init / start / stop / reset).
 *
 * Audio synthesis is handled by the centralized audioService. Core game logic
 * (staircase, scoring) lives in game.js.
 *
 * @file Sound Sweep game plugin (UI/controller layer).
 */

import * as game from './game.js';
import { playSweepPair, playFeedbackSound } from '../../components/audioService.js';
import { saveScore } from '../../components/scoreService.js';
import { focusHeading, returnToMainMenu } from '../../components/gameUtils.js';
import * as gameClock from '../../components/gameClock.js';
import * as timerService from '../../components/timerService.js';
import { renderTrendChart } from '../../components/trendChartService.js';
import {
  finishPracticeTrial,
  isPracticing,
  setPracticeControls,
  tutorial,
} from './tutorial/tutorial.js';

// ── Timing constants ──────────────────────────────────────────────────────────

/**
 * Buffer (ms) added after the last sweep ends before response buttons become
 * active. Gives the player a brief moment to orient before responding.
 */
const POST_SWEEP_BUFFER_MS = 150;

/** Pause (ms) between submitting a response and the next trial starting. */
const INTER_TRIAL_DELAY_MS = 500;

// ── DOM element references (populated by init) ────────────────────────────────

/** @type {HTMLElement|null} */
let _container = null;
/** @type {HTMLElement|null} */
let _instructionsEl = null;
/** @type {HTMLElement|null} */
let _gameAreaEl = null;
/** @type {HTMLElement|null} */
let _endPanelEl = null;
/** @type {HTMLElement|null} */
let _feedbackEl = null;
/** @type {HTMLElement|null} */
let _statusEl = null;
/** @type {HTMLElement|null} */
let _levelEl = null;
/** @type {HTMLElement|null} */
let _scoreEl = null;
/** @type {HTMLElement|null} */
let _trialsEl = null;
/** @type {HTMLElement|null} */
let _streakEl = null;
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
/** @type {HTMLElement|null} */
let _finalLevelEl = null;
/** @type {HTMLElement|null} */
let _finalScoreEl = null;
/** @type {HTMLElement|null} */
let _finalTrialsEl = null;
/** @type {HTMLButtonElement|null} */
let _uuBtn = null;
/** @type {HTMLButtonElement|null} */
let _udBtn = null;
/** @type {HTMLButtonElement|null} */
let _duBtn = null;
/** @type {HTMLButtonElement|null} */
let _ddBtn = null;
/** @type {HTMLButtonElement|null} */
let _startBtn = null;
/** @type {HTMLButtonElement|null} */
let _replayTutorialBtn = null;
/** @type {HTMLButtonElement|null} */
let _stopBtn = null;
/** @type {HTMLButtonElement|null} */
let _playAgainBtn = null;
/** @type {HTMLButtonElement|null} */
let _returnBtn = null;
/** @type {HTMLButtonElement|null} */
let _replayBtn = null;

// ── Per-trial state ───────────────────────────────────────────────────────────

/**
 * One trial: the sequence to play and the level timing to play it at.
 *
 * @typedef {{ sequence: string, sweepDurationMs: number, isiMs: number }} Trial
 */

/** The trial being played, kept so Replay repeats it exactly. @type {Trial|null} */
let _currentTrial = null;

/** Whether the player can currently submit a response. */
let _responseEnabled = false;

// ── Async handle references ───────────────────────────────────────────────────

/**
 * Game clock timer for the post-sweep wait before response phase.
 * @type {import('../../components/gameClock.js').GameTimer|null}
 */
let _waitTimer = null;

/**
 * Game clock timer for the inter-trial pause.
 * @type {import('../../components/gameClock.js').GameTimer|null}
 */
let _nextTrialTimer = null;

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Open or close the response phase: the four sequence buttons, the Replay button, and
 * whether answers (clicks or keys) are accepted.
 *
 * Responses are closed during sweep playback and opened once the response
 * phase begins so the player cannot respond prematurely.
 *
 * @param {boolean} enabled
 */
function setResponsesEnabled(enabled) {
  _responseEnabled = enabled;
  [_uuBtn, _udBtn, _duBtn, _ddBtn, _replayBtn].forEach((btn) => {
    if (btn) btn.disabled = !enabled;
  });
}

/**
 * Get the answer button for a sequence.
 *
 * @param {string} sequence - One of game.SEQUENCES.
 * @returns {HTMLButtonElement|null}
 */
function getSequenceButton(sequence) {
  const map = {
    'up-up': _uuBtn, 'up-down': _udBtn, 'down-up': _duBtn, 'down-down': _ddBtn,
  };
  return map[sequence] || null;
}

/**
 * Post a status message to the assertive live region (`#ss-status`).
 *
 * Writing to a single live region avoids duplicate screen-reader announcements
 * that would occur when both `#ss-status` (assertive parent) and `#ss-feedback`
 * (polite) hold the same text simultaneously. Falls back to `#ss-feedback` only
 * when `#ss-status` is unavailable.
 *
 * Use this for trial-phase prompts ("Listen…", "Your turn").
 * Write result feedback ("Correct!", "Incorrect…") directly to `_feedbackEl`
 * via {@link handleSequenceResponse} so those go through the polite channel.
 *
 * @param {string} message
 */
export function announce(message) {
  if (_statusEl) {
    _statusEl.textContent = message;
    return;
  }
  if (_feedbackEl) {
    _feedbackEl.textContent = message;
  }
}

/**
 * Refresh the stats bar with current game state values.
 */
export function updateStats() {
  if (_levelEl) _levelEl.textContent = String(game.getCurrentLevel() + 1);
  if (_scoreEl) _scoreEl.textContent = String(game.getScore());
  if (_trialsEl) _trialsEl.textContent = String(game.getTrialsCompleted());
  if (_streakEl) _streakEl.textContent = String(game.getConsecutiveCorrect());
}

/**
 * Render the level trend chart with the latest level history.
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
    game.getCurrentLevel() + 1,
  );
}

/**
 * End the trial in progress: cancel its timers, close responses, and forget the trial.
 */
function stopTrial() {
  gameClock.clearTimer(_waitTimer);
  _waitTimer = null;
  gameClock.clearTimer(_nextTrialTimer);
  _nextTrialTimer = null;
  setResponsesEnabled(false);
  _currentTrial = null;
  gameClock.endStimulus();
}

/**
 * Enable the response buttons and focus the first one so keyboard users
 * are ready to respond.
 */
function enterResponsePhase() {
  gameClock.endStimulus();
  setResponsesEnabled(true);
  announce('Your turn');
  if (_uuBtn) {
    _uuBtn.focus();
  }
}

/**
 * Play a trial's sweep pair through audioService. Playback is scheduled on the audio clock,
 * so this returns at once.
 *
 * @param {Trial} trial
 */
function playSweeps({ sequence, sweepDurationMs, isiMs }) {
  playSweepPair(sequence.split('-'), { sweepDurationMs, isiMs });
}

/**
 * Play a trial: the sweep pair, then the response phase once both sweeps have ended.
 *
 * @param {Trial} trial
 * @param {() => void} [onSweepsEnd] - Called when the response phase begins.
 */
function playTrial(trial, onSweepsEnd = () => {}) {
  _currentTrial = trial;
  setResponsesEnabled(false);
  if (_feedbackEl) _feedbackEl.textContent = '';
  announce('Listen...');

  playSweeps(trial);

  const { sweepDurationMs, isiMs } = trial;
  const waitMs = sweepDurationMs + isiMs + sweepDurationMs + POST_SWEEP_BUFFER_MS;
  _waitTimer = gameClock.startTimeout(() => {
    _waitTimer = null;
    enterResponsePhase();
    onSweepsEnd();
  }, waitMs);
}

/**
 * Begin a new session trial: a random sequence at the current level.
 */
function startTrial() {
  if (!game.isRunning()) return;

  updateStats();
  gameClock.runStimulus(() => {
    playTrial({ sequence: game.pickSequence(), ...game.getCurrentLevelConfig() });
  }, stopTrial);
}

/**
 * Play the feedback sound and show the result. After a miss, name the sequence that played.
 * Changes no game state.
 *
 * @param {boolean} success - Whether the response was correct.
 */
function showResponseFeedback(success) {
  playFeedbackSound(success);

  // Write result feedback directly to the polite live region (#ss-feedback)
  // so it does not also trigger the assertive #ss-status announcer.
  const feedbackMsg = success
    ? 'Correct!'
    : `Incorrect - the sequence was ${game.formatSequence(_currentTrial.sequence)}.`;
  if (_feedbackEl) _feedbackEl.textContent = feedbackMsg;
}

/**
 * Handle a sequence response (from button click or keyboard shortcut).
 *
 * @param {string} response - One of 'up-up', 'up-down', 'down-up', 'down-down'.
 */
export function handleSequenceResponse(response) {
  if (!_responseEnabled) return;

  setResponsesEnabled(false);

  const success = response === _currentTrial.sequence;
  if (isPracticing()) {
    finishPracticeTrial(success);
    return;
  }

  game.recordTrial({ success });

  updateStats();
  updateTrendChart();
  showResponseFeedback(success);

  if (game.isRunning()) {
    _nextTrialTimer = gameClock.startTimeout(() => {
      _nextTrialTimer = null;
      startTrial();
    }, INTER_TRIAL_DELAY_MS);
  }
}

/**
 * Replay the current trial's sweep pair without scoring it.
 * Only active during the response phase.
 */
function replayCurrentSweep() {
  if (_currentTrial) playSweeps(_currentTrial);
}

/**
 * Keyboard handler — maps digit keys 1–4 to sequence responses.
 *
 * Default scroll behavior for the digit keys is not affected.
 *
 * @param {KeyboardEvent} event
 */
export function handleKeyDown(event) {
  // Keys 1–4 answer game.SEQUENCES in order, the same order as the buttons.
  const response = game.SEQUENCES[Number(event.key) - 1];
  if (!response) return;

  if (_responseEnabled) {
    handleSequenceResponse(response);
  }
}

/**
 * Populate the end panel with session results.
 *
 * @param {{ score: number, level: number, trialsCompleted: number }} result
 */
function showEndPanel(result) {
  if (_finalLevelEl) _finalLevelEl.textContent = String(result.level + 1);
  if (_finalScoreEl) _finalScoreEl.textContent = String(result.score);
  if (_finalTrialsEl) _finalTrialsEl.textContent = String(result.trialsCompleted);
  if (_endPanelEl) _endPanelEl.hidden = false;
  // Move focus off the hidden game area so it does not fall to <body> (WCAG 2.4.3).
  focusHeading(_endPanelEl);
}

/**
 * Show the game area in place of the welcome and end panels.
 */
function showGameArea() {
  if (_instructionsEl) _instructionsEl.hidden = true;
  if (_endPanelEl)     _endPanelEl.hidden = true;
  if (_gameAreaEl)     _gameAreaEl.hidden = false;
}

/**
 * Start a gameplay session immediately without tutorial gating.
 */
function beginGameSession() {
  game.startGame();

  timerService.startTimer((elapsedMs) => {
    if (_sessionTimerEl) {
      _sessionTimerEl.textContent = timerService.formatDuration(elapsedMs);
    }
  });

  showGameArea();

  // Move focus to the status element so keyboard users land in the game area
  // rather than remaining on the now-hidden Start button (WCAG 2.4.3).
  if (_statusEl) _statusEl.focus();

  startTrial();
}

/**
 * Trial controls the tutorial uses to play practice trials with the real sweeps, Replay
 * button, and answer buttons.
 *
 * @type {import('./tutorial/tutorial.js').PracticeTrialControls}
 */
const PRACTICE_CONTROLS = Object.freeze({
  showGameArea,
  playTrial,
  stopTrial,
  getSequenceButton,
  showResult: showResponseFeedback,
});

/**
 * Options for launching the tutorial from this game.
 *
 * @returns {import('../../components/tutorialLauncher.js').TutorialLaunchOptions}
 */
function tutorialOptions() {
  return { container: _container, onComplete: beginGameSession };
}

// ── Plugin contract ───────────────────────────────────────────────────────────

/** Human-readable plugin name. */
const name = 'Sound Sweep';

/**
 * Initialize the plugin after interface.html has been injected.
 *
 * Queries all required DOM elements, attaches event listeners, and resets
 * game state. Does NOT start the game loop or timers.
 *
 * @param {HTMLElement|null} gameContainer - The element containing the game HTML.
 */
function init(gameContainer) {
  _container = gameContainer;
  game.initGame();
  setPracticeControls(PRACTICE_CONTROLS);

  if (!_container) return;

  _instructionsEl  = _container.querySelector('#ss-instructions');
  _gameAreaEl      = _container.querySelector('#ss-game-area');
  _endPanelEl      = _container.querySelector('#ss-end-panel');
  _feedbackEl      = _container.querySelector('#ss-feedback');
  _statusEl        = _container.querySelector('#ss-status');
  _levelEl         = _container.querySelector('#ss-level');
  _scoreEl         = _container.querySelector('#ss-score');
  _trialsEl        = _container.querySelector('#ss-trials');
  _streakEl        = _container.querySelector('#ss-streak');
  _sessionTimerEl  = _container.querySelector('#ss-session-timer');
  _trendLineEl     = _container.querySelector('#ss-trend-line');
  _trendMaxLineEl  = _container.querySelector('#ss-trend-max');
  _trendEmptyEl    = _container.querySelector('#ss-trend-empty');
  _trendLatestEl   = _container.querySelector('#ss-trend-latest');
  _finalLevelEl    = _container.querySelector('#ss-final-level');
  _finalScoreEl    = _container.querySelector('#ss-final-score');
  _finalTrialsEl   = _container.querySelector('#ss-final-trials');
  _uuBtn           = _container.querySelector('#ss-btn-uu');
  _udBtn           = _container.querySelector('#ss-btn-ud');
  _duBtn           = _container.querySelector('#ss-btn-du');
  _ddBtn           = _container.querySelector('#ss-btn-dd');
  _startBtn        = _container.querySelector('#ss-start-btn');
  _replayTutorialBtn = _container.querySelector('#ss-replay-tutorial-btn');
  _stopBtn         = _container.querySelector('#ss-stop-btn');
  _playAgainBtn    = _container.querySelector('#ss-play-again-btn');
  _returnBtn       = _container.querySelector('#ss-return-btn');
  _replayBtn       = _container.querySelector('#ss-replay-btn');

  if (_startBtn)     _startBtn.addEventListener('click', () => { void start(); });
  // Replay always shows the tutorial, then starts a session.
  if (_replayTutorialBtn) {
    _replayTutorialBtn.addEventListener('click', () => {
      void tutorial.replay(tutorialOptions());
    });
  }
  if (_stopBtn)      _stopBtn.addEventListener('click', () => stop());
  if (_playAgainBtn) {
    _playAgainBtn.addEventListener('click', () => {
      reset();
      void start();
    });
  }
  if (_returnBtn)  _returnBtn.addEventListener('click', () => returnToMainMenu());
  if (_replayBtn)  _replayBtn.addEventListener('click', () => replayCurrentSweep());

  game.SEQUENCES.forEach((sequence) => {
    const btn = getSequenceButton(sequence);
    if (btn) btn.addEventListener('click', () => handleSequenceResponse(sequence));
  });

  // Remove any existing handler before registering to guarantee exactly one
  // keydown listener regardless of how many times init() is called.
  document.removeEventListener('keydown', handleKeyDown);
  document.addEventListener('keydown', handleKeyDown);

  setResponsesEnabled(false);
  updateStats();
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
 * Stop the gameplay session, save progress, and show the end panel.
 *
 * With no session running (on the welcome screen, during the tutorial, or when the app
 * quits after a session ended) there is nothing to save and the screen is left alone,
 * except that leaving a tutorial this way cancels it and returns to the welcome screen.
 *
 * @returns {{ score: number, level: number, trialsCompleted: number, duration: number }}
 */
function stop() {
  stopTrial();

  if (!game.isRunning()) {
    if (tutorial.isActive()) reset();
    return {
      score: game.getScore(),
      level: game.getCurrentLevel(),
      trialsCompleted: game.getTrialsCompleted(),
      duration: 0,
    };
  }

  const result = game.stopGame();
  const sessionDurationMs = timerService.stopTimer();

  if (_gameAreaEl) _gameAreaEl.hidden = true;
  showEndPanel(result);

  if (result.trialsCompleted > 0) {
    saveScore(game.GAME_ID, {
      score: result.score,
      level: result.level,
      sessionDurationMs,
    });
  }

  return result;
}

/**
 * Reset to the pre-game instructions state without reloading interface.html.
 */
function reset() {
  tutorial.cancel();
  stopTrial();
  game.initGame();
  timerService.resetTimer();

  if (_sessionTimerEl) _sessionTimerEl.textContent = '00:00';
  if (_feedbackEl)     _feedbackEl.textContent = '';
  if (_statusEl)       _statusEl.textContent = '';
  if (_instructionsEl) _instructionsEl.hidden = false;
  if (_gameAreaEl)     _gameAreaEl.hidden = true;
  if (_endPanelEl)     _endPanelEl.hidden = true;

  updateStats();
  updateTrendChart();
}

export default {
  name,
  init,
  start,
  stop,
  reset,
};

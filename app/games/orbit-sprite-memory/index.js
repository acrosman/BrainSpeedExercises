/**
 * index.js — Orbit Sprite Memory plugin entry point.
 *
 * Controls DOM interactions, timed round playback, and plugin lifecycle.
 *
 * @file Orbit Sprite Memory game plugin (UI/controller layer).
 */

import * as game from './game.js';
import { playFeedbackSound } from '../../components/audioService.js';
import * as gameClock from '../../components/gameClock.js';
import * as timerService from '../../components/timerService.js';
import { saveScore, loadGameScore } from '../../components/scoreService.js';
import {
  focusHeading,
  keepFocusInside,
  returnToMainMenu,
} from '../../components/gameUtils.js';
import { bindSettingCheckbox } from '../../components/settingControls.js';
import { renderTrendChart } from '../../components/trendChartService.js';
import {
  finishPracticeRound,
  guidePracticeResponse,
  isPracticing,
  promptPracticeResponse,
  setPracticeControls,
  tutorial,
} from './tutorial/tutorial.js';

/** Delay before automatically starting the next round after answer submit. */
const NEXT_ROUND_DELAY_MS = 900;

/** How long to show all round images after selection review. */
const REVEAL_ALL_MS = 700;

/** @type {HTMLElement|null} */
let _container = null;

/** @type {HTMLElement|null} */
let _instructionsEl = null;

/** @type {HTMLElement|null} */
let _gameAreaEl = null;

/** @type {HTMLElement|null} */
let _endPanelEl = null;

/** @type {HTMLElement|null} */
let _startBtn = null;

/** @type {HTMLElement|null} */
let _replayTutorialBtn = null;

/** @type {HTMLElement|null} */
let _stopBtn = null;

/** @type {HTMLElement|null} */
let _playAgainBtn = null;

/** @type {HTMLElement|null} */
let _returnBtn = null;

/** @type {HTMLElement|null} */
let _boardEl = null;

/** @type {HTMLElement|null} */
let _activeSpriteEl = null;

/** @type {HTMLElement|null} */
let _targetPreviewEl = null;

/** @type {HTMLElement|null} */
let _targetWrapEl = null;

/** @type {HTMLInputElement|null} */
let _targetToggleEl = null;

/** @type {HTMLElement|null} */
let _targetToggleLabelEl = null;

/** @type {HTMLElement|null} */
let _scoreEl = null;

/** @type {HTMLElement|null} */
let _levelEl = null;

/** @type {HTMLElement|null} */
let _streakEl = null;

/** @type {HTMLElement|null} */
let _displayTimeEl = null;

/** @type {HTMLElement|null} */
let _bestLevelEl = null;

/** @type {HTMLElement|null} */
let _bestScoreEl = null;

/** @type {HTMLElement|null} */
let _feedbackEl = null;

/** @type {HTMLElement|null} */
let _finalScoreEl = null;

/** @type {HTMLElement|null} */
let _finalLevelEl = null;

/** @type {HTMLElement|null} */
let _finalBestLevelEl = null;

/** @type {HTMLElement|null} */
let _finalBestScoreEl = null;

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

/** @type {import('../../components/gameClock.js').GameTimer[]} */
let _timers = [];

/** @type {Set<number>} */
let _selectedPositions = new Set();

/** @type {boolean} */
let _inputEnabled = false;

/** @type {ReturnType<typeof game.createRound>|null} */
let _currentRound = null;

/**
 * Flashes board edge to indicate a reviewed answer.
 *
 * @param {'success'|'failure'} type - Flash type.
 */
export function flashBoard(type) {
  if (!_boardEl) return;
  _boardEl.classList.remove('osm-board--success', 'osm-board--failure');
  // Restart animation when reusing the same class.
  void _boardEl.offsetWidth;
  _boardEl.classList.add(type === 'success' ? 'osm-board--success' : 'osm-board--failure');
  _timers.push(gameClock.startTimeout(() => {
    if (_boardEl) _boardEl.classList.remove('osm-board--success', 'osm-board--failure');
  }, 320));
}

/**
 * Restores board visuals to the default round-start appearance.
 */
export function resetBoardVisualState() {
  if (!_boardEl) return;
  _boardEl.classList.remove('osm-board--success', 'osm-board--failure');
}

/**
 * Calculates CSS background-position for one sprite id from a 4x2 sprite sheet.
 *
 * @param {number} spriteId - Zero-based sprite id.
 * @returns {string}
 */
export function getSpriteBackgroundPosition(spriteId) {
  const row = Math.floor(spriteId / game.SPRITE_COLUMNS);
  const col = spriteId % game.SPRITE_COLUMNS;
  const colPercent = game.SPRITE_COLUMNS > 1
    ? (col / (game.SPRITE_COLUMNS - 1)) * 100
    : 0;
  const rowPercent = game.SPRITE_ROWS > 1
    ? (row / (game.SPRITE_ROWS - 1)) * 100
    : 0;
  return `${colPercent}% ${rowPercent}%`;
}

/**
 * Computes percentage coordinates for a point on a circular board.
 *
 * @param {number} positionIndex - Index around the ring.
 * @param {number} totalPositions - Number of points in the ring.
 * @returns {{ left: number, top: number }}
 */
export function getCircleCoordinates(positionIndex, totalPositions) {
  const angle = -Math.PI / 2 + (2 * Math.PI * positionIndex) / totalPositions;
  const radius = 36;
  const left = 50 + Math.cos(angle) * radius;
  const top = 50 + Math.sin(angle) * radius;
  return { left, top };
}

/**
 * Announces status updates for assistive tech.
 *
 * @param {string} message - Announced text.
 */
export function announce(message) {
  if (_feedbackEl) {
    _feedbackEl.textContent = message;
  }
}

/**
 * Updates score, level, streak, and display time UI values.
 */
export function updateStats() {
  if (_scoreEl) _scoreEl.textContent = String(game.getScore());
  if (_levelEl) _levelEl.textContent = String(game.getLevel() + 1);
  if (_streakEl) _streakEl.textContent = String(game.getConsecutiveCorrect());
  if (_displayTimeEl) {
    _displayTimeEl.textContent = String(game.getDisplayDurationMs(game.getLevel()));
  }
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
    game.getLevel() + 1,
  );
}

/**
 * Updates the displayed all-time best stats for this game.
 *
 * @param {{ highScore?: number, highestLevel?: number }|undefined} progressEntry
 */
export function updateBestStats(progressEntry) {
  const bestScore = typeof progressEntry?.highScore === 'number' ? progressEntry.highScore : 0;
  const bestLevelZeroBased = typeof progressEntry?.highestLevel === 'number'
    ? progressEntry.highestLevel
    : 0;
  const bestLevel = bestLevelZeroBased + 1;

  if (_bestScoreEl) _bestScoreEl.textContent = String(bestScore);
  if (_bestLevelEl) _bestLevelEl.textContent = String(bestLevel);
  if (_finalBestScoreEl) _finalBestScoreEl.textContent = String(bestScore);
  if (_finalBestLevelEl) _finalBestLevelEl.textContent = String(bestLevel);
}

/**
 * Loads this game's saved record through the Score Service and refreshes the
 * all-time best stats UI. The Score Service returns an empty record when the
 * API is unavailable or the load fails, which shows the defaults.
 *
 * @returns {Promise<void>}
 */
export async function loadBestStatsFromProgress() {
  updateBestStats(await loadGameScore(game.GAME_ID));
}

/**
 * Clears all scheduled timers.
 */
export function clearTimers() {
  _timers.forEach(gameClock.clearTimer);
  _timers = [];
  gameClock.endStimulus();
}

/**
 * Removes all selection circles from the board.
 */
export function clearChoiceButtons() {
  if (!_boardEl) return;
  // Keep focus on the board if one of the removed buttons had it.
  keepFocusInside(_boardEl, () => {
    _boardEl.querySelectorAll('.osm-choice-btn').forEach((choice) => choice.remove());
  });
}

/**
 * Removes any reveal sprites created for post-round feedback.
 */
export function clearRevealSprites() {
  if (!_boardEl) return;
  const reveals = _boardEl.querySelectorAll('.osm-reveal-sprite');
  reveals.forEach((node) => node.remove());
}

/**
 * Finds the choice button for a position on the board.
 *
 * @param {number} positionIndex - Board position.
 * @returns {HTMLElement|null} The position's button, or null if it is not rendered.
 */
export function getPositionButton(positionIndex) {
  return _boardEl
    ? _boardEl.querySelector(`.osm-choice-btn[data-position="${positionIndex}"]`)
    : null;
}

/**
 * Renders selectable circles for recall mode.
 *
 * @param {ReturnType<typeof game.createRound>} round - Round metadata.
 */
export function renderChoiceButtons(round) {
  if (!_boardEl) return;

  clearChoiceButtons();
  clearRevealSprites();

  const totalPositions = round.shownPositions.length;
  round.shownPositions.forEach((positionIndex) => {
    const coords = getCircleCoordinates(positionIndex, totalPositions);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'osm-choice-btn';
    button.setAttribute('aria-label', `Position ${positionIndex + 1}`);
    button.dataset.position = String(positionIndex);
    button.style.left = `${coords.left}%`;
    button.style.top = `${coords.top}%`;
    button.addEventListener('click', () => togglePosition(positionIndex, button));
    _boardEl.appendChild(button);
  });
}

/**
 * Toggles a selected position button.
 *
 * @param {number} positionIndex - Selected board position.
 * @param {HTMLElement} buttonEl - Position button element.
 */
export function togglePosition(positionIndex, buttonEl) {
  if (!_inputEnabled) return;

  if (_selectedPositions.has(positionIndex)) {
    _selectedPositions.delete(positionIndex);
    buttonEl.classList.remove('osm-choice-btn--selected');
  } else if (_selectedPositions.size < game.PRIMARY_SHOW_COUNT) {
    _selectedPositions.add(positionIndex);
    buttonEl.classList.add('osm-choice-btn--selected');
  }

  if (_selectedPositions.size === game.PRIMARY_SHOW_COUNT) {
    submitSelection();
  } else if (isPracticing()) {
    guidePracticeResponse(_selectedPositions);
  }
}

/**
 * Show each position's sprite briefly after scoring so the player can compare.
 *
 * @param {ReturnType<typeof game.createRound>} round - Round metadata.
 */
export function showRoundReveal(round) {
  if (!_boardEl || !round) return;

  clearChoiceButtons();
  clearRevealSprites();
  if (_activeSpriteEl) _activeSpriteEl.hidden = true;

  const spriteByPosition = {};
  round.steps.forEach((step) => {
    spriteByPosition[step.positionIndex] = step.spriteId;
  });

  const totalPositions = round.shownPositions.length;
  round.shownPositions.forEach((positionIndex) => {
    const spriteId = spriteByPosition[positionIndex];
    if (typeof spriteId !== 'number') return;
    const coords = getCircleCoordinates(positionIndex, totalPositions);
    const sprite = document.createElement('div');
    sprite.className = 'osm-sprite osm-reveal-sprite';
    sprite.setAttribute('aria-hidden', 'true');
    sprite.style.left = `${coords.left}%`;
    sprite.style.top = `${coords.top}%`;
    sprite.style.backgroundPosition = getSpriteBackgroundPosition(spriteId);
    _boardEl.appendChild(sprite);
  });
}

/**
 * Positions and shows the active sprite on the board.
 *
 * @param {{ spriteId: number, positionIndex: number }} step - Playback step.
 * @param {number} totalPositions - Total positions in this round's ring.
 */
export function showPlaybackStep(step, totalPositions) {
  if (!_activeSpriteEl) return;

  const coords = getCircleCoordinates(step.positionIndex, totalPositions);
  _activeSpriteEl.hidden = false;
  _activeSpriteEl.style.left = `${coords.left}%`;
  _activeSpriteEl.style.top = `${coords.top}%`;
  _activeSpriteEl.style.backgroundPosition = getSpriteBackgroundPosition(step.spriteId);
}

/**
 * Starts the timed playback sequence for this round.
 *
 * @param {ReturnType<typeof game.createRound>} round - Round data.
 */
export function startPlayback(round) {
  resetBoardVisualState();
  clearChoiceButtons();
  clearRevealSprites();
  _inputEnabled = false;
  _selectedPositions = new Set();

  const totalPositions = round.shownPositions.length;
  round.steps.forEach((step, index) => {
    _timers.push(gameClock.startTimeout(() => {
      showPlaybackStep(step, totalPositions);
    }, round.displayMs * index));
  });

  const endDelay = round.displayMs * round.steps.length;
  _timers.push(gameClock.startTimeout(() => {
    gameClock.endStimulus();
    if (_activeSpriteEl) {
      _activeSpriteEl.hidden = true;
    }
    _inputEnabled = true;
    renderChoiceButtons(round);
    announce('Select the three positions where the target appeared.');
    if (isPracticing()) promptPracticeResponse();
  }, endDelay));
}

/**
 * Shows or hides the target image to match the "Show target image" checkbox. A practice
 * round always shows the target, since the tutorial's coaching points to it, and hides the
 * checkbox so it is not changed to no effect.
 */
export function updateTargetVisibility() {
  const practicing = isPracticing();
  const showTarget = practicing || !_targetToggleEl || _targetToggleEl.checked;
  if (_targetWrapEl) _targetWrapEl.hidden = !showTarget;
  if (_targetToggleLabelEl) _targetToggleLabelEl.hidden = practicing;
}

/**
 * Plays one round: shows its target in the preview, flashes its sprites around the circle,
 * then takes position choices. It never reads or changes session state, so it can play a
 * round with no session running.
 *
 * @param {ReturnType<typeof game.createRound>} round - Round to play.
 */
export function playRound(round) {
  _currentRound = round;

  if (_targetPreviewEl) {
    _targetPreviewEl.style.backgroundPosition = getSpriteBackgroundPosition(
      round.primarySpriteId,
    );
  }
  updateTargetVisibility();

  announce('Watch the circle. The target image appears three times.');
  startPlayback(round);
}

/**
 * Starts a fresh round at the current level.
 */
export function startRound() {
  gameClock.runStimulus(() => playRound(game.createRound(game.getLevel())), stopRound);
}

/**
 * Cancels the round in progress at any phase: stops its timers, ignores further choices, and
 * clears the board.
 */
export function stopRound() {
  clearTimers();
  resetBoardVisualState();
  _currentRound = null;
  _inputEnabled = false;
  _selectedPositions = new Set();
  if (_activeSpriteEl) _activeSpriteEl.hidden = true;
  clearChoiceButtons();
  clearRevealSprites();
}

/**
 * Handles answer submission for the current round. A practice round is not scored: its
 * rabbits stay in their spots until the next round, and the tutorial takes the result.
 */
export function submitSelection() {
  if (!_currentRound || !_inputEnabled) return;

  const selected = [..._selectedPositions];
  const isCorrect = game.evaluateSelection(_currentRound, selected);

  _inputEnabled = false;
  flashBoard(isCorrect ? 'success' : 'failure');
  playFeedbackSound(isCorrect);

  if (isPracticing()) {
    showRoundReveal(_currentRound);
    finishPracticeRound(isCorrect);
    return;
  }

  if (isCorrect) {
    game.recordCorrectRound();
  } else {
    game.recordIncorrectRound();
  }
  updateStats();
  updateTrendChart();
  announce(isCorrect
    ? 'Correct. Reviewing positions before the next round.'
    : 'Incorrect. Reviewing positions before the next round.');

  clearTimers();
  showRoundReveal(_currentRound);

  _timers.push(gameClock.startTimeout(() => {
    clearRevealSprites();
    _timers.push(gameClock.startTimeout(() => {
      startRound();
    }, NEXT_ROUND_DELAY_MS));
  }, REVEAL_ALL_MS));
}

export { returnToMainMenu } from '../../components/gameUtils.js';

/**
 * Shows the end panel with final score information.
 *
 * @param {{ score: number, level: number }} result - End-game result.
 */
export function showEndPanel(result) {
  if (_gameAreaEl) _gameAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = false;
  // Move focus off the hidden game area so it does not fall to <body> (WCAG 2.4.3).
  focusHeading(_endPanelEl);
  if (_finalScoreEl) _finalScoreEl.textContent = String(result.score);
  if (_finalLevelEl) _finalLevelEl.textContent = String(result.level + 1);
}

/** Human-readable plugin name. */
const name = 'Orbit Sprite Memory';

/**
 * Initializes the plugin and wires UI events.
 *
 * @param {HTMLElement|null} gameContainer - Injected game container.
 * @param {{ settings: object, saveSettings: Function }} [context] - Saved settings.
 */
function init(gameContainer, context) {
  _container = gameContainer;
  game.initGame();
  clearTimers();
  setPracticeControls(PRACTICE_CONTROLS);

  if (!_container) return;

  _instructionsEl = _container.querySelector('#osm-instructions');
  _gameAreaEl = _container.querySelector('#osm-game-area');
  _endPanelEl = _container.querySelector('#osm-end-panel');
  _startBtn = _container.querySelector('#osm-start-btn');
  _replayTutorialBtn = _container.querySelector('#osm-replay-tutorial-btn');
  _stopBtn = _container.querySelector('#osm-stop-btn');
  _playAgainBtn = _container.querySelector('#osm-play-again-btn');
  _returnBtn = _container.querySelector('#osm-return-btn');
  _boardEl = _container.querySelector('#osm-board');
  _activeSpriteEl = _container.querySelector('#osm-active-sprite');
  _targetPreviewEl = _container.querySelector('#osm-target-preview');
  _targetWrapEl = _container.querySelector('#osm-target-wrap');
  _targetToggleEl = _container.querySelector('#osm-target-toggle');
  _targetToggleLabelEl = _container.querySelector('#osm-target-toggle-label');
  _scoreEl = _container.querySelector('#osm-score');
  _levelEl = _container.querySelector('#osm-level');
  _streakEl = _container.querySelector('#osm-streak');
  _displayTimeEl = _container.querySelector('#osm-display-time');
  _bestLevelEl = _container.querySelector('#osm-best-level');
  _bestScoreEl = _container.querySelector('#osm-best-score');
  _feedbackEl = _container.querySelector('#osm-feedback');
  _finalScoreEl = _container.querySelector('#osm-final-score');
  _finalLevelEl = _container.querySelector('#osm-final-level');
  _finalBestLevelEl = _container.querySelector('#osm-final-best-level');
  _finalBestScoreEl = _container.querySelector('#osm-final-best-score');
  _sessionTimerEl = _container.querySelector('#osm-session-timer');
  _trendLineEl = _container.querySelector('#osm-trend-line');
  _trendMaxLineEl = _container.querySelector('#osm-trend-max');
  _trendEmptyEl = _container.querySelector('#osm-trend-empty');
  _trendLatestEl = _container.querySelector('#osm-trend-latest');

  if (_startBtn) _startBtn.addEventListener('click', () => { void start(); });
  // Replay always shows the tutorial, then starts a session.
  if (_replayTutorialBtn) {
    _replayTutorialBtn.addEventListener('click', () => {
      void tutorial.replay(tutorialOptions());
    });
  }
  if (_stopBtn) _stopBtn.addEventListener('click', () => stop());
  bindSettingCheckbox(_targetToggleEl, context, 'showTargetImage');
  if (_targetToggleEl) _targetToggleEl.addEventListener('change', updateTargetVisibility);
  if (_playAgainBtn) {
    _playAgainBtn.addEventListener('click', () => {
      reset();
      void start();
    });
  }
  if (_returnBtn) _returnBtn.addEventListener('click', () => returnToMainMenu());

  loadBestStatsFromProgress();
  updateStats();
}

/**
 * Shows the game area, with no leftover feedback, in place of the welcome and end panels.
 */
function showGameArea() {
  if (_instructionsEl) _instructionsEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  if (_gameAreaEl) _gameAreaEl.hidden = false;
  announce('');
}

/**
 * Starts a gameplay session and its first round, without the tutorial check.
 */
function beginGameSession() {
  game.startGame();

  timerService.startTimer((elapsedMs) => {
    if (_sessionTimerEl) {
      _sessionTimerEl.textContent = timerService.formatDuration(elapsedMs);
    }
  });

  showGameArea();
  startRound();
  // The Start or Play Again button is now hidden; move focus into the game (WCAG 2.4.3).
  if (_boardEl) _boardEl.focus();
}

/**
 * Round controls the tutorial uses to play practice rounds with the real playback and choice
 * buttons.
 *
 * @type {import('./tutorial/tutorial.js').PracticeRoundControls}
 */
const PRACTICE_CONTROLS = Object.freeze({
  showGameArea,
  getBoard: () => _boardEl,
  playRound,
  stopRound,
  getPositionButton,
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
 * Starts a gameplay session, showing the tutorial first if the player has not seen it.
 *
 * @returns {Promise<void>}
 */
function start() {
  return tutorial.startIfNeeded(tutorialOptions());
}

/**
 * Stops gameplay, saves progress, and displays end panel.
 *
 * With no session running (on the welcome screen, during the tutorial, or when the app quits
 * after a session ended) there is nothing to save and the screen is left alone, except that
 * leaving a tutorial this way cancels it and returns to the welcome screen.
 *
 * @returns {{ score: number, level: number, roundsPlayed: number, duration: number }}
 */
function stop() {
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

  // Persist progress — fire and forget (never blocks the UI).
  saveScore(game.GAME_ID, {
    score: result.score,
    sessionDurationMs,
    level: result.level,
    lowestDisplayTime: game.getDisplayDurationMs(result.level),
  }).then((record) => {
    if (record) updateBestStats(record);
  });

  showEndPanel(result);
  return result;
}

/**
 * Resets UI and logic state to pre-start mode.
 */
function reset() {
  tutorial.cancel();
  stopRound();
  game.initGame();

  timerService.resetTimer();
  if (_sessionTimerEl) _sessionTimerEl.textContent = '00:00';

  if (_instructionsEl) _instructionsEl.hidden = false;
  if (_gameAreaEl) _gameAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  if (_feedbackEl) _feedbackEl.textContent = '';

  loadBestStatsFromProgress();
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

/**
 * index.js — Card Rat game plugin entry point for BrainSpeedExercises.
 *
 * Handles all UI/event behavior for the Card Rat reaction game.
 *
 * @file Card Rat game plugin (UI/controller layer).
 */

import * as game from './game.js';
import * as gameClock from '../../components/gameClock.js';
import * as timerService from '../../components/timerService.js';
import {
  playSuccessSound,
  playFailureSound,
  playCardFlickSound,
  playShuffleSound,
} from '../../components/audioService.js';
import { saveScore } from '../../components/scoreService.js';
import { focusHeading, returnToMainMenu } from '../../components/gameUtils.js';
import { bindSettingCheckbox } from '../../components/settingControls.js';
import { renderTrendChart } from '../../components/trendChartService.js';
import { getDeckBackImagePath, getJokerImagePath, getStandardCardSpriteStyle } from './cardSvg.js';
import {
  handlePracticeSlap,
  isPracticing,
  setPracticeControls,
  tutorial,
} from './tutorial/tutorial.js';

/** Human-readable plugin name. */
const name = 'Card Rat';

/** @type {HTMLElement|null} */
let _container = null;

/** @type {HTMLElement|null} */
let _instructionsEl = null;

/** @type {HTMLElement|null} */
let _gameAreaEl = null;

/** @type {HTMLElement|null} */
let _endPanelEl = null;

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
let _reactionZoneBtn = null;

/** @type {HTMLInputElement|null} */
let _cardSoundToggleEl = null;

/** @type {HTMLInputElement|null} */
let _hintToggleEl = null;

/** @type {HTMLElement|null} */
let _cardEl = null;

/** @type {HTMLElement|null} */
let _deckCardEl = null;

/** @type {HTMLElement|null} */
let _feedbackEl = null;

/** @type {HTMLElement|null} */
let _scoreEl = null;

/** @type {HTMLElement|null} */
let _hitsEl = null;

/** @type {HTMLElement|null} */
let _missesEl = null;

/** @type {HTMLElement|null} */
let _falseAlarmsEl = null;

/** @type {HTMLElement|null} */
let _displayTimeEl = null;

/** @type {HTMLElement|null} */
let _deckProgressEl = null;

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
let _finalScoreEl = null;

/** @type {HTMLElement|null} */
let _finalHitsEl = null;

/** @type {HTMLElement|null} */
let _finalMissesEl = null;

/** @type {HTMLElement|null} */
let _finalFalseAlarmsEl = null;

/** @type {HTMLElement|null} */
let _finalSpeedEl = null;

/** @type {HTMLElement|null} */
let _finalDeckPassesEl = null;

/** @type {import('../../components/gameClock.js').GameTimer|null} */
let _dealTimer = null;

/**
 * Whether the document-level Space key handler is currently attached.
 * @type {boolean}
 */
let _isGlobalKeyListenerAttached = false;

/**
 * Apply a card image URL to a card element.
 *
 * @param {HTMLElement} element
 * @param {string} imagePath
 */
function applyCardImage(element, imagePath) {
  element.style.backgroundImage = `url('${imagePath}')`;
  element.style.backgroundSize = 'contain';
  element.style.backgroundPosition = 'center';
  element.style.backgroundRepeat = 'no-repeat';
}

/**
 * Return stable render dimensions for sprite-scaling calculations.
 *
 * @param {HTMLElement} element
 * @returns {{ width: number, height: number }}
 */
function getRenderDimensions(element) {
  const { width: rectWidth, height: rectHeight } = element.getBoundingClientRect();
  const computedStyles = window.getComputedStyle(element);
  const styleWidth = Number.parseFloat(computedStyles.width) || 0;
  const styleHeight = Number.parseFloat(computedStyles.height) || 0;

  return {
    width: rectWidth || styleWidth || 170,
    height: rectHeight || styleHeight || 255,
  };
}

/**
 * Return a short card label for fallback and accessibility.
 *
 * @param {{ rank: string, suit: string, isJoker: boolean, jokerVariant?: string }} card
 * @returns {string}
 */
function getCardLabel(card) {
  if (card.isJoker) return 'Joker';

  const symbols = {
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
    spades: '♠',
  };

  return `${card.rank}${symbols[card.suit] || ''}`;
}

/**
 * Clear pending deal-loop timer.
 */
export function clearDealTimer() {
  gameClock.clearTimer(_dealTimer);
  _dealTimer = null;
  gameClock.endStimulus();
}

/**
 * Update live stats in the game area.
 */
export function updateStats() {
  if (_scoreEl) _scoreEl.textContent = String(game.getScore());
  if (_hitsEl) _hitsEl.textContent = String(game.getTriggerHits());
  if (_missesEl) _missesEl.textContent = String(game.getMisses());
  if (_falseAlarmsEl) _falseAlarmsEl.textContent = String(game.getFalseAlarms());
  if (_displayTimeEl) _displayTimeEl.textContent = String(game.getDisplayDurationMs());
  if (_deckProgressEl) _deckProgressEl.textContent = `${game.getDeckIndex()} / ${game.getDeckSize()}`;
  updateTrendChart();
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
    game.getSpeedLevel() + 1,
  );
}

/**
 * Render the current card in the play area.
 *
 * @param {{ rank: string, suit: string, isJoker: boolean, jokerVariant?: string }} card
 */
export function renderCard(card) {
  if (!_cardEl) return;

  const label = getCardLabel(card);
  _cardEl.setAttribute('aria-label', `Current card: ${label}`);

  if (card.isJoker) {
    applyCardImage(_cardEl, getJokerImagePath(card));
    return;
  }

  const { width: renderedCardWidth, height: renderedCardHeight } = getRenderDimensions(_cardEl);
  const spriteStyle = getStandardCardSpriteStyle(
    card,
    renderedCardWidth,
    renderedCardHeight,
    game.RANKS,
  );
  _cardEl.style.backgroundImage = `url('${spriteStyle.imagePath}')`;
  _cardEl.style.backgroundSize = spriteStyle.backgroundSize;
  _cardEl.style.backgroundPosition = spriteStyle.backgroundPosition;
  _cardEl.style.backgroundRepeat = 'no-repeat';
}

/**
 * Render the deck back image.
 */
export function renderDeckBack() {
  if (!_deckCardEl) return;
  _deckCardEl.classList.remove('card-rat__card--shuffling');
  _deckCardEl.setAttribute('aria-label', 'Deck back');
  applyCardImage(_deckCardEl, getDeckBackImagePath());
}

/**
 * Show or hide the hint text under the cards.
 */
export function updateHintVisibility() {
  if (!_feedbackEl) return;
  _feedbackEl.hidden = Boolean(_hintToggleEl && !_hintToggleEl.checked);
}

/**
 * Return whether card sounds (dealing and shuffling) are on.
 *
 * @returns {boolean}
 */
function areCardSoundsOn() {
  return !_cardSoundToggleEl || _cardSoundToggleEl.checked;
}

/**
 * Play the card flick sound, unless the player turned card sounds off.
 */
function playDealSound() {
  if (areCardSoundsOn()) {
    playCardFlickSound();
  }
}

/**
 * Show the hint for the card just dealt.
 *
 * @param {boolean} mustReact - Whether the card is one to slap.
 */
function showDealHint(mustReact) {
  if (_feedbackEl) {
    _feedbackEl.textContent = mustReact
      ? 'SLAP now! (Space or click)'
      : 'Wait for a pair, sandwich, or joker.';
  }
}

/**
 * Start or continue the deal loop.
 */
export function beginDealLoop() {
  if (!game.isRunning()) return;

  const next = game.dealNextCard();
  playDealSound();
  if (next.missedTrigger) {
    playFailureSound();
  }
  renderCard(next.card);
  updateStats();
  showDealHint(next.mustReact);

  clearDealTimer();
  // After a pause the same card gets its full time again, because the deck order matters.
  gameClock.runStimulus(() => {
    _dealTimer = gameClock.startTimeout(() => {
      if (next.deckExhausted) {
        beginShuffle();
      } else {
        beginDealLoop();
      }
    }, next.displayDurationMs);
  }, clearDealTimer);
}

/**
 * Shuffle a fresh deck after the last card of a pass, pausing before the shuffle starts.
 *
 * The last card stays on the table and slaps on it score as usual. The status area reads
 * "Shuffling" until a slap or the next deal replaces it.
 */
export function beginShuffle() {
  if (!game.isRunning()) return;

  game.shuffleForNextPass();
  if (_feedbackEl) _feedbackEl.textContent = 'Shuffling';
  updateStats();

  clearDealTimer();
  _dealTimer = gameClock.startTimeout(playShuffle, game.SHUFFLE_PAUSE_MS);
}

/**
 * Shuffle the deck with its sound and animation, then deal the first card of the new pass.
 */
export function playShuffle() {
  gameClock.runStimulus(() => {
    if (_deckCardEl) _deckCardEl.classList.add('card-rat__card--shuffling');
    if (areCardSoundsOn()) {
      playShuffleSound();
    }

    _dealTimer = gameClock.startTimeout(() => {
      renderDeckBack();
      beginDealLoop();
    }, game.SHUFFLE_DURATION_MS);
  }, () => {
    clearDealTimer();
    renderDeckBack();
  });
}

/**
 * Show the feedback text and play the sound for a slap's outcome.
 *
 * @param {'hit' | 'false-alarm' | 'ignored'} outcome
 */
function showReactionFeedback(outcome) {
  if (_feedbackEl) {
    if (outcome === 'hit') {
      _feedbackEl.textContent = 'Nice slap!';
    } else if (outcome === 'false-alarm') {
      _feedbackEl.textContent = 'Too soon — only react to pairs, sandwiches, or jokers.';
    }
  }

  if (outcome === 'hit') {
    playSuccessSound();
  } else if (outcome === 'false-alarm') {
    playFailureSound();
  }
}

/**
 * Handle a reaction input from keyboard or click.
 */
export function handleReaction() {
  if (isPracticing()) {
    handlePracticeSlap();
    return;
  }

  const outcome = game.respondToCurrentCard();
  showReactionFeedback(outcome);
  updateStats();
}

/**
 * Handle keyboard reactions.
 *
 * @param {KeyboardEvent} event
 */
export function handleKeyDown(event) {
  if (event.key !== ' ' && event.key !== 'Spacebar' && event.key !== 'Space') return;
  if (!game.isRunning() && !isPracticing()) return;
  event.preventDefault();
  handleReaction();
}

/**
 * Attach the document-level Space key handler for reliable keyboard reactions.
 */
export function attachGlobalKeyListener() {
  if (_isGlobalKeyListenerAttached || typeof document === 'undefined') return;
  document.addEventListener('keydown', handleKeyDown);
  _isGlobalKeyListenerAttached = true;
}

/**
 * Detach the document-level Space key handler.
 */
export function detachGlobalKeyListener() {
  if (!_isGlobalKeyListenerAttached || typeof document === 'undefined') return;
  document.removeEventListener('keydown', handleKeyDown);
  _isGlobalKeyListenerAttached = false;
}

/**
 * Show the end panel with final values.
 *
 * @param {{
 *   score: number,
 *   triggerHits: number,
 *   misses: number,
 *   falseAlarms: number,
 *   deckPasses: number,
 *   lowestDisplayTime: number,
 * }} result
 */
export function showEndPanel(result) {
  if (_gameAreaEl) _gameAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = false;
  // Move focus off the hidden game area so it does not fall to <body> (WCAG 2.4.3).
  focusHeading(_endPanelEl);

  if (_finalScoreEl) _finalScoreEl.textContent = String(result.score);
  if (_finalHitsEl) _finalHitsEl.textContent = String(result.triggerHits);
  if (_finalMissesEl) _finalMissesEl.textContent = String(result.misses);
  if (_finalFalseAlarmsEl) _finalFalseAlarmsEl.textContent = String(result.falseAlarms);
  if (_finalSpeedEl) _finalSpeedEl.textContent = `${result.lowestDisplayTime} ms`;
  if (_finalDeckPassesEl) _finalDeckPassesEl.textContent = String(result.deckPasses);
}

/**
 * Show the game area in place of the welcome and end panels.
 */
function showGameArea() {
  if (_instructionsEl) _instructionsEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  if (_gameAreaEl) _gameAreaEl.hidden = false;
}

/**
 * Initialize plugin DOM references and event listeners.
 *
 * @param {HTMLElement|null} gameContainer
 * @param {{ settings: object, saveSettings: Function }} [context] - Saved settings.
 */
function init(gameContainer, context) {
  _container = gameContainer;
  setPracticeControls(PRACTICE_CONTROLS);
  if (!_container) return;

  _instructionsEl = _container.querySelector('#cr-instructions');
  _gameAreaEl = _container.querySelector('#cr-game-area');
  _endPanelEl = _container.querySelector('#cr-end-panel');

  _startBtn = _container.querySelector('#cr-start-btn');
  _replayTutorialBtn = _container.querySelector('#cr-replay-tutorial-btn');
  _stopBtn = _container.querySelector('#cr-stop-btn');
  _playAgainBtn = _container.querySelector('#cr-play-again-btn');
  _returnBtn = _container.querySelector('#cr-return-btn');
  _reactionZoneBtn = _container.querySelector('#cr-reaction-zone');
  _cardSoundToggleEl = _container.querySelector('#cr-card-sound-toggle');
  _hintToggleEl = _container.querySelector('#cr-hint-toggle');

  _cardEl = _container.querySelector('#cr-card');
  _deckCardEl = _container.querySelector('#cr-deck-card');
  _feedbackEl = _container.querySelector('#cr-feedback');

  _scoreEl = _container.querySelector('#cr-score');
  _hitsEl = _container.querySelector('#cr-hits');
  _missesEl = _container.querySelector('#cr-misses');
  _falseAlarmsEl = _container.querySelector('#cr-false-alarms');
  _displayTimeEl = _container.querySelector('#cr-display-time');
  _deckProgressEl = _container.querySelector('#cr-deck-progress');
  _sessionTimerEl = _container.querySelector('#cr-session-timer');
  _trendLineEl = _container.querySelector('#cr-trend-line');
  _trendMaxLineEl = _container.querySelector('#cr-trend-max');
  _trendEmptyEl = _container.querySelector('#cr-trend-empty');
  _trendLatestEl = _container.querySelector('#cr-trend-latest');

  _finalScoreEl = _container.querySelector('#cr-final-score');
  _finalHitsEl = _container.querySelector('#cr-final-hits');
  _finalMissesEl = _container.querySelector('#cr-final-misses');
  _finalFalseAlarmsEl = _container.querySelector('#cr-final-false-alarms');
  _finalSpeedEl = _container.querySelector('#cr-final-speed');
  _finalDeckPassesEl = _container.querySelector('#cr-final-deck-passes');

  game.initGame();
  renderDeckBack();
  updateStats();

  if (_startBtn) _startBtn.addEventListener('click', start);
  // Replay always shows the tutorial, then starts a session.
  if (_replayTutorialBtn) {
    _replayTutorialBtn.addEventListener('click', () => {
      void tutorial.replay(tutorialOptions());
    });
  }
  if (_stopBtn) _stopBtn.addEventListener('click', stop);
  if (_playAgainBtn) _playAgainBtn.addEventListener('click', start);
  if (_returnBtn) _returnBtn.addEventListener('click', returnToMainMenu);
  // Space is handled only by the document-level listener; a second listener here would
  // run handleKeyDown twice for one press while the zone has focus.
  if (_reactionZoneBtn) _reactionZoneBtn.addEventListener('click', handleReaction);
  if (_hintToggleEl) _hintToggleEl.addEventListener('change', updateHintVisibility);
  bindSettingCheckbox(_cardSoundToggleEl, context, 'cardSound');
  bindSettingCheckbox(_hintToggleEl, context, 'showHints');
  updateHintVisibility();
}

/**
 * Start the Card Rat game session immediately (without tutorial gating).
 */
function beginGameSession() {
  clearDealTimer();
  detachGlobalKeyListener();

  game.initGame();
  game.startGame();
  attachGlobalKeyListener();
  showGameArea();
  // The Start or Play Again button is now hidden; move focus into the game (WCAG 2.4.3).
  if (_reactionZoneBtn) _reactionZoneBtn.focus();

  timerService.startTimer((elapsedMs) => {
    if (_sessionTimerEl) {
      _sessionTimerEl.textContent = timerService.formatDuration(elapsedMs);
    }
  });

  if (_sessionTimerEl) {
    _sessionTimerEl.textContent = '00:00';
  }

  if (_feedbackEl) {
    _feedbackEl.textContent = 'Game started. Build 3-hit streaks on pairs, sandwiches, and jokers.';
  }
  updateHintVisibility();

  renderDeckBack();
  beginDealLoop();
}

/**
 * Card display and slap controls the tutorial uses to play practice rounds.
 *
 * @type {import('./tutorial/tutorial.js').PracticeRoundControls}
 */
const PRACTICE_CONTROLS = Object.freeze({
  startRound() {
    showGameArea();
    attachGlobalKeyListener();
    updateHintVisibility();
    renderDeckBack();
  },
  dealCard(card, mustReact) {
    playDealSound();
    renderCard(card);
    showDealHint(mustReact);
  },
  stopRound: detachGlobalKeyListener,
  getSlapZone: () => _reactionZoneBtn,
  showSlapResult: showReactionFeedback,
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
 * Start the Card Rat game, showing the tutorial if needed.
 *
 * @returns {Promise<void>}
 */
function start() {
  return tutorial.startIfNeeded(tutorialOptions());
}

/**
 * Stop the game, persist score, and show summary.
 *
 * With no session running (on the welcome screen, during the tutorial, or when the app
 * quits after a session ended) there is nothing to save and the screen is left alone,
 * except that leaving a tutorial this way cancels it and returns to the welcome screen.
 *
 * @returns {{
 *   score: number,
 *   triggerHits: number,
 *   misses: number,
 *   falseAlarms: number,
 *   cardsShown: number,
 *   deckPasses: number,
 *   lowestDisplayTime: number,
 *   duration: number,
 * }}
 */
function stop() {
  clearDealTimer();
  detachGlobalKeyListener();

  if (!game.isRunning()) {
    if (tutorial.isActive()) reset();
    return {
      score: game.getScore(),
      triggerHits: game.getTriggerHits(),
      misses: game.getMisses(),
      falseAlarms: game.getFalseAlarms(),
      cardsShown: game.getCardsShown(),
      deckPasses: game.getDeckPasses(),
      lowestDisplayTime: game.getLowestDisplayTimeMs(),
      duration: 0,
    };
  }

  const sessionDurationMs = timerService.stopTimer();
  const result = game.stopGame();

  void saveScore(
    game.GAME_ID,
    {
      score: result.score,
      sessionDurationMs,
      lowestDisplayTime: result.lowestDisplayTime,
    },
    (previousRecord) => ({
      bestTriggerHits: Math.max(previousRecord.bestTriggerHits || 0, result.triggerHits),
    }),
  );

  showEndPanel(result);
  return result;
}

/**
 * Reset game UI state to pre-start view.
 */
function reset() {
  tutorial.cancel();
  clearDealTimer();
  detachGlobalKeyListener();
  timerService.resetTimer();
  game.initGame();

  if (_instructionsEl) _instructionsEl.hidden = false;
  if (_gameAreaEl) _gameAreaEl.hidden = true;
  if (_endPanelEl) _endPanelEl.hidden = true;
  if (_sessionTimerEl) _sessionTimerEl.textContent = '00:00';

  if (_feedbackEl) {
    _feedbackEl.textContent = 'React to pairs, sandwiches, and jokers.';
  }
  updateHintVisibility();

  renderDeckBack();
  updateStats();
}

export default {
  name,
  init,
  start,
  stop,
  reset,
};

/**
 * gamePause.js — Pauses the running game, and counts down before it continues.
 *
 * The countdown gives the player time to look back at the game. It is a modal, so nothing in
 * the game can be clicked or answered until play continues.
 *
 * @file Game pause and resume countdown.
 */

import { silenceSounds } from './audioService.js';
import * as gameClock from './gameClock.js';
import { isolateModal } from './modalIsolation.js';

/** Number the countdown starts from, one per second. */
export const COUNTDOWN_FROM = 3;

/** Takes down the countdown on screen, or null when there is none. @type {Function|null} */
let _closeCountdown = null;

/**
 * Show the countdown, then call `onDone`.
 *
 * @param {HTMLElement} panel - The countdown dialog.
 * @param {() => void} onDone
 */
function showCountdown(panel, onDone) {
  const value = panel.querySelector('#resume-countdown-value');
  const previousFocus = document.activeElement;
  const releasePage = isolateModal(panel);
  // Games listen for keys on document; stop them here so none is taken as an answer.
  const blockKey = (event) => event.stopPropagation();
  let count = COUNTDOWN_FROM;

  value.textContent = String(count);
  panel.hidden = false;
  panel.addEventListener('keydown', blockKey);
  panel.focus();

  const timerId = setInterval(() => {
    count -= 1;
    if (count > 0) {
      value.textContent = String(count);
      return;
    }
    _closeCountdown();
    onDone();
  }, 1000);

  _closeCountdown = () => {
    _closeCountdown = null;
    clearInterval(timerId);
    panel.hidden = true;
    panel.removeEventListener('keydown', blockKey);
    releasePage();
    previousFocus.focus();
  };
}

/** Pause the running game, if any, and silence it. Ends a countdown that is still showing. */
export function pauseGame() {
  if (_closeCountdown) _closeCountdown();
  gameClock.pause();
  silenceSounds();
}

/** Continue the paused game after a countdown, or at once when nothing was being timed. */
export function resumeGame() {
  const panel = document.getElementById('resume-countdown');
  if (panel && gameClock.isActive()) {
    showCountdown(panel, gameClock.resume);
  } else {
    gameClock.resume();
  }
}

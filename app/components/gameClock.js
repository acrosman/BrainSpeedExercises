/**
 * gameClock.js — Timers that stop while the game is paused.
 *
 * Every timer a game uses for play goes through this clock, so pausing it pauses whichever
 * game is running. A stimulus (images to remember, sounds to judge, a card to react to) cannot
 * be paused halfway and still be fair, so a game registers it with runStimulus() and the clock
 * starts it again after the pause instead.
 *
 * @file Pausable clock shared by the games and the session timer.
 */

/**
 * @typedef {object} GameTimer
 * @property {() => void} callback
 * @property {number} remainingMs - Time left when the timer was last started or paused.
 * @property {number|null} repeatMs - Interval length, or null for a timeout.
 * @property {number} dueAt - When it fires, as a `Date.now()` value.
 * @property {ReturnType<typeof setTimeout>|null} id - The browser timer behind it.
 */

/** Timers that have not finished or been cleared. @type {Set<GameTimer>} */
const _timers = new Set();

/** When the current pause began (`Date.now()`), or null when not paused. */
let _pausedAt = null;

/** Total length of all finished pauses, in ms. */
let _pausedMs = 0;

/** The stimulus in progress, if any. @type {{ start: () => void, cancel: () => void }|null} */
let _stimulus = null;

/** Whether the stimulus has to start (again) when the pause ends. */
let _restartStimulus = false;

/**
 * Start the browser timer for the time a game timer has left.
 *
 * @param {GameTimer} timer
 */
function arm(timer) {
  timer.dueAt = Date.now() + timer.remainingMs;
  timer.id = setTimeout(() => {
    if (timer.repeatMs === null) {
      _timers.delete(timer);
    } else {
      // Count from when it was due, so small delays do not add up over a session.
      timer.remainingMs = Math.max(0, timer.repeatMs - (Date.now() - timer.dueAt));
      arm(timer);
    }
    timer.callback();
  }, timer.remainingMs);
}

/**
 * Create a timer and start it, unless the clock is paused.
 *
 * @param {() => void} callback
 * @param {number} ms
 * @param {number|null} repeatMs
 * @returns {GameTimer}
 */
function addTimer(callback, ms, repeatMs) {
  const timer = { callback, remainingMs: ms, repeatMs, dueAt: 0, id: null };
  _timers.add(timer);
  if (!isPaused()) arm(timer);
  return timer;
}

/**
 * Like `setTimeout`, but time spent paused does not count.
 *
 * @param {() => void} callback
 * @param {number} ms
 * @returns {GameTimer} Pass it to {@link clearTimer} to cancel it.
 */
export function startTimeout(callback, ms) {
  return addTimer(callback, ms, null);
}

/**
 * Like `setInterval`, but time spent paused does not count.
 *
 * @param {() => void} callback
 * @param {number} ms
 * @returns {GameTimer} Pass it to {@link clearTimer} to cancel it.
 */
export function startInterval(callback, ms) {
  return addTimer(callback, ms, ms);
}

/**
 * Cancel a timeout or interval. Does nothing for null or a timer that already finished.
 *
 * @param {GameTimer|null} timer
 */
export function clearTimer(timer) {
  if (timer === null) return;
  clearTimeout(timer.id);
  _timers.delete(timer);
}

/**
 * The current time in ms, leaving out every pause. Only the difference between two readings
 * means anything.
 *
 * @returns {number}
 */
export function now() {
  return (_pausedAt ?? Date.now()) - _pausedMs;
}

/**
 * Begin a stimulus that must be seen or heard whole. If the game is paused before
 * {@link endStimulus}, the clock calls `cancel` at once and `start` again after the pause.
 * Nothing is scored for the part that was cut off.
 *
 * @param {() => void} start - Shows or plays the stimulus. Runs now, or after the pause if the
 *   clock is already paused. For a fair second try, pick new content each time it runs.
 * @param {() => void} cancel - Cancels its timers and frames and hides what it showed.
 */
export function runStimulus(start, cancel) {
  _stimulus = { start, cancel };
  if (isPaused()) {
    _restartStimulus = true;
  } else {
    start();
  }
}

/** Mark the stimulus as finished or abandoned, so a pause no longer restarts it. */
export function endStimulus() {
  _stimulus = null;
  _restartStimulus = false;
}

/** Stop every game timer and cut off the stimulus in progress. Safe to call when paused. */
export function pause() {
  if (isPaused()) return;
  if (_stimulus) {
    // `cancel` is usually the game's own cleanup, which also ends the stimulus.
    const stimulus = _stimulus;
    stimulus.cancel();
    _stimulus = stimulus;
    _restartStimulus = true;
  }
  _pausedAt = Date.now();
  _timers.forEach((timer) => {
    clearTimeout(timer.id);
    // A system clock change must not leave a timer longer than it started.
    timer.remainingMs = Math.min(timer.remainingMs, Math.max(0, timer.dueAt - _pausedAt));
  });
}

/** Continue every game timer and restart a stimulus that was cut off. */
export function resume() {
  if (!isPaused()) return;
  _pausedMs += Date.now() - _pausedAt;
  _pausedAt = null;
  _timers.forEach(arm);
  if (_restartStimulus) {
    _restartStimulus = false;
    _stimulus.start();
  }
}

/**
 * Whether the clock is paused.
 *
 * @returns {boolean}
 */
export function isPaused() {
  return _pausedAt !== null;
}

/**
 * Whether anything is being timed: a session, or a practice round that is not simply waiting
 * for an answer.
 *
 * @returns {boolean}
 */
export function isActive() {
  return _timers.size > 0 || _stimulus !== null;
}

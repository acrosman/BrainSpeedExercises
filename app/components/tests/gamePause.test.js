/** @jest-environment jsdom */
import {
  jest, describe, test, expect, beforeEach, afterEach,
} from '@jest/globals';
import { readFileSync } from 'fs';

const silenceSounds = jest.fn();
jest.unstable_mockModule('../audioService.js', () => ({ silenceSounds }));

const gameClock = await import('../gameClock.js');
const { pauseGame, resumeGame, COUNTDOWN_FROM } = await import('../gamePause.js');

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const BODY = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

const panel = () => document.getElementById('resume-countdown');
const count = () => document.getElementById('resume-countdown-value').textContent;
const answer = () => document.getElementById('answer');

describe('gamePause', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    document.body.innerHTML = BODY;
    document.getElementById('game-container').innerHTML = '<button id="answer">Answer</button>';
    answer().focus();
    gameClock.startInterval(() => {}, 1000);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  test('pauses the clock and silences the game', () => {
    pauseGame();
    expect(gameClock.isPaused()).toBe(true);
    expect(silenceSounds).toHaveBeenCalled();
    gameClock.resume();
  });

  test('counts down over the game, then returns focus and continues', () => {
    pauseGame();
    resumeGame();

    expect(panel().hidden).toBe(false);
    expect(document.activeElement).toBe(panel());
    expect(document.getElementById('game-container').hasAttribute('inert')).toBe(true);
    for (let n = COUNTDOWN_FROM; n > 0; n -= 1) {
      expect(count()).toBe(String(n));
      expect(gameClock.isPaused()).toBe(true);
      jest.advanceTimersByTime(1000);
    }

    expect(panel().hidden).toBe(true);
    expect(gameClock.isPaused()).toBe(false);
    expect(document.activeElement).toBe(answer());
    expect(document.getElementById('game-container').hasAttribute('inert')).toBe(false);
  });

  test('keeps key presses during the countdown away from the game', () => {
    const listener = jest.fn();
    document.addEventListener('keydown', listener);
    pauseGame();
    resumeGame();

    panel().dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(listener).not.toHaveBeenCalled();
    document.removeEventListener('keydown', listener);
    jest.advanceTimersByTime(3000);
  });

  test('pausing during the countdown takes it down and stays paused', () => {
    pauseGame();
    resumeGame();
    jest.advanceTimersByTime(1500);

    pauseGame();
    jest.advanceTimersByTime(5000);

    expect(panel().hidden).toBe(true);
    expect(gameClock.isPaused()).toBe(true);
    expect(document.activeElement).toBe(answer());

    resumeGame();
    expect(count()).toBe('3');
    jest.advanceTimersByTime(3000);
    expect(gameClock.isPaused()).toBe(false);
  });

  test('continues at once when the countdown markup is missing', () => {
    panel().remove();
    pauseGame();
    resumeGame();
    expect(gameClock.isPaused()).toBe(false);
  });
});

test('continues at once when nothing is being timed', async () => {
  jest.resetModules();
  const idleClock = await import('../gameClock.js');
  const idlePause = await import('../gamePause.js');
  document.body.innerHTML = BODY;

  idlePause.pauseGame();
  idlePause.resumeGame();

  expect(idleClock.isPaused()).toBe(false);
  expect(panel().hidden).toBe(true);
});

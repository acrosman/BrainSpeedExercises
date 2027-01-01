/** @jest-environment jsdom */
/**
 * @file Pauses every real game, in a session and in tutorial practice, and checks that it
 * stands still and then continues fairly. Only the browser's canvas, audio, and IPC are faked.
 */
import {
  jest, describe, test, expect, beforeEach, afterEach,
} from '@jest/globals';
import { readdirSync, readFileSync } from 'fs';
import * as gameClock from '../components/gameClock.js';
import { getElapsedMs } from '../components/timerService.js';

const GAMES_URL = new URL('./', import.meta.url);
const GAME_IDS = readdirSync(GAMES_URL, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
  .map((entry) => entry.name);

/** Games whose trials wait for an answer. Card Rat and Otter Stop move on by themselves. */
const UNTIMED_ANSWER_GAMES = GAME_IDS.filter((id) => !['card-rat', 'otter-stop'].includes(id));

/** Canvas context that only counts how often something is drawn. */
let draws = 0;
const context2d = new Proxy({}, {
  get: (_target, key) => (key === 'createImageData'
    ? (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) })
    : () => { draws += 1; }),
  set: () => true,
});

/** An image that is loaded as soon as it is asked for. */
class LoadedImage {
  decode = () => Promise.resolve();

  set onload(callback) { callback(); }
}

let plugin;
let container;
let random;
let saved;

/**
 * Loads a game the way the shell does and presses Start.
 *
 * @param {string} id
 * @param {boolean} tutorialSeen - False starts the tutorial instead of a session.
 */
async function startGame(id, tutorialSeen) {
  const manifest = JSON.parse(readFileSync(new URL(`${id}/manifest.json`, GAMES_URL), 'utf8'));
  window.api = {
    invoke: jest.fn(async (channel, payload) => {
      if (channel === 'progress:save') saved = payload.data;
      if (channel === 'games:listImages') return ['a.png', 'b.png', 'c.png'];
      return { games: {}, tutorials: tutorialSeen ? { [id]: true } : {} };
    }),
  };
  container.innerHTML = readFileSync(new URL(`${id}/interface.html`, GAMES_URL), 'utf8');
  // Computing a full-size pattern for every frame is slow, and nothing here looks at it.
  container.querySelectorAll('canvas').forEach((canvas) => {
    canvas.width = 10;
    canvas.height = 10;
  });
  ({ default: plugin } = await import(`./${id}/${manifest.entryPoint}`));
  plugin.init(container, { settings: manifest.settings ?? {}, saveSettings: jest.fn() });
  await jest.advanceTimersByTimeAsync(0);
  container.querySelector('button[id*="-start"]').click();
  await jest.advanceTimersByTimeAsync(0);
}

/** Everything the player could notice, plus how much new content was picked. */
const snapshot = () => ({
  html: container.innerHTML,
  draws,
  picks: random.mock.calls.length,
});

/** Pauses for a minute and checks that nothing moved. */
async function pauseForAMinute() {
  gameClock.pause();
  const before = snapshot();
  await jest.advanceTimersByTimeAsync(60000);
  expect(snapshot()).toEqual(before);
  return before;
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2027-01-15T12:00:00') });
  HTMLCanvasElement.prototype.getContext = () => context2d;
  Element.prototype.scrollIntoView = jest.fn();
  globalThis.fetch = jest.fn(async () => ({ ok: true, text: async () => '<p>Slide</p>' }));
  globalThis.Image = LoadedImage;
  random = jest.spyOn(Math, 'random');
  container = document.createElement('main');
  document.body.replaceChildren(container);
  saved = null;
});

afterEach(() => {
  gameClock.resume();
  if (plugin) plugin.reset();
  random.mockRestore();
  jest.useRealTimers();
});

describe('pausing a game', () => {
  test('covers every game', () => {
    expect(GAME_IDS).toHaveLength(10);
  });

  test.each(GAME_IDS)('%s: replaces a cut-off trial and leaves out the paused time', async (id) => {
    await startGame(id, true);
    await jest.advanceTimersByTimeAsync(id === 'otter-stop' ? 600 : 30);
    const shownCard = container.querySelector('#cr-card')?.getAttribute('aria-label');

    const playedBeforePause = getElapsedMs();
    const paused = await pauseForAMinute();
    gameClock.resume();

    if (id === 'card-rat') {
      expect(container.querySelector('#cr-card').getAttribute('aria-label')).toBe(shownCard);
    } else {
      expect(snapshot().picks).toBeGreaterThan(paused.picks);
    }
    await jest.advanceTimersByTimeAsync(2000);
    expect(snapshot()).not.toEqual(paused);

    expect(getElapsedMs()).toBe(playedBeforePause + 2000);
  });

  test.each(UNTIMED_ANSWER_GAMES)('%s: keeps a trial that is waiting for an answer', async (id) => {
    await startGame(id, true);
    await jest.advanceTimersByTimeAsync(20000);

    const paused = await pauseForAMinute();
    gameClock.resume();
    await jest.advanceTimersByTimeAsync(500);

    expect(snapshot().picks).toBe(paused.picks);
  });

  test.each(GAME_IDS)('%s: can be stopped while paused', async (id) => {
    await startGame(id, true);
    await jest.advanceTimersByTimeAsync(1500);
    await pauseForAMinute();

    expect(getElapsedMs()).toBe(1500);
    await plugin.stop();
    await jest.advanceTimersByTimeAsync(0);
    gameClock.resume();
    const ended = snapshot();
    await jest.advanceTimersByTimeAsync(5000);

    expect(snapshot()).toEqual(ended);
    expect(gameClock.isActive()).toBe(false);
  });

  test.each(GAME_IDS)('%s: pauses and continues a practice round', async (id) => {
    await startGame(id, false);
    for (let i = 0; i < 20 && document.querySelector('.tutorial-overlay'); i += 1) {
      document.querySelector('#tutorial-overlay-next').click();
      await jest.advanceTimersByTimeAsync(0);
    }
    expect(document.querySelector('.tutorial-coach')).not.toBeNull();
    await jest.advanceTimersByTimeAsync(id === 'otter-stop' ? 600 : 30);

    const paused = await pauseForAMinute();
    gameClock.resume();
    await jest.advanceTimersByTimeAsync(10000);

    expect(snapshot()).not.toEqual(paused);
    expect(saved).toBeNull();
  });
});

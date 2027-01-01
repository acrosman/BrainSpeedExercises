/** @jest-environment jsdom */
import {
  jest, describe, test, expect, beforeEach, afterEach,
} from '@jest/globals';
import * as gameClock from '../gameClock.js';

describe('gameClock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    gameClock.endStimulus();
    gameClock.resume();
    jest.useRealTimers();
  });

  test('a timeout keeps the time it had left', () => {
    const callback = jest.fn();
    gameClock.startTimeout(callback, 1000);
    jest.advanceTimersByTime(700);
    gameClock.pause();
    expect(gameClock.isPaused()).toBe(true);
    jest.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();

    gameClock.resume();
    jest.advanceTimersByTime(299);
    expect(callback).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(gameClock.isActive()).toBe(false);
  });

  test('an interval keeps its rhythm across a pause', () => {
    const callback = jest.fn();
    const timer = gameClock.startInterval(callback, 1000);
    jest.advanceTimersByTime(2400);
    gameClock.pause();
    jest.advanceTimersByTime(5000);
    gameClock.resume();
    expect(callback).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(600);
    expect(callback).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(1000);
    expect(callback).toHaveBeenCalledTimes(4);

    gameClock.clearTimer(timer);
    jest.advanceTimersByTime(5000);
    expect(callback).toHaveBeenCalledTimes(4);
  });

  test('a timer started during a pause waits for it to end', () => {
    const callback = jest.fn();
    gameClock.pause();
    gameClock.startTimeout(callback, 100);
    jest.advanceTimersByTime(5000);
    expect(callback).not.toHaveBeenCalled();

    gameClock.resume();
    jest.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test('a timer cleared during a pause never fires', () => {
    const callback = jest.fn();
    const timer = gameClock.startTimeout(callback, 100);
    gameClock.pause();
    gameClock.clearTimer(timer);
    gameClock.clearTimer(null);
    gameClock.resume();
    jest.advanceTimersByTime(1000);
    expect(callback).not.toHaveBeenCalled();
  });

  test('now() leaves out every pause, and pausing or resuming twice changes nothing', () => {
    const start = gameClock.now();
    jest.advanceTimersByTime(1000);
    gameClock.pause();
    jest.advanceTimersByTime(3000);
    gameClock.pause();
    expect(gameClock.now() - start).toBe(1000);
    jest.advanceTimersByTime(3000);
    gameClock.resume();
    gameClock.resume();
    jest.advanceTimersByTime(500);
    expect(gameClock.now() - start).toBe(1500);
  });

  test('a cut-off stimulus is cancelled at once and starts again on resume', () => {
    const start = jest.fn();
    // Games end the stimulus in the same cleanup they use to cancel it.
    const cancel = jest.fn(gameClock.endStimulus);
    gameClock.runStimulus(start, cancel);
    expect(start).toHaveBeenCalledTimes(1);

    gameClock.pause();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    gameClock.resume();
    expect(start).toHaveBeenCalledTimes(2);

    gameClock.pause();
    gameClock.resume();
    expect(start).toHaveBeenCalledTimes(3);
  });

  test('a stimulus that ended is left alone', () => {
    const start = jest.fn();
    const cancel = jest.fn();
    gameClock.runStimulus(start, cancel);
    gameClock.endStimulus();
    gameClock.pause();
    gameClock.resume();
    expect(start).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  test('a stimulus abandoned during the pause does not start again', () => {
    const start = jest.fn();
    gameClock.runStimulus(start, jest.fn());
    gameClock.pause();
    gameClock.endStimulus();
    gameClock.resume();
    expect(start).toHaveBeenCalledTimes(1);
  });

  test('a stimulus begun during a pause waits for it to end', () => {
    const start = jest.fn();
    gameClock.pause();
    gameClock.runStimulus(start, jest.fn());
    expect(start).not.toHaveBeenCalled();
    expect(gameClock.isActive()).toBe(true);
    gameClock.resume();
    expect(start).toHaveBeenCalledTimes(1);
  });
});

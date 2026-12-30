/** @jest-environment node */
/**
 * progress.noWindow.test.js - Tests for Field of View progress saving where `window` is absent.
 *
 * These run in the node environment because jsdom's `window` cannot be deleted on Node 26.
 *
 * @file Tests for Field of View progress persistence outside a browser environment.
 */
import { describe, test, expect } from '@jest/globals';
import { saveProgress } from '../progress.js';

describe('saveProgress without a window', () => {
  test('does nothing when window is undefined', () => {
    expect(typeof window).toBe('undefined');
    expect(() => saveProgress({ thresholdMs: 100, trialsCompleted: 3, recentAccuracy: 0.8 }))
      .not.toThrow();
  });
});

/** @jest-environment node */
/**
 * gameUtils.noWindow.test.js — Tests for app/components/gameUtils.js where `window` is absent.
 *
 * These run in the node environment because jsdom's `window` cannot be deleted on Node 26.
 *
 * @file Tests for the game utilities outside a browser environment.
 */

import { describe, it, expect } from '@jest/globals';
import { returnToMainMenu } from '../gameUtils.js';

describe('returnToMainMenu() without a window', () => {
  it('does not throw when window is undefined', () => {
    expect(typeof window).toBe('undefined');
    expect(() => returnToMainMenu()).not.toThrow();
  });
});

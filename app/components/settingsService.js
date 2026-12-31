/**
 * settingsService.js — Persistent settings for the app and for each game.
 *
 * Holds the settings in memory, applies defaults and validation, and saves every change to
 * the main process. The shell uses it; games receive their own settings through the context
 * passed to `init()` (see {@link createGameContext}).
 *
 * @file Renderer settings service.
 */

import { logger } from './logService.js';

/** Defaults for application-wide settings. `masterVolume` runs from 0 to 1. */
export const DEFAULT_APP_SETTINGS = Object.freeze({ masterVolume: 1 });

/** Saved values only; defaults are applied when they are read. */
let _settings = { app: {}, games: {} };

/** The last queued save, so writes reach the disk one at a time and in order. */
let _pendingSave = Promise.resolve();

/**
 * Keep the stored values that match the type of their default, and fill in the rest.
 * Settings without a default are dropped.
 *
 * @param {object} defaults
 * @param {object} [stored]
 * @returns {object}
 */
function withDefaults(defaults, stored) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const value = stored?.[key];
    return [key, typeof value === typeof fallback ? value : fallback];
  }));
}

/**
 * Queue a save of the current settings. A failed save is logged and never thrown.
 *
 * @returns {Promise<void>}
 */
function save() {
  if (!window.api) return _pendingSave;
  const snapshot = JSON.parse(JSON.stringify(_settings));
  _pendingSave = _pendingSave
    .then(() => window.api.invoke('settings:save', snapshot))
    .catch((err) => logger.error('Failed to save settings.', err));
  return _pendingSave;
}

/**
 * Load the saved settings, replacing what is in memory. On failure the defaults apply.
 *
 * @returns {Promise<void>}
 */
export async function loadSettings() {
  let stored = null;
  if (window.api) {
    try {
      stored = await window.api.invoke('settings:load');
    } catch (err) {
      logger.error('Failed to load settings.', err);
    }
  }
  _settings = { app: { ...stored?.app }, games: { ...stored?.games } };
}

/**
 * The application settings, with defaults applied.
 *
 * @returns {{ masterVolume: number }}
 */
export function getAppSettings() {
  return withDefaults(DEFAULT_APP_SETTINGS, _settings.app);
}

/**
 * Change application settings and save them.
 *
 * @param {object} patch - Settings to change.
 * @returns {Promise<void>}
 */
export function saveAppSettings(patch) {
  _settings.app = { ..._settings.app, ...patch };
  return save();
}

/**
 * One game's settings, limited to the keys it declares defaults for.
 *
 * @param {string} gameId
 * @param {object} [defaults] - The `settings` object from the game's manifest.
 * @returns {object}
 */
export function getGameSettings(gameId, defaults = {}) {
  return withDefaults(defaults, _settings.games[gameId]);
}

/**
 * Change one game's settings and save them.
 *
 * @param {string} gameId
 * @param {object} patch - Settings to change.
 * @returns {Promise<void>}
 */
export function saveGameSettings(gameId, patch) {
  _settings.games[gameId] = { ..._settings.games[gameId], ...patch };
  return save();
}

/**
 * Build the context the shell passes to a game's `init()`.
 *
 * @param {{ id: string, settings?: object }} manifest
 * @returns {{ settings: object, saveSettings: (patch: object) => Promise<void> }}
 */
export function createGameContext(manifest) {
  return {
    settings: getGameSettings(manifest.id, manifest.settings),
    saveSettings: (patch) => saveGameSettings(manifest.id, patch),
  };
}

/**
 * Resolves once every queued save has finished.
 *
 * @returns {Promise<void>}
 */
export function flushSettings() {
  return _pendingSave;
}

/**
 * settingsManager.js — Persistent settings storage for BrainSpeedExercises.
 *
 * Reads and writes `<userData>/settings.json`. Runs in the main process only; the renderer
 * reaches it through the `settings:*` IPC channels. Defaults and validation of individual
 * settings belong to the renderer's settingsService.
 *
 * @file Settings file persistence.
 */

import fs from 'fs/promises';
import path from 'path';
import { app } from 'electron';
import log from 'electron-log';
import { migrateSettings } from '../games/renamedGames.js';

/**
 * Absolute path of the settings file.
 *
 * @returns {string}
 */
function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

/**
 * Whether a value is a plain (non-null, non-array) object.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Load the saved settings. A missing, unreadable, or corrupt file yields an empty object, so
 * the app starts with its defaults. Settings of renamed games are returned under their
 * current IDs.
 *
 * @returns {Promise<object>}
 */
export async function loadSettings() {
  try {
    const data = JSON.parse(await fs.readFile(settingsPath(), 'utf8'));
    return isObject(data) ? migrateSettings(data) : {};
  } catch (err) {
    if (err.code !== 'ENOENT') {
      log.warn(`Could not read settings, using defaults: ${err.message}`);
    }
    return {};
  }
}

/**
 * Save the settings, writing a temporary file first so a crash cannot leave a partial file.
 *
 * @param {object} data - The whole settings object.
 * @returns {Promise<void>}
 * @throws {Error} If data is not an object or the write fails.
 */
export async function saveSettings(data) {
  if (!isObject(data)) {
    throw new Error('Settings must be an object.');
  }
  const filePath = settingsPath();
  const tmpPath = `${filePath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

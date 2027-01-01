/**
 * renamedGames.js — Carries saved data over when a game's ID changes.
 *
 * Progress and settings are stored by game ID, so a renamed game would otherwise lose its
 * history. The progress and settings managers pass every file they load through this module.
 * The next save writes the new IDs to disk.
 *
 * @file Migration of saved data for renamed games (main process).
 */

/**
 * Old game ID → current game ID. Keep every entry: a player can upgrade from any version.
 * If a game is renamed twice, point both of its old IDs at the current one.
 *
 * @type {Map<string, string>}
 */
export const RENAMED_GAMES = new Map([
  ['orbit-sprite-memory', 'hop-around-memory'],
]);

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
 * Add two numbers.
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function add(a, b) {
  return a + b;
}

/**
 * Combine two objects, calling `combine` for each key that both define. If only one of them
 * is an object, it is returned as it is. A damaged file must never throw here: the shell treats
 * a failed load as empty progress, and the next save would overwrite the whole file.
 *
 * @param {object} a
 * @param {object} b
 * @param {(aValue: any, bValue: any, key: string) => any} combine
 * @returns {object}
 */
function mergeObjects(a, b, combine) {
  if (!isObject(a)) return b;
  if (!isObject(b)) return a;
  const merged = { ...a };
  Object.entries(b).forEach(([key, value]) => {
    merged[key] = Object.hasOwn(a, key) ? combine(a[key], value, key) : value;
  });
  return merged;
}

/** How to combine each standard progress field (see `saveScore` in scoreService.js). */
const FIELD_MERGERS = new Map([
  ['highScore', Math.max],
  ['highestLevel', Math.max],
  ['lowestDisplayTime', Math.min],
  ['sessionsPlayed', add],
  ['lastPlayed', (a, b) => (a > b ? a : b)],
  ['dailyTime', (a, b) => mergeObjects(a, b, add)],
]);

/**
 * Combine two progress records of one game. They hold different sessions, so play time and
 * session counts add up. For a field with no rule, the current ID's value is used.
 *
 * @param {object} current - Record saved under the current ID.
 * @param {object} old - Record saved under an old ID.
 * @returns {object}
 */
function mergeRecords(current, old) {
  return mergeObjects(current, old, (currentValue, oldValue, field) => {
    const merge = FIELD_MERGERS.get(field);
    return merge ? merge(currentValue, oldValue) : currentValue;
  });
}

/**
 * Combine two tutorial flags: the tutorial was seen if either ID has seen it.
 *
 * @param {boolean} current
 * @param {boolean} old
 * @returns {boolean}
 */
function mergeTutorialFlags(current, old) {
  return current || old;
}

/**
 * Combine two sets of settings of one game. The current ID's values win.
 *
 * @param {object} current
 * @param {object} old
 * @returns {object}
 */
function mergeSettings(current, old) {
  return mergeObjects(current, old, (currentValue) => currentValue);
}

/**
 * Move the entries of one section of a saved file to the current game IDs, keeping their
 * order. A file can hold both IDs if the player ran an older version after upgrading; those
 * two entries are merged.
 *
 * @param {object} data - Contents of the file.
 * @param {string} section - Key of an object in `data` that is keyed by game ID.
 * @param {(current: any, old: any) => any} merge
 * @returns {object} A copy of `data`, or `data` itself if it has no such section.
 */
function migrateSection(data, section, merge) {
  if (!isObject(data) || !isObject(data[section])) return data;
  const migrated = new Map();
  Object.entries(data[section]).forEach(([id, entry]) => {
    const currentId = RENAMED_GAMES.get(id) ?? id;
    if (!migrated.has(currentId)) {
      migrated.set(currentId, entry);
      return;
    }
    const other = migrated.get(currentId);
    migrated.set(currentId, id === currentId ? merge(entry, other) : merge(other, entry));
  });
  return { ...data, [section]: Object.fromEntries(migrated) };
}

/**
 * Move a player's game records and tutorial flags to the current game IDs.
 *
 * @param {object} data - Contents of a progress file.
 * @returns {object}
 */
export function migrateProgress(data) {
  return migrateSection(
    migrateSection(data, 'games', mergeRecords),
    'tutorials',
    mergeTutorialFlags,
  );
}

/**
 * Move the saved game settings to the current game IDs.
 *
 * @param {object} data - Contents of the settings file.
 * @returns {object}
 */
export function migrateSettings(data) {
  return migrateSection(data, 'games', mergeSettings);
}

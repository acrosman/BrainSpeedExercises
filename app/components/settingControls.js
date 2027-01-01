/**
 * settingControls.js — Connects a game's own controls to its saved settings.
 *
 * @file Helpers for in-game setting controls.
 */

/**
 * Keep a setting checkbox in step with the game's saved settings: show the saved value, and
 * report each change so it is saved.
 *
 * @param {HTMLInputElement|null} input - The checkbox.
 * @param {{ settings: object, saveSettings: Function }} [context] - The context passed to
 *   the game's `init()`.
 * @param {string} key - The setting's name in the game's manifest.
 */
export function bindSettingCheckbox(input, context, key) {
  if (!input || !context) return;
  if (typeof context.settings[key] === 'boolean') input.checked = context.settings[key];
  input.addEventListener('change', () => {
    void context.saveSettings({ [key]: input.checked });
  });
}

/**
 * settingsPanel.js — The Settings dialog opened from the header.
 *
 * Wires the static dialog markup in index.html to the settings and audio services. The
 * dialog can be open during a game, so it keeps key presses from reaching the game.
 *
 * @file Settings dialog behavior.
 */

import { playSuccessSound, setMasterVolume } from './audioService.js';
import { getAppSettings, saveAppSettings } from './settingsService.js';

/**
 * Show a volume percentage beside the slider and announce it as the slider's value.
 *
 * @param {HTMLInputElement} slider
 * @param {HTMLElement|null} label
 */
function showVolume(slider, label) {
  const text = `${slider.value}%`;
  slider.setAttribute('aria-valuetext', text);
  if (label) label.textContent = text;
}

/**
 * Wire the Settings button and dialog. Does nothing when the markup is missing.
 */
export function initSettingsPanel() {
  const panel = document.getElementById('settings-panel');
  const openBtn = document.getElementById('settings-btn');
  const closeBtn = document.getElementById('settings-close-btn');
  const slider = document.getElementById('settings-volume');
  const label = document.getElementById('settings-volume-value');
  if (!panel || !openBtn || !closeBtn || !slider) return;

  /** Elements this dialog made inert, so closing restores only those. */
  let isolated = [];

  /** Show the dialog with the saved values and make the rest of the page inert. */
  function open() {
    slider.value = String(Math.round(getAppSettings().masterVolume * 100));
    showVolume(slider, label);
    panel.hidden = false;
    isolated = [...document.body.children]
      .filter((el) => el !== panel && !el.hasAttribute('inert'));
    isolated.forEach((el) => {
      el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', 'true');
    });
    closeBtn.focus();
  }

  /** Hide the dialog and return focus to the button that opened it. */
  function close() {
    panel.hidden = true;
    isolated.forEach((el) => {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
    });
    isolated = [];
    openBtn.focus();
  }

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  panel.addEventListener('click', (event) => {
    if (event.target === panel) close();
  });
  // Games listen for keys on document; stop them here so the slider's arrow keys are not
  // read as answers.
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') close();
  });

  slider.addEventListener('input', () => {
    showVolume(slider, label);
    setMasterVolume(Number(slider.value) / 100);
  });
  // Save once the player lets go, and play a sample at the new level.
  slider.addEventListener('change', () => {
    void saveAppSettings({ masterVolume: Number(slider.value) / 100 });
    playSuccessSound();
  });
}

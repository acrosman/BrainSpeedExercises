/** @jest-environment jsdom */
import { jest } from '@jest/globals';
import { readFileSync } from 'fs';

const playSuccessSound = jest.fn();
const setMasterVolume = jest.fn();
const saveAppSettings = jest.fn();
const pauseGame = jest.fn();
const resumeGame = jest.fn();

jest.unstable_mockModule('../audioService.js', () => ({ playSuccessSound, setMasterVolume }));
jest.unstable_mockModule('../gamePause.js', () => ({ pauseGame, resumeGame }));
jest.unstable_mockModule('../settingsService.js', () => ({
  getAppSettings: () => ({ masterVolume: 0.4 }),
  saveAppSettings,
}));

const { initSettingsPanel } = await import('../settingsPanel.js');

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const BODY = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

const byId = (id) => document.getElementById(id);

describe('settingsPanel', () => {
  /** Opens the dialog. */
  let open;

  beforeEach(() => {
    jest.clearAllMocks();
    document.body.innerHTML = BODY;
    open = initSettingsPanel();
    byId('game-container').innerHTML = '<h2>Game</h2><button id="answer">Answer</button>';
    byId('answer').focus();
    open();
  });

  test('opens with the saved volume and focuses the close button', () => {
    expect(byId('settings-panel').hidden).toBe(false);
    expect(byId('settings-volume').value).toBe('40');
    expect(byId('settings-volume').getAttribute('aria-valuetext')).toBe('40%');
    expect(byId('settings-volume-value').textContent).toBe('40%');
    expect(document.activeElement).toBe(byId('settings-close-btn'));
    expect(byId('game-container').hasAttribute('inert')).toBe(true);
  });

  test('pauses the game while open and lets it continue on close', () => {
    expect(pauseGame).toHaveBeenCalledTimes(1);
    expect(resumeGame).not.toHaveBeenCalled();

    byId('settings-close-btn').click();

    expect(pauseGame).toHaveBeenCalledTimes(1);
    expect(resumeGame).toHaveBeenCalledTimes(1);
  });

  test('applies the volume while sliding and saves it on release', () => {
    const slider = byId('settings-volume');
    slider.value = '70';

    slider.dispatchEvent(new Event('input'));
    expect(setMasterVolume).toHaveBeenCalledWith(0.7);
    expect(saveAppSettings).not.toHaveBeenCalled();

    slider.dispatchEvent(new Event('change'));
    expect(saveAppSettings).toHaveBeenCalledWith({ masterVolume: 0.7 });
    expect(playSuccessSound).toHaveBeenCalled();
  });

  test.each([
    ['the close button', () => byId('settings-close-btn').click()],
    ['a backdrop click', () => byId('settings-panel').click()],
    ['Escape', () => byId('settings-volume')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
  ])('closes on %s and restores the page', (_name, act) => {
    act();

    expect(byId('settings-panel').hidden).toBe(true);
    expect(byId('game-container').hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(byId('answer'));
  });

  test('stays open on a click inside the dialog', () => {
    byId('settings-volume').click();

    expect(byId('settings-panel').hidden).toBe(false);
  });

  test('keeps key presses away from game listeners on document', () => {
    const listener = jest.fn();
    document.addEventListener('keydown', listener);

    byId('settings-volume')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

    expect(listener).not.toHaveBeenCalled();
    document.removeEventListener('keydown', listener);
  });

  test('leaves elements that were already inert', () => {
    byId('settings-close-btn').click();
    document.querySelector('footer').setAttribute('inert', '');

    open();
    byId('settings-close-btn').click();

    expect(document.querySelector('footer').hasAttribute('inert')).toBe(true);
  });

  test('ignores a second open, so closing still restores the page', () => {
    byId('settings-volume').value = '70';
    open();
    expect(byId('settings-volume').value).toBe('70');

    byId('settings-close-btn').click();

    expect(byId('game-container').hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(byId('answer'));
  });

  test('can open over a dialog that made it inert, and restores that on close', () => {
    byId('settings-close-btn').click();
    const panel = byId('settings-panel');
    panel.setAttribute('inert', '');
    panel.setAttribute('aria-hidden', 'true');

    open();
    expect(panel.hasAttribute('inert')).toBe(false);
    expect(panel.hasAttribute('aria-hidden')).toBe(false);
    expect(byId('history-panel').hasAttribute('inert')).toBe(true);

    byId('settings-close-btn').click();
    expect(panel.hasAttribute('inert')).toBe(true);
    expect(byId('history-panel').hasAttribute('inert')).toBe(false);
  });

  test('focuses the screen heading when the previous control is gone', () => {
    byId('answer').remove();

    byId('settings-close-btn').click();

    expect(document.activeElement).toBe(document.querySelector('#game-container h2'));
  });

  test('does nothing without the markup', () => {
    document.body.innerHTML = '';

    expect(() => initSettingsPanel()()).not.toThrow();
  });
});

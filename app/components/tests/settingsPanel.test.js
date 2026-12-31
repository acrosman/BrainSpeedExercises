/** @jest-environment jsdom */
import { jest } from '@jest/globals';
import { readFileSync } from 'fs';

const playSuccessSound = jest.fn();
const setMasterVolume = jest.fn();
const saveAppSettings = jest.fn();

jest.unstable_mockModule('../audioService.js', () => ({ playSuccessSound, setMasterVolume }));
jest.unstable_mockModule('../settingsService.js', () => ({
  getAppSettings: () => ({ masterVolume: 0.4 }),
  saveAppSettings,
}));

const { initSettingsPanel } = await import('../settingsPanel.js');

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const BODY = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

const byId = (id) => document.getElementById(id);

describe('settingsPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    document.body.innerHTML = BODY;
    initSettingsPanel();
    byId('settings-btn').click();
  });

  test('opens with the saved volume and focuses the close button', () => {
    expect(byId('settings-panel').hidden).toBe(false);
    expect(byId('settings-volume').value).toBe('40');
    expect(byId('settings-volume').getAttribute('aria-valuetext')).toBe('40%');
    expect(byId('settings-volume-value').textContent).toBe('40%');
    expect(document.activeElement).toBe(byId('settings-close-btn'));
    expect(byId('game-container').hasAttribute('inert')).toBe(true);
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
    expect(document.activeElement).toBe(byId('settings-btn'));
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

    byId('settings-btn').click();
    byId('settings-close-btn').click();

    expect(document.querySelector('footer').hasAttribute('inert')).toBe(true);
  });

  test('does nothing without the markup', () => {
    document.body.innerHTML = '';

    expect(() => initSettingsPanel()).not.toThrow();
  });
});

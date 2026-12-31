/** @jest-environment jsdom */
import { jest } from '@jest/globals';
import { bindSettingCheckbox } from '../settingControls.js';

/** A checked checkbox. */
function checkbox() {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = true;
  // change events only fire on connected inputs.
  document.body.appendChild(input);
  return input;
}

describe('bindSettingCheckbox', () => {
  test('shows the saved value and reports changes', () => {
    const input = checkbox();
    const saveSettings = jest.fn();

    bindSettingCheckbox(input, { settings: { sound: false }, saveSettings }, 'sound');
    expect(input.checked).toBe(false);

    input.click();
    expect(saveSettings).toHaveBeenCalledWith({ sound: true });
  });

  test('leaves the checkbox as it is when the setting is missing', () => {
    const input = checkbox();

    bindSettingCheckbox(input, { settings: {}, saveSettings: jest.fn() }, 'sound');

    expect(input.checked).toBe(true);
  });

  test('does nothing without a checkbox or a context', () => {
    expect(() => bindSettingCheckbox(null, { settings: {} }, 'sound')).not.toThrow();
    expect(() => bindSettingCheckbox(checkbox(), undefined, 'sound')).not.toThrow();
  });
});

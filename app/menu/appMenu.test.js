/** @jest-environment node */
import { jest } from '@jest/globals';
import { buildMenuTemplate } from './appMenu.js';

describe('buildMenuTemplate', () => {
  test.each([
    ['the app menu on macOS', true, 'Brain Speed'],
    ['the File menu elsewhere', false, '&File'],
  ])('puts Settings in %s with the standard shortcut', (_name, isMac, menuLabel) => {
    const onOpenSettings = jest.fn();
    const [firstMenu] = buildMenuTemplate({ isMac, appName: 'Brain Speed', onOpenSettings });

    expect(firstMenu.label).toBe(menuLabel);
    const item = firstMenu.submenu.find(({ id }) => id === 'settings');
    expect(item.accelerator).toBe('CommandOrControl+,');

    item.click();
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  test.each([true, false])('keeps quit and the standard menus (isMac: %p)', (isMac) => {
    const template = buildMenuTemplate({ isMac, appName: 'App', onOpenSettings: jest.fn() });

    expect(template[0].submenu).toContainEqual({ role: 'quit' });
    ['editMenu', 'viewMenu', 'windowMenu'].forEach((role) => {
      expect(template).toContainEqual({ role });
    });
  });
});

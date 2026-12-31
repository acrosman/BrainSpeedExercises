/**
 * appMenu.js — Application menu template for BrainSpeedExercises.
 *
 * Runs in the main process. Matches Electron's standard menus and adds Settings where each
 * platform expects it: the app menu on macOS, the File menu elsewhere.
 *
 * @file Application menu.
 */

/**
 * Build the template for `Menu.buildFromTemplate`.
 *
 * @param {object} options
 * @param {boolean} options.isMac - Whether the app runs on macOS.
 * @param {string} options.appName - Name of the macOS app menu.
 * @param {() => void} options.onOpenSettings - Called when the player chooses Settings.
 * @returns {Electron.MenuItemConstructorOptions[]}
 */
export function buildMenuTemplate({ isMac, appName, onOpenSettings }) {
  const separator = { type: 'separator' };
  const settings = {
    id: 'settings',
    label: 'Settings…',
    accelerator: 'CommandOrControl+,',
    click: () => onOpenSettings(),
  };
  const standardMenus = [{ role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }];

  if (!isMac) {
    return [
      { label: '&File', submenu: [settings, separator, { role: 'quit' }] },
      ...standardMenus,
    ];
  }
  return [
    {
      label: appName,
      submenu: [
        { role: 'about' },
        separator,
        settings,
        separator,
        { role: 'services' },
        separator,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        separator,
        { role: 'quit' },
      ],
    },
    { role: 'fileMenu' },
    ...standardMenus,
  ];
}

/** @jest-environment node */
import { jest } from '@jest/globals';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

let userData = '';
const warn = jest.fn();

jest.unstable_mockModule('electron', () => ({ app: { getPath: () => userData } }));
jest.unstable_mockModule('electron-log', () => ({ default: { warn } }));

const { loadSettings, saveSettings } = await import('./settingsManager.js');

describe('settingsManager', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    userData = await mkdtemp(path.join(os.tmpdir(), 'bsx-settings-'));
  });

  afterEach(async () => {
    await rm(userData, { recursive: true, force: true });
  });

  test('returns an empty object when there is no file', async () => {
    await expect(loadSettings()).resolves.toEqual({});
    expect(warn).not.toHaveBeenCalled();
  });

  test('saves and reloads settings without leaving a temporary file', async () => {
    const data = { app: { masterVolume: 0.5 }, games: {} };
    await saveSettings(data);

    await expect(loadSettings()).resolves.toEqual(data);
    await expect(readdir(userData)).resolves.toEqual(['settings.json']);
    const raw = await readFile(path.join(userData, 'settings.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual(data);
  });

  test('returns a renamed game\'s settings under its current ID', async () => {
    await saveSettings({ games: { 'orbit-sprite-memory': { showTargetImage: false } } });

    await expect(loadSettings()).resolves.toEqual({
      games: { 'hop-around-memory': { showTargetImage: false } },
    });
  });

  test('falls back to defaults and warns on a corrupt file', async () => {
    await writeFile(path.join(userData, 'settings.json'), '{ nope');

    await expect(loadSettings()).resolves.toEqual({});
    expect(warn).toHaveBeenCalled();
  });

  test('ignores a file that does not hold an object', async () => {
    await writeFile(path.join(userData, 'settings.json'), '[1]');

    await expect(loadSettings()).resolves.toEqual({});
  });

  test.each([null, 'text', [1]])('refuses to save %p', async (data) => {
    await expect(saveSettings(data)).rejects.toThrow('Settings must be an object.');
  });
});

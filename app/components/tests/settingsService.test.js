/** @jest-environment jsdom */
import { jest } from '@jest/globals';

const error = jest.fn();
jest.unstable_mockModule('../logService.js', () => ({ logger: { error } }));

const service = await import('../settingsService.js');

/** Stub window.api with saved settings. */
function stubApi(stored) {
  window.api = {
    invoke: jest.fn((channel) => Promise.resolve(channel === 'settings:load' ? stored : null)),
  };
  return window.api.invoke;
}

describe('settingsService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    stubApi({});
    await service.loadSettings();
  });

  afterEach(() => {
    delete window.api;
  });

  test('applies app defaults when nothing is saved', () => {
    expect(service.getAppSettings()).toEqual({ masterVolume: 1 });
  });

  test('returns saved app settings', async () => {
    stubApi({ app: { masterVolume: 0.25 } });
    await service.loadSettings();

    expect(service.getAppSettings()).toEqual({ masterVolume: 0.25 });
  });

  test('replaces a saved value of the wrong type with the default', async () => {
    stubApi({ app: { masterVolume: 'loud' }, games: { g: { on: 'yes' } } });
    await service.loadSettings();

    expect(service.getAppSettings()).toEqual({ masterVolume: 1 });
    expect(service.getGameSettings('g', { on: false })).toEqual({ on: false });
  });

  test('saves app settings', async () => {
    const invoke = stubApi({});
    await service.saveAppSettings({ masterVolume: 0.5 });

    expect(invoke).toHaveBeenCalledWith('settings:save', {
      app: { masterVolume: 0.5 },
      games: {},
    });
    expect(service.getAppSettings()).toEqual({ masterVolume: 0.5 });
  });

  test('a game context reads declared settings and saves changes', async () => {
    const invoke = stubApi({ games: { g: { sound: false, stale: 1 } } });
    await service.loadSettings();
    const context = service.createGameContext({ id: 'g', settings: { sound: true, hints: true } });

    expect(context.settings).toEqual({ sound: false, hints: true });
    await context.saveSettings({ hints: false });

    expect(invoke).toHaveBeenLastCalledWith('settings:save', {
      app: {},
      games: { g: { sound: false, stale: 1, hints: false } },
    });
    expect(service.getGameSettings('g', { hints: true })).toEqual({ hints: false });
  });

  test('a game without declared settings gets none', () => {
    expect(service.createGameContext({ id: 'g' }).settings).toEqual({});
  });

  test('writes saves one at a time, in order', async () => {
    const finish = [];
    window.api = { invoke: jest.fn(() => new Promise((resolve) => finish.push(resolve))) };

    service.saveAppSettings({ masterVolume: 0.1 });
    service.saveAppSettings({ masterVolume: 0.2 });
    await Promise.resolve();
    expect(window.api.invoke).toHaveBeenCalledTimes(1);

    finish[0]();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.api.invoke).toHaveBeenCalledTimes(2);
    finish[1]();
    await service.flushSettings();
  });

  test('logs a failed save and keeps saving', async () => {
    window.api.invoke = jest.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue();

    await service.saveAppSettings({ masterVolume: 0.1 });
    await service.saveAppSettings({ masterVolume: 0.2 });

    expect(error).toHaveBeenCalledTimes(1);
    expect(window.api.invoke).toHaveBeenCalledTimes(2);
  });

  test('uses defaults when loading fails', async () => {
    window.api.invoke = jest.fn().mockRejectedValue(new Error('ipc'));
    await service.loadSettings();

    expect(error).toHaveBeenCalled();
    expect(service.getAppSettings()).toEqual({ masterVolume: 1 });
  });

  test('works without window.api', async () => {
    delete window.api;

    await service.loadSettings();
    await service.saveAppSettings({ masterVolume: 0.3 });

    expect(service.getAppSettings()).toEqual({ masterVolume: 0.3 });
  });
});

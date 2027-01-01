/** @jest-environment node */
import { describe, expect, test } from '@jest/globals';
import { readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  RENAMED_GAMES,
  migrateProgress,
  migrateSettings,
} from './renamedGames.js';

const OLD_ID = 'orbit-sprite-memory';
const NEW_ID = 'hop-around-memory';

/** A record as the older version saved it. */
const OLD_RECORD = Object.freeze({
  highScore: 12,
  sessionsPlayed: 4,
  lastPlayed: '2026-10-02T10:00:00.000Z',
  dailyTime: { '2026-10-01': 1000, '2026-10-02': 2000 },
  highestLevel: 5,
  lowestDisplayTime: 650,
});

describe('RENAMED_GAMES', () => {
  test('maps IDs no game uses any more to games that exist', async () => {
    const gamesDir = path.dirname(fileURLToPath(import.meta.url));
    const folders = await readdir(gamesDir);

    RENAMED_GAMES.forEach((newId, oldId) => {
      expect(folders).toContain(newId);
      expect(folders).not.toContain(oldId);
    });
  });
});

describe('migrateProgress', () => {
  test('moves a renamed game\'s record and tutorial flag to the new ID', () => {
    const data = {
      playerId: 'default',
      lastUpdated: '2026-10-02T10:00:00.000Z',
      games: { [OLD_ID]: OLD_RECORD },
      tutorials: { [OLD_ID]: true, 'fast-piggie': true },
    };

    expect(migrateProgress(data)).toEqual({
      ...data,
      games: { [NEW_ID]: OLD_RECORD },
      tutorials: { [NEW_ID]: true, 'fast-piggie': true },
    });
  });

  test('keeps the order of the games, which sets their history chart colors', () => {
    const data = { games: { 'card-rat': {}, [OLD_ID]: {}, 'otter-stop': {} } };

    expect(Object.keys(migrateProgress(data).games)).toEqual(['card-rat', NEW_ID, 'otter-stop']);
  });

  test.each([
    ['old ID first', [OLD_ID, NEW_ID]],
    ['new ID first', [NEW_ID, OLD_ID]],
  ])('combines both records when a file holds both IDs (%s)', (_label, order) => {
    const records = {
      [OLD_ID]: OLD_RECORD,
      [NEW_ID]: {
        highScore: 9,
        sessionsPlayed: 2,
        lastPlayed: '2026-10-03T10:00:00.000Z',
        dailyTime: { '2026-10-02': 500, '2026-10-03': 700 },
        highestLevel: 7,
        lowestDisplayTime: 470,
      },
    };
    const games = Object.fromEntries(order.map((id) => [id, records[id]]));

    expect(migrateProgress({ games }).games).toEqual({
      [NEW_ID]: {
        highScore: 12,
        sessionsPlayed: 6,
        lastPlayed: '2026-10-03T10:00:00.000Z',
        dailyTime: { '2026-10-01': 1000, '2026-10-02': 2500, '2026-10-03': 700 },
        highestLevel: 7,
        lowestDisplayTime: 470,
      },
    });
  });

  test('combines records that are missing fields without adding any', () => {
    const games = { [OLD_ID]: { highScore: 3 }, [NEW_ID]: { lowestDisplayTime: 560 } };

    expect(migrateProgress({ games }).games).toEqual({
      [NEW_ID]: { highScore: 3, lowestDisplayTime: 560 },
    });
  });

  test('keeps the good record when the other one is damaged', () => {
    const games = { [OLD_ID]: OLD_RECORD, [NEW_ID]: null };

    expect(migrateProgress({ games }).games).toEqual({ [NEW_ID]: OLD_RECORD });
  });

  test('does not throw on a damaged field', () => {
    const games = { [OLD_ID]: OLD_RECORD, [NEW_ID]: { dailyTime: null } };

    expect(migrateProgress({ games }).games).toEqual({ [NEW_ID]: OLD_RECORD });
  });

  test('keeps the tutorial seen if either ID has seen it', () => {
    const tutorials = { [OLD_ID]: true, [NEW_ID]: false };

    expect(migrateProgress({ tutorials }).tutorials).toEqual({ [NEW_ID]: true });
  });

  test('gives the same result when it runs again', () => {
    const once = migrateProgress({ games: { [OLD_ID]: OLD_RECORD } });

    expect(migrateProgress(once)).toEqual(once);
  });

  test('does not change the object it is given', () => {
    const data = { games: { [OLD_ID]: OLD_RECORD } };
    migrateProgress(data);

    expect(data).toEqual({ games: { [OLD_ID]: OLD_RECORD } });
  });

  test.each([
    null,
    [1],
    'text',
    {},
    { games: null, tutorials: [] },
  ])('returns data with nothing to migrate unchanged: %j', (data) => {
    expect(migrateProgress(data)).toEqual(data);
  });
});

describe('migrateSettings', () => {
  test('moves a renamed game\'s settings and leaves the rest alone', () => {
    const data = {
      app: { masterVolume: 0.5 },
      games: { [OLD_ID]: { showTargetImage: false }, 'card-rat': { cardSound: true } },
    };

    expect(migrateSettings(data)).toEqual({
      app: { masterVolume: 0.5 },
      games: { [NEW_ID]: { showTargetImage: false }, 'card-rat': { cardSound: true } },
    });
  });

  test('uses the value saved under the new ID when a file holds both', () => {
    const games = {
      [NEW_ID]: { showTargetImage: true },
      [OLD_ID]: { showTargetImage: false, other: 1 },
    };

    expect(migrateSettings({ games }).games).toEqual({
      [NEW_ID]: { showTargetImage: true, other: 1 },
    });
  });
});

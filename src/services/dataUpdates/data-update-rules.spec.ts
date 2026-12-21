import {
  backedUpForUpdate,
  dataUpdateSignal,
  highestOrderPosition,
  keepsEarlierMigrationBackup,
  nextFailedDataUpdate,
  showsFailedDataUpdateHint,
} from './data-update-rules';

describe('Data update rules', () => {
  it('knows a backup before the updates only when one was written', () => {
    expect(backedUpForUpdate('done')).toBeTrue();
    expect(backedUpForUpdate('open:UPDATE_17')).toBeTrue();
    expect(backedUpForUpdate('backup_failed')).toBeFalse();
    // Nothing was open at the start, so nothing was backed up.
    expect(backedUpForUpdate(undefined)).toBeFalse();
  });

  it('keeps a backup of an earlier start when an update was done', () => {
    expect(
      keepsEarlierMigrationBackup('UPDATE_16', false, undefined),
    ).toBeTrue();
  });

  it('keeps a backup before the first update only when it stayed open at the last start', () => {
    expect(
      keepsEarlierMigrationBackup('UPDATE_1', true, undefined),
    ).toBeFalse();
    expect(keepsEarlierMigrationBackup('UPDATE_1', true, null)).toBeFalse();
    expect(keepsEarlierMigrationBackup('UPDATE_1', true, 'broken')).toBeFalse();
    expect(
      keepsEarlierMigrationBackup(
        'UPDATE_1',
        true,
        nextFailedDataUpdate(null, 'UPDATE_16'),
      ),
    ).toBeFalse();
    expect(
      keepsEarlierMigrationBackup(
        'UPDATE_1',
        true,
        nextFailedDataUpdate(null, 'UPDATE_1'),
      ),
    ).toBeTrue();
  });

  it('counts the starts in a row at which the same update stayed open', () => {
    const first = nextFailedDataUpdate(null, 'UPDATE_16');
    const second = nextFailedDataUpdate(first, 'UPDATE_16');
    const third = nextFailedDataUpdate(second, 'UPDATE_16');

    expect([first, second, third]).toEqual([
      { update: 'UPDATE_16', starts: 1 },
      { update: 'UPDATE_16', starts: 2 },
      { update: 'UPDATE_16', starts: 3 },
    ]);
    expect([first, second, third].map(showsFailedDataUpdateHint)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('starts counting again for another update and forgets once all finished', () => {
    expect(
      nextFailedDataUpdate({ update: 'UPDATE_16', starts: 2 }, 'UPDATE_17'),
    ).toEqual({ update: 'UPDATE_17', starts: 1 });
    expect(
      nextFailedDataUpdate({ update: 'UPDATE_16', starts: 2 }, undefined),
    ).toBeUndefined();
    expect(showsFailedDataUpdateHint(undefined)).toBeFalse();
  });

  it('starts counting again when what was stored has another shape', () => {
    for (const stored of [undefined, 'UPDATE_16', { update: 'UPDATE_16' }]) {
      expect(nextFailedDataUpdate(stored, 'UPDATE_16'))
        .withContext(JSON.stringify(stored))
        .toEqual({ update: 'UPDATE_16', starts: 1 });
    }
  });

  it('reports the outcome of a start with an update open on existing data', () => {
    expect(dataUpdateSignal(true, true, undefined)).toBe('done');
    expect(dataUpdateSignal(true, true, 'UPDATE_17')).toBe('open:UPDATE_17');
    expect(dataUpdateSignal(true, false, 'UPDATE_16')).toBe('backup_failed');
  });

  it('reports nothing for a start without an open update', () => {
    expect(dataUpdateSignal(false, true, undefined)).toBeUndefined();
    expect(dataUpdateSignal(false, true, 'UPDATE_18')).toBeUndefined();
  });

  describe('highest brew order position', () => {
    it('is the highest position', () => {
      expect(highestOrderPosition({ a: 3, b: 12, c: -1, d: 7 })).toBe(12);
    });

    it('skips positions that are null, undefined or NaN', () => {
      expect(
        highestOrderPosition({ a: null, b: 4, c: undefined, d: NaN, e: 2 }),
      ).toBe(4);
      expect(highestOrderPosition({ a: NaN, b: 1 })).toBe(1);
    });

    it('is undefined without a position', () => {
      expect(highestOrderPosition({})).toBeUndefined();
      expect(
        highestOrderPosition({ a: null, b: undefined, c: NaN }),
      ).toBeUndefined();
    });
  });
});

import {
  backupDate,
  databaseWay,
  lossRows,
  StartFile,
  startSteps,
  viewAfterImport,
} from '../start-data-rules';

const FILE: StartFile = {
  counts: { BEANS: 312, BREWS: 4210, PREPARATION: 6, MILL: 3 },
  newest: 1_000,
};

describe('start data rules', () => {
  describe('databaseWay', () => {
    for (const [answer, storageWorks, failedStarts, way] of [
      ['unreadable', true, 1, 'choose'],
      ['unreadable', false, 3, 'choose'],
      ['works', true, 1, 'restart'],
      ['works', true, 5, 'restart'],
      ['refused', true, 0, 'restart'],
      ['refused', true, 1, 'restart'],
      ['refused', false, 1, 'restart'],
      ['refused', true, 2, 'renew'],
      ['refused', false, 2, 'rescue'],
      ['silent', true, 1, 'restart'],
      ['silent', true, 2, 'rescue'],
    ] as const) {
      it(`says ${way} for a database that is ${answer}, the storage ${storageWorks ? 'works' : 'does not'}, after ${failedStarts} failed starts`, () => {
        expect(databaseWay({ answer, storageWorks, failedStarts })).toBe(way);
      });
    }
  });

  describe('lossRows', () => {
    it('lists beans, brews, preparations and grinders, bold where the backup holds more', () => {
      expect(
        lossRows(
          { BEANS: 12, BREWS: 40, PREPARATION: 6, MILL: 4 },
          { BEANS: 312, BREWS: 4210, PREPARATION: 6, MILL: 3 },
        ),
      ).toEqual([
        { labelKey: 'NAV_BEANS', device: 12, backup: 312, more: true },
        { labelKey: 'NAV_BREWS', device: 40, backup: 4210, more: true },
        { labelKey: 'NAV_PREPARATION', device: 6, backup: 6, more: false },
        { labelKey: 'NAV_MILL', device: 4, backup: 3, more: false },
      ]);
    });

    it('leaves the device unknown and every backup number bold when the device was not counted', () => {
      const rows = lossRows(undefined, { BEANS: 2, BREWS: 3 });
      expect(rows.map((row) => row.device)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
      expect(rows.map((row) => row.more)).toEqual([true, true, true, true]);
      // A collection the backup lacks holds none.
      expect(rows.map((row) => row.backup)).toEqual([2, 3, 0, 0]);
    });
  });

  describe('backupDate', () => {
    it('is the time of the file, older when its newest change is older than the device', () => {
      expect(backupDate(5_000, 100, 200)).toEqual({
        kind: 'known',
        time: 5_000,
        older: true,
      });
      expect(backupDate(5_000, 300, 200)).toEqual({
        kind: 'known',
        time: 5_000,
        older: false,
      });
    });

    it('does not call it older when either newest change is unknown', () => {
      expect(backupDate(5_000, undefined, 200)).toEqual(
        jasmine.objectContaining({ older: false }),
      );
      expect(backupDate(5_000, 100, undefined)).toEqual(
        jasmine.objectContaining({ older: false }),
      );
    });

    for (const time of [undefined, 0, -1, Number.NaN]) {
      it(`is unknown for the file time ${time}`, () => {
        expect(backupDate(time, 100, 200)).toEqual({ kind: 'unknown' });
      });
    }
  });

  describe('startSteps', () => {
    it('saves the current data first only when it is saved', () => {
      expect(startSteps(true)).toEqual(['backup', 'replace']);
      expect(startSteps(false)).toEqual(['replace']);
    });
  });

  describe('viewAfterImport', () => {
    it('shows what the device holds now, and the way back only after a backup', () => {
      for (const backupWritten of [true, false]) {
        expect(
          viewAfterImport(
            { kind: 'imported', backupWritten },
            FILE,
            'DATA_BACKUP.DONE_TITLE',
          ),
        ).toEqual({
          kind: 'done',
          titleKey: 'DATA_BACKUP.DONE_TITLE',
          asOf: 1_000,
          counts: FILE.counts,
          backedUp: backupWritten,
        });
      }
    });

    it('goes back to the page before when nothing changed', () => {
      expect(
        viewAfterImport(
          { kind: 'nothingChanged', messageKey: 'PRE_IMPORT_BACKUP_FAILED' },
          FILE,
          'DATA_BACKUP.DONE_TITLE',
        ),
      ).toBeUndefined();
    });

    it('offers the data from before only when a backup of it was written', () => {
      expect(
        viewAfterImport(
          { kind: 'notRolledBack', backupWritten: true },
          FILE,
          'DATA_BACKUP.DONE_TITLE',
        ),
      ).toEqual({
        kind: 'failed',
        messageKey: 'START_DATA.NOT_ROLLED_BACK',
        previous: true,
      });
      expect(
        viewAfterImport(
          { kind: 'notRolledBack', backupWritten: false },
          FILE,
          'DATA_BACKUP.DONE_TITLE',
        ),
      ).toEqual({
        kind: 'failed',
        messageKey: 'START_DATA.NOT_ROLLED_BACK_NO_BACKUP',
        previous: false,
      });
    });

    it('does not claim more than that the import failed for another error', () => {
      expect(
        viewAfterImport(
          { kind: 'failed', cause: new Error('x') },
          FILE,
          'DATA_BACKUP.DONE_TITLE',
        ),
      ).toEqual({
        kind: 'failed',
        messageKey: 'IMPORT_UNSUCCESSFULLY',
        previous: false,
      });
    });
  });
});

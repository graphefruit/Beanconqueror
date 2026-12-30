import {
  backupDay,
  backupHintKey,
  DataSummary,
  importSteps,
  importSummary,
  nothingChanged,
  olderFileWarning,
  stepOfPhase,
  stepStates,
  summarize,
} from '../import-sheet-rules';

function summary(
  brews: number,
  beans: number,
  newest: number | undefined,
): DataSummary {
  return {
    counts: { BREWS: brews, BEANS: beans, PREPARATION: 1, MILL: 1 },
    newest,
  };
}

describe('import sheet rules', () => {
  describe('backupHintKey', () => {
    it('names the folder of the backup when the device holds entries', () => {
      expect(backupHintKey(summary(0, 1, undefined), true)).toBe(
        'PRE_IMPORT_BACKUP_HINT',
      );
    });

    it('names only the settings when the device holds no entries', () => {
      const empty: DataSummary = {
        counts: { BREWS: 0, BEANS: 0, PREPARATION: 0, MILL: 0 },
        newest: undefined,
      };
      expect(backupHintKey(empty, true)).toBe(
        'DATA_BACKUP.SETTINGS_BACKED_UP_FIRST',
      );
    });

    it('says in the browser that no backup is written', () => {
      expect(backupHintKey(summary(5, 1, 1), false)).toBe(
        'PRE_IMPORT_BACKUP_HINT_BROWSER',
      );
    });
  });

  describe('importSummary', () => {
    it('counts the compared collections and finds the newest change, without changing the file', () => {
      const content = {
        SETTINGS: [{}],
        BREWS: [
          { config: { unix_timestamp: 100, updated_at: 500_000 } },
          { config: { unix_timestamp: 900 } },
        ],
        BEANS: [{ config: { unix_timestamp: 50, updated_at: 0 } }],
        PREPARATION: [{}],
        WATER: [{ config: { updated_at: 9_999_999 } }],
      };
      const copy = structuredClone(content);

      expect(importSummary(content)).toEqual({
        kind: 'summary',
        summary: {
          counts: { BREWS: 2, BEANS: 1, PREPARATION: 1, MILL: 0 },
          // The time in seconds of the second brew is the newest.
          newest: 900_000,
        },
      });
      expect(content).toEqual(copy);
    });

    it('knows no date of a file without times', () => {
      expect(importSummary({ BREWS: [{}, null] })).toEqual({
        kind: 'summary',
        summary: {
          counts: { BREWS: 2, BEANS: 0, PREPARATION: 0, MILL: 0 },
          newest: undefined,
        },
      });
    });

    for (const [name, content, problem] of [
      ['no object', null, 'The file holds no data'],
      ['text', 'Beanconqueror', 'The file holds no data'],
      ['brews that are no list', { BREWS: {} }, 'BREWS is no list'],
      ['grinders that are no list', { MILL: 3 }, 'MILL is no list'],
    ] as [string, unknown, string][]) {
      it(`reports a broken file with ${name}`, () => {
        expect(importSummary(content)).toEqual({ kind: 'broken', problem });
      });
    }
  });

  it('summarize counts the lists of the device', () => {
    expect(
      summarize({
        BREWS: [{ config: { updated_at: 7 } }],
        BEANS: [],
        PREPARATION: [],
        MILL: [],
      }),
    ).toEqual({
      counts: { BREWS: 1, BEANS: 0, PREPARATION: 0, MILL: 0 },
      newest: 7,
    });
  });

  describe('olderFileWarning', () => {
    it('names the brews and beans of the device the file lacks', () => {
      expect(olderFileWarning(summary(5, 1, 10), summary(8, 3, 5))).toEqual({
        key: 'DATA_BACKUP.FILE_LACKS',
        params: { brews: 3, beans: 2 },
      });
    });

    it('warns of an older file that lacks no entries', () => {
      expect(olderFileWarning(summary(8, 3, 5), summary(8, 3, 10))).toEqual({
        key: 'DATA_BACKUP.FILE_OLDER',
        params: { brews: 0, beans: 0 },
      });
    });

    it('does not warn of a newer or equal file, or when the times are not known', () => {
      expect(
        olderFileWarning(summary(9, 3, 10), summary(8, 3, 5)),
      ).toBeUndefined();
      expect(
        olderFileWarning(summary(8, 3, 5), summary(8, 3, 5)),
      ).toBeUndefined();
      expect(
        olderFileWarning(summary(8, 3, undefined), summary(8, 3, 5)),
      ).toBeUndefined();
    });
  });

  describe('the steps of an import', () => {
    it('saves the current data before it replaces anything', () => {
      expect(importSteps(false, true)).toEqual(['backup', 'replace', 'files']);
      expect(importSteps(true, true)).toEqual([
        'folder',
        'backup',
        'replace',
        'files',
      ]);
    });

    it('has no backup step where the app saves none, as in the browser', () => {
      expect(importSteps(false, false)).toEqual(['replace', 'files']);
    });

    it('maps each phase of the import onto its step', () => {
      expect(
        (['load', 'backup', 'save', 'apply'] as const).map(stepOfPhase),
      ).toEqual(['folder', 'backup', 'replace', 'files']);
    });

    it('shows the steps before as done and the later ones as waiting', () => {
      const steps = importSteps(true, true);
      expect(stepStates(steps, 'replace')).toEqual([
        'done',
        'done',
        'running',
        'waiting',
      ]);
      expect(stepStates(steps, undefined)).toEqual([
        'done',
        'done',
        'done',
        'done',
      ]);
    });

    it('runs no step after a failed backup, so nothing is replaced', () => {
      expect(stepStates(importSteps(false, true), 'backup', true)).toEqual([
        'failed',
        'notRun',
        'notRun',
      ]);
    });
  });

  it('knows the failures after which the data is as it was', () => {
    expect(nothingChanged('PRE_IMPORT_BACKUP_FAILED')).toBeTrue();
    expect(nothingChanged('IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED')).toBeTrue();
    expect(nothingChanged('FULL_IMPORT_FROM_DIRECTORY_NOT_READ')).toBeTrue();
    expect(nothingChanged('IMPORT_STORED_RELOAD_FAILED')).toBeFalse();
    expect(nothingChanged('IMPORT_NOT_ROLLED_BACK')).toBeFalse();
  });

  describe('backupDay', () => {
    const now = new Date(2026, 11, 3, 12, 0).getTime();

    it('tells today, yesterday or earlier in local days', () => {
      expect(backupDay(new Date(2026, 11, 3, 0, 1).getTime(), now)).toBe(
        'today',
      );
      expect(backupDay(new Date(2026, 11, 2, 23, 59).getTime(), now)).toBe(
        'yesterday',
      );
      expect(backupDay(new Date(2026, 11, 2, 0, 0).getTime(), now)).toBe(
        'yesterday',
      );
      expect(backupDay(new Date(2026, 11, 1, 23, 59).getTime(), now)).toBe(
        'earlier',
      );
    });

    it('tells when there is no backup', () => {
      expect(backupDay(undefined, now)).toBe('none');
    });

    it('takes a backup written after now (a clock set back) for today', () => {
      expect(backupDay(now + 86_400_000, now)).toBe('today');
    });
  });
});

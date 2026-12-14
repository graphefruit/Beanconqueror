import { DELETION_JOURNAL_STORAGE_KEY } from '../../classes/changeTracking/localStorageKeys';
import {
  backupCountsOf,
  backupFormatProblem,
  chunkFileName,
  countTrackedRecords,
  exportFiles,
  holdsDataToSave,
  holdsMoreThanDevice,
  holdsUnchangedImport,
  IncompleteExportError,
  NotABackupError,
  splitExportJoinProblem,
  splitExportPartProblem,
} from '../backup-format-rules';

describe('backupFormatProblem', () => {
  for (const [name, content] of [
    ['a full backup', { SETTINGS: [{}], BEANS: [{}], BREWS: [{}], MILL: [] }],
    ['an old, small backup', { SETTINGS: [{}], BEANS: [{ name: 'A' }] }],
    ['a backup of settings alone', { SETTINGS: [{}] }],
    ['beans without settings', { BEANS: [] }],
    ['brews without settings', { BREWS: [{}] }],
  ] as [string, unknown][]) {
    it(`takes ${name} as a backup`, () => {
      expect(backupFormatProblem(content)).toBeNull();
    });
  }

  for (const content of [null, undefined, 'text', 3, [], [{ SETTINGS: [] }]]) {
    it(`refuses ${JSON.stringify(content)} as no object`, () => {
      expect(backupFormatProblem(content)).toBe(
        'The file holds no JSON object',
      );
    });
  }

  for (const [name, content] of [
    ['an empty object', {}],
    ['the file of another app', { recipes: [{}], version: 2 }],
    ['lists under other names', { settings: [{}], beans: [] }],
    ['settings that are no list', { SETTINGS: { language: 'en' } }],
  ] as [string, unknown][]) {
    it(`refuses ${name}`, () => {
      expect(backupFormatProblem(content)).toBe(
        'The file holds no list SETTINGS, BEANS, BREWS',
      );
    });
  }
});

describe('splitExportPartProblem', () => {
  const list = (_count: number) => Array.from({ length: _count }, () => ({}));

  for (const [name, content] of [
    ['a small backup', { SETTINGS: [{}], BREWS: list(499), BEANS: list(3) }],
    ['a backup of one file with more brews', { BREWS: list(501) }],
    ['barista brews below one part', { BARISTAMODE_BREWS: list(249) }],
    ['lists that are no lists', { BREWS: { length: 500 } }],
    ['no object', null],
    ['a list', list(500)],
  ] as [string, unknown][]) {
    it(`finds nothing in ${name}`, () => {
      expect(splitExportPartProblem(content)).toBeNull();
    });
  }

  for (const [key, size] of [
    ['BREWS', 500],
    ['BEANS', 500],
    ['BARISTAMODE_BREWS', 250],
  ] as [string, number][]) {
    it(`takes ${size} ${key} for the first part of a split export`, () => {
      expect(
        splitExportPartProblem({ SETTINGS: [{}], [key]: list(size) }),
      ).toBe(
        `The list ${key} holds ${size} entries, the size of the first part of an export split into several files`,
      );
    });
  }
});

describe('splitExportJoinProblem', () => {
  const main = { SETTINGS: [{}], BREWS: [], BEANS: [], BARISTAMODE_BREWS: [] };

  for (const [name, content, files] of [
    ['a backup of one file', main, ['Beanconqueror.json']],
    [
      'all parts in order',
      main,
      ['Beanconqueror_Brews_2.json', 'Beanconqueror_Brews_1.json'],
    ],
    [
      'files that are no part',
      { SETTINGS: [{}] },
      ['Beanconqueror_Brews_0.json', 'Beanconqueror_Brews_x.json', 'photo.jpg'],
    ],
    ['no object', null, ['Beanconqueror.json']],
  ] as [string, unknown, string[]][]) {
    it(`finds nothing in ${name}`, () => {
      expect(splitExportJoinProblem(content, files)).toBeNull();
    });
  }

  it('finds the first missing part', () => {
    expect(
      splitExportJoinProblem(main, [
        'Beanconqueror_Brews_1.json',
        'Beanconqueror_Brews_4.json',
      ]),
    ).toBe('The part Beanconqueror_Brews_2.json of the export is missing');
  });

  it('finds a missing first part of any split list', () => {
    expect(
      splitExportJoinProblem(main, ['Beanconqueror_Baristamode_2.json']),
    ).toBe(
      'The part Beanconqueror_Baristamode_1.json of the export is missing',
    );
  });

  for (const [name, content] of [
    ['lacks', { SETTINGS: [{}] }],
    ['has no list for', { SETTINGS: [{}], BEANS: { length: 500 } }],
  ] as [string, unknown][]) {
    it(`finds a part whose main file ${name} its list`, () => {
      expect(
        splitExportJoinProblem(content, ['Beanconqueror_Beans_1.json']),
      ).toBe(
        'The main file holds no list BEANS, which further files of the export continue',
      );
    });
  }

  it('names the parts as the export writes them', () => {
    expect(chunkFileName('Brews', 3)).toBe('Beanconqueror_Brews_3.json');
  });
});

describe('IncompleteExportError', () => {
  it('carries the reason as its message', () => {
    const error = new IncompleteExportError('missing');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('IncompleteExportError');
    expect(error.message).toBe('missing');
  });
});

describe('NotABackupError', () => {
  it('carries the reason as its message', () => {
    const error = new NotABackupError('The zip file is empty');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('NotABackupError');
    expect(error.message).toBe('The zip file is empty');
  });
});

describe('the checks of the stored data before a backup or an import', () => {
  const device = { BEANS: 2, BREWS: 10, PREPARATION: 1, MILL: 1 };

  it('tells a backup with more of one counted collection than the device', () => {
    expect(holdsMoreThanDevice({ ...device, BREWS: 11 }, device)).toBeTrue();
    expect(holdsMoreThanDevice(device, device)).toBeFalse();
    expect(holdsMoreThanDevice({ BEANS: 1 }, device)).toBeFalse();
    expect(holdsMoreThanDevice({}, undefined)).toBeTrue();
  });

  it('counts the counted collections, none when one is no list', () => {
    expect(
      backupCountsOf({ BEANS: [{}, {}], BREWS: [{}], WATER: [{}] }),
    ).toEqual({ BEANS: 2, BREWS: 1, PREPARATION: 0, MILL: 0 });
    expect(backupCountsOf({ BEANS: 'damaged' })).toBeUndefined();
    expect(backupCountsOf(undefined)).toEqual({
      BEANS: 0,
      BREWS: 0,
      PREPARATION: 0,
      MILL: 0,
    });
  });

  it('has data to save with settings or an entry of a tracked collection', () => {
    expect(holdsDataToSave({ SETTINGS: [{}] })).toBeTrue();
    expect(holdsDataToSave({ VESSEL: [{}] })).toBeTrue();
    expect(holdsDataToSave({ SETTINGS: [], BEANS: [] })).toBeFalse();
    expect(holdsDataToSave({ DEVICE: [{}] })).toBeFalse();
    expect(holdsDataToSave(undefined)).toBeFalse();
  });

  it('counts the entries of the tracked collections only', () => {
    expect(
      countTrackedRecords({
        BEANS: [{}, {}],
        BREWS: [{}],
        SETTINGS: [{}],
        GRAPH: 'damaged',
      }),
    ).toBe(3);
    expect(countTrackedRecords(undefined)).toBe(0);
  });

  describe('holdsUnchangedImport', () => {
    const importedAt = Date.UTC(2026, 11, 1, 10);
    const now = importedAt + 60_000;
    const imported = (changes: Record<string, unknown> = {}) => ({
      LAST_RESTORE: {
        source: 'import',
        last_restore_at: importedAt,
        record_count: 2,
        file_name: 'my-export.zip',
      },
      BEANS: [{ config: { updated_at: importedAt - 5 } }],
      BREWS: [{ config: { updated_at: importedAt } }],
      SETTINGS: [{ changed: now }],
      ...changes,
    });

    it('holds an import nothing was changed in since', () => {
      expect(holdsUnchangedImport(imported(), now)).toBeTrue();
    });

    it('does not when an entry was added, changed or deleted since', () => {
      expect(
        holdsUnchangedImport(imported({ WATER: [{ config: {} }] }), now),
      ).toBeFalse();
      expect(
        holdsUnchangedImport(
          imported({ BREWS: [{ config: { updated_at: now } }] }),
          now,
        ),
      ).toBeFalse();
      expect(
        holdsUnchangedImport(
          imported({ DELETION_JOURNAL: [{ deleted_at: now }] }),
          now,
        ),
      ).toBeFalse();
    });

    it('does not for a restore, an import in the future or a file that cannot be imported again', () => {
      const note = imported().LAST_RESTORE;
      expect(
        holdsUnchangedImport(
          imported({ LAST_RESTORE: { ...note, source: 'internal' } }),
          now,
        ),
      ).toBeFalse();
      expect(holdsUnchangedImport(imported(), importedAt - 1)).toBeFalse();
      expect(
        holdsUnchangedImport(
          imported({ LAST_RESTORE: { ...note, file_name: undefined } }),
          now,
        ),
      ).toBeFalse();
      expect(holdsUnchangedImport(undefined, now)).toBeFalse();
    });
  });
});

describe('exportFiles', () => {
  const brews = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ index }));

  it('keeps a short list in the main file and writes no parts', () => {
    const data = { BREWS: brews(3), MILL: [{ name: 'Mill' }] };
    const { main, parts } = exportFiles(data);
    expect(main).toEqual(data);
    expect(parts).toEqual([]);
  });

  it('splits a long list into the main file and numbered parts', () => {
    const data = { BREWS: brews(1001), BEANS: [] as unknown[] };
    const { main, parts } = exportFiles(data);
    expect((main.BREWS as unknown[]).length).toBe(500);
    expect(main.BEANS).toEqual([]);
    expect(parts.map((part) => part.fileName)).toEqual([
      chunkFileName('Brews', 1),
      chunkFileName('Brews', 2),
    ]);
    expect(parts[0].content[0]).toEqual({ index: 500 });
    expect(parts[1].content).toEqual([{ index: 1000 }]);
    expect(data.BREWS.length).toBe(1001);
  });

  it('leaves out local values and credentials without changing the data', () => {
    const settings = { visualizer_password: 'secret', language: 'de' };
    const data = {
      SETTINGS: [settings],
      [DELETION_JOURNAL_STORAGE_KEY]: [{ deleted_at: 1 }],
    };
    const { main } = exportFiles(data);
    expect(DELETION_JOURNAL_STORAGE_KEY in main).toBeFalse();
    expect(
      (main.SETTINGS as { visualizer_password?: string }[])[0]
        .visualizer_password,
    ).not.toBe('secret');
    expect(settings.visualizer_password).toBe('secret');
    expect(DELETION_JOURNAL_STORAGE_KEY in data).toBeTrue();
  });
});

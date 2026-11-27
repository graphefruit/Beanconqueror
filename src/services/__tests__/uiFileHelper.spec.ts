import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular/standalone';

import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
// The plugin object is a proxy that cannot be spied on; the web
// implementation behind it can.
import { FilesystemWeb } from '@capacitor/filesystem/dist/esm/web';

import { createMockUILog } from '../../test-utils/mock-services';
import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';

const EXPORT_DIR = 'Download/Beanconqueror_export';
const backup = (day: string) => `Beanconqueror_automatic_export_${day}.zip`;
/** The backups of the days `first` to `last` of a month like 01_2020. */
const backupsOf = (month: string, first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, index) =>
    backup(`${String(first + index).padStart(2, '0')}_${month}`),
  );

async function clearFiles(): Promise<void> {
  await (Filesystem as unknown as FilesystemWeb).clear();
}

async function namesIn(path: string, directory: Directory): Promise<string[]> {
  const { files } = await Filesystem.readdir({ path, directory });
  return files.map((file) => file.name).sort();
}

async function write(
  path: string,
  directory: Directory,
  data = 'zip',
): Promise<void> {
  await Filesystem.writeFile({
    path,
    data,
    directory,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

describe('UIFileHelper', () => {
  let fileHelper: UIFileHelper;

  beforeEach(async () => {
    await clearFiles();
    const uiLog = Object.assign(createMockUILog(), {
      info: jasmine.createSpy('info'),
    });
    TestBed.configureTestingModule({
      providers: [
        UIFileHelper,
        {
          provide: Platform,
          useValue: {
            is: (_name: string) => ['capacitor', 'android'].includes(_name),
            platforms: () => ['capacitor', 'android'],
          },
        },
        { provide: UILog, useValue: uiLog },
      ],
    });
    fileHelper = TestBed.inject(UIFileHelper);
  });

  afterEach(async () => {
    jasmine.clock().uninstall();
    await clearFiles();
  });

  describe('deleteOldAutomaticBackups', () => {
    function today(year: number, month: number, day: number): void {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(year, month - 1, day, 12, 0, 0));
    }

    async function writeExported(...names: string[]): Promise<void> {
      for (const name of names) {
        await write(`${EXPORT_DIR}/${name}`, Directory.External);
      }
    }

    const exported = () => namesIn(EXPORT_DIR, Directory.External);

    it('keeps the eight newest backups, deletes the older ones', async () => {
      today(2026, 3, 20);
      await writeExported(...backupsOf('03_2026', 10, 20));

      await fileHelper.deleteOldAutomaticBackups();

      expect(await exported()).toEqual(backupsOf('03_2026', 13, 20));
    });

    // The last backups of 9.0 after a break, or after 9.0 failed for days.
    it('keeps the eight newest backups however old they are', async () => {
      today(2026, 3, 20);
      await writeExported(...backupsOf('01_2025', 1, 10));

      await fileHelper.deleteOldAutomaticBackups();

      expect(await exported()).toEqual(backupsOf('01_2025', 3, 10));
    });

    it('takes the newest by the day in the name, across months and years', async () => {
      today(2026, 12, 1);
      const kept = [
        backup('31_12_2025'),
        backup('01_01_2026'),
        backup('02_02_2026'),
        backup('03_03_2026'),
        backup('04_04_2026'),
        backup('05_05_2026'),
        backup('06_06_2026'),
        backup('07_07_2026'),
      ];
      await writeExported(backup('28_02_2025'), backup('30_11_2025'), ...kept);

      await fileHelper.deleteOldAutomaticBackups();

      expect(await exported()).toEqual([...kept].sort());
    });

    it('keeps a backup of a future day and other files, and does not count them', async () => {
      today(2026, 3, 20);
      const others = [
        backup('21_03_2026'),
        'Beanconqueror_automatic_export_01_01_2020.zip.part',
        'notes.txt',
      ];
      await writeExported(...others, ...backupsOf('03_2026', 4, 12));

      await fileHelper.deleteOldAutomaticBackups();

      expect(await exported()).toEqual(
        [...others, ...backupsOf('03_2026', 5, 12)].sort(),
      );
    });
  });

  describe('writeInternalFileComplete', () => {
    const PATH = 'pre-import/backup.zip';

    it('writes the file under its name and leaves no unfinished file', async () => {
      await fileHelper.writeInternalFileComplete(new Blob(['data']), PATH);

      expect(await namesIn('pre-import', Directory.Data)).toEqual([
        'backup.zip',
      ]);
      expect(atob(await fileHelper.readInternalFileAsBase64(PATH))).toBe(
        'data',
      );
    });

    it('never leaves a file under the name when renaming fails', async () => {
      spyOn(FilesystemWeb.prototype, 'rename').and.rejectWith(
        new Error('rename failed'),
      );

      await expectAsync(
        fileHelper.writeInternalFileComplete(new Blob(['data']), PATH),
      ).toBeRejectedWithError('rename failed');

      expect(await namesIn('pre-import', Directory.Data)).toEqual([]);
    });
  });

  describe('listPreImportBackupFiles', () => {
    it('lists only the backups before an import or the data update', async () => {
      const backups = [
        'Beanconqueror_pre_import_2026-11-27_09-05-01-042Z.zip',
        'Beanconqueror_pre_migration_2026-11-20_08-00-00-000Z.zip',
      ];
      for (const name of [
        ...backups,
        'Beanconqueror_pre_import_2026-11-27_09-05-01-042Z.zip.part',
        'other.zip',
      ]) {
        await write(`pre-import/${name}`, Directory.Data);
      }

      const files = await fileHelper.listPreImportBackupFiles();

      expect(files.map((file) => file.name).sort()).toEqual(backups);
    });

    it('is empty when the folder does not exist', async () => {
      expect(await fileHelper.listPreImportBackupFiles()).toEqual([]);
    });
  });
});

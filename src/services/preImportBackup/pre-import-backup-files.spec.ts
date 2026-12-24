import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Directory, Filesystem } from '@capacitor/filesystem';
// The plugin object is a proxy that cannot be spied on; the web
// implementation behind it can.
import { FilesystemWeb } from '@capacitor/filesystem/dist/esm/web';

import { failBlobReads } from '../../test-utils/fail-blob-reads';
import { createMockUILog } from '../../test-utils/mock-services';
import { UILog } from '../uiLog';
import {
  PRE_IMPORT_BACKUP_FILES,
  PreImportBackupFiles,
} from './pre-import-backup-files';

async function clearFiles(): Promise<void> {
  await (Filesystem as unknown as FilesystemWeb).clear();
}

async function textOf(path: string): Promise<string> {
  const { data } = await Filesystem.readFile({
    path,
    directory: Directory.Data,
  });
  return atob(data as string);
}

describe('PRE_IMPORT_BACKUP_FILES', () => {
  let files: PreImportBackupFiles;

  function setup(platforms: string[]): void {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Platform,
          useValue: { is: (_name: string) => platforms.includes(_name) },
        },
        { provide: UILog, useValue: createMockUILog() },
      ],
    });
    files = TestBed.inject(PRE_IMPORT_BACKUP_FILES);
  }

  beforeEach(clearFiles);
  afterEach(clearFiles);

  it('is not available in the browser', () => {
    setup(['desktop', 'mobileweb']);
    expect(files.isAvailable()).toBeFalse();
  });

  describe('on Android', () => {
    beforeEach(() => setup(['capacitor', 'android']));

    it('is available', () => {
      expect(files.isAvailable()).toBeTrue();
    });

    it('writes into a folder that does not exist yet', async () => {
      await files.write('pre-import/a.zip', new Blob(['backup']));

      expect(await textOf('pre-import/a.zip')).toBe('backup');
    });

    it('lists only the files directly in the folder', async () => {
      await files.write('pre-import/a.zip', new Blob(['a']));
      await files.write('pre-import/inner/b.zip', new Blob(['b']));

      const listed = await files.list('pre-import');

      expect(listed.map((file) => file.name)).toEqual(['a.zip']);
    });

    it('lists no files of a folder that does not exist', async () => {
      spyOn(FilesystemWeb.prototype, 'readdir').and.rejectWith(
        Object.assign(new Error('missing'), { code: 'OS-PLUG-FILE-0008' }),
      );

      expect(await files.list('pre-import')).toEqual([]);
    });

    it('rejects when the folder cannot be read for another reason', async () => {
      const error = Object.assign(new Error('denied'), {
        code: 'OS-PLUG-FILE-0003',
      });
      spyOn(FilesystemWeb.prototype, 'readdir').and.rejectWith(error);

      await expectAsync(files.list('pre-import')).toBeRejectedWith(error);
    });

    it('copies a file into a folder that does not exist yet', async () => {
      await files.write('inner/a.zip', new Blob(['a']));

      await files.copy('inner/a.zip', 'pre-import/b.zip');

      expect(await textOf('pre-import/b.zip')).toBe('a');
      expect(await textOf('inner/a.zip')).toBe('a');
    });

    it('renames and removes a file', async () => {
      await files.write('pre-import/a.zip.part', new Blob(['a']));

      await files.rename('pre-import/a.zip.part', 'pre-import/a.zip');
      expect((await files.list('pre-import')).map((file) => file.name)).toEqual(
        ['a.zip'],
      );

      await files.remove('pre-import/a.zip');
      expect(await files.list('pre-import')).toEqual([]);
    });

    it('rejects a write whose data cannot be read', async () => {
      failBlobReads();

      await expectAsync(
        files.write('pre-import/a.zip', new Blob(['backup'])),
      ).toBeRejected();
    });
  });
});

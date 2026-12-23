import { inject, Service } from '@angular/core';

import { Directory, Filesystem } from '@capacitor/filesystem';

import { UIFileHelper } from './uiFileHelper';

/** Where the Android web view keeps its databases, beside the files of the app. */
const FOLDER = 'app_webview/Default/IndexedDB';
const TEST_FILE = 'database-test.txt';
/** Large enough that a device without free storage cannot take it. */
const TEST_SIZE = 1_000_000;

/**
 * The databases of the app on Android. They share one folder, and when that
 * is damaged the web view opens none of them and deletes none either; only
 * without the folder it makes a new one.
 */
@Service()
export class DatabaseFolder {
  private readonly uiFileHelper = inject(UIFileHelper);

  /** Whether files can be written, so the storage of the device is not full. */
  public async isStorageFree(): Promise<boolean> {
    try {
      await this.uiFileHelper.replaceInternalFileFromText(
        'x'.repeat(TEST_SIZE),
        TEST_FILE,
      );
      await this.uiFileHelper.deleteInternalFile(TEST_FILE);
      return true;
    } catch {
      return false;
    }
  }

  /** Rejects when it cannot be deleted, also when it is not there. */
  public async delete(): Promise<void> {
    const { uri } = await Filesystem.getUri({
      directory: Directory.Data,
      path: '',
    });
    await Filesystem.rmdir({
      path: uri.replace(/files\/?$/, FOLDER),
      recursive: true,
    });
  }
}

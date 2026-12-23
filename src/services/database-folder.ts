import { inject, Service } from '@angular/core';

import { Directory, Filesystem } from '@capacitor/filesystem';

import { UIFileHelper } from './uiFileHelper';

/** The folder of the Android web view with its databases, and its name once set aside. */
const FOLDER = 'IndexedDB';
const SET_ASIDE = 'IndexedDB-old';
const TEST_FILE = 'database-test.txt';
/** Large enough that a device without free storage cannot take it. */
const TEST_SIZE = 1_000_000;

/**
 * The databases of the app on Android. They share one folder, and when that
 * is damaged the web view opens none of them and deletes none either; only
 * without the folder it makes a new one. The folder is set aside for that,
 * and can be put back.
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

  /** Renames the folder, so the web view makes a new one. */
  public async setAside(): Promise<void> {
    // An earlier one that could not be deleted keeps the name taken.
    await this.deleteSetAside().catch(() => undefined);
    await Filesystem.rename({
      from: await this.uri(FOLDER),
      to: await this.uri(SET_ASIDE),
    });
  }

  /** Gives the folder its name back, in place of the new one. */
  public async putBack(): Promise<void> {
    const setAside = await this.uri(SET_ASIDE);
    if (!(await this.uiFileHelper.fileExists({ path: setAside }))) {
      // Closed before it was set aside: the folder there is still the old one.
      return;
    }
    const folder = await this.uri(FOLDER);
    // There may be no new one; renaming fails when it could not be deleted.
    await this.delete(folder).catch(() => undefined);
    await Filesystem.rename({ from: setAside, to: folder });
  }

  /** Rejects when it cannot be deleted, also when it is not there. */
  public async deleteSetAside(): Promise<void> {
    await this.delete(await this.uri(SET_ASIDE));
  }

  private async delete(_uri: string): Promise<void> {
    await Filesystem.rmdir({ path: _uri, recursive: true });
  }

  /**
   * Written through the folder with the files of the app: the plugin takes a
   * path outside of it for one of the shared storage, and up to Android 12
   * asks the user for access to photos and files.
   */
  private async uri(_name: string): Promise<string> {
    const { uri } = await Filesystem.getUri({
      directory: Directory.Data,
      path: '',
    });
    return `${uri.replace(/\/$/, '')}/../app_webview/Default/${_name}`;
  }
}

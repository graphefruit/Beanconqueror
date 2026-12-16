import { registerPlugin } from '@capacitor/core';

import { CopyFolderFilesOptions, FolderFileResult } from './folder-import';

/** iOS only: the folder picker of the Files app gives up its access on return. */
export interface PickedFolderPlugin {
  /** Opens the folder of the bookmark, until stopAccess(). */
  startAccess(options: { bookmark: string }): Promise<{ path: string }>;
  /**
   * Copies the items out of the opened folder into the folder `to`: those
   * only on iCloud Drive are downloaded first, a photo the app has with the
   * same size is not downloaded at all.
   */
  copyFiles(
    options: CopyFolderFilesOptions,
  ): Promise<{ results: FolderFileResult[] }>;
  stopAccess(): Promise<void>;
}

export const PickedFolder = registerPlugin<PickedFolderPlugin>('PickedFolder');

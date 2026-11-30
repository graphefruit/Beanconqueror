import { registerPlugin } from '@capacitor/core';

/** iOS only: the folder picker of the Files app gives up its access on return. */
export interface PickedFolderPlugin {
  /** Opens the folder of the bookmark, until stopAccess(). */
  startAccess(options: { bookmark: string }): Promise<{ path: string }>;
  /**
   * Copies the opened folder into the folder of the file URI `to`, files on
   * iCloud Drive downloaded first; `found` is false, and nothing copied, when
   * it holds no file `required`. Rejects with the code FOLDER_NOT_READ when a
   * file cannot be read, as on iCloud Drive without a connection.
   */
  copyFolder(options: {
    to: string;
    required: string;
  }): Promise<{ found: boolean }>;
  stopAccess(): Promise<void>;
}

export const PickedFolder = registerPlugin<PickedFolderPlugin>('PickedFolder');

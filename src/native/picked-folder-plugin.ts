import { registerPlugin } from '@capacitor/core';

/** iOS only: the folder picker of the Files app gives up its access on return. */
export interface PickedFolderPlugin {
  /** Opens the folder of the bookmark for writing, until stopAccess(). */
  startAccess(options: { bookmark: string }): Promise<{ path: string }>;
  stopAccess(): Promise<void>;
}

export const PickedFolder = registerPlugin<PickedFolderPlugin>('PickedFolder');

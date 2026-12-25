import type { Provider } from '@angular/core';

import { PHOTO_REFERENCES } from '../../../../services/attachmentManifest/photo-references';
import { UIAlert } from '../../../../services/uiAlert';
import { UIFileHelper } from '../../../../services/uiFileHelper';

/** The files of the photos on the phone, as far as somebody deletes one. */
export class PhotoFiles {
  public readonly deleted: string[] = [];

  /** For the real UIImage; `stored` are the photos that a stored entry has. */
  public providers(stored: readonly string[] = []): Provider[] {
    return [
      { provide: UIAlert, useValue: {} },
      {
        provide: UIFileHelper,
        useValue: {
          deleteInternalFile: (path: string) => {
            this.deleted.push(path);
            return Promise.resolve();
          },
        },
      },
      {
        provide: PHOTO_REFERENCES,
        useValue: { isReferenced: (path: string) => stored.includes(path) },
      },
    ];
  }
}

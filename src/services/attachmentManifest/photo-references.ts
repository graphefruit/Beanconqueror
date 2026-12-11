import { InjectionToken } from '@angular/core';

/**
 * Whether a stored entry refers to a file, as AttachmentManifestService
 * knows it. A token, so that services that delete photos do not import all
 * storages.
 */
export const PHOTO_REFERENCES = new InjectionToken<{
  isReferenced(path: string): boolean;
}>('PHOTO_REFERENCES');

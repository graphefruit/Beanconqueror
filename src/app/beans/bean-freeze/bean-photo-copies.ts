import { inject, Service } from '@angular/core';

import { downscaleBase64Image } from '../../../services/aiBeanImport/image-rotation';
import { ThumbnailService } from '../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UILog } from '../../../services/uiLog';

/** Copied photos are at most this long on their longer edge … */
export const PHOTO_COPY_EDGE = 1600;
/** … and stored as JPEG of this quality. */
export const PHOTO_COPY_QUALITY = 0.8;

/**
 * Copies of the photos of a bean for its frozen portions: each portion gets
 * files of its own, so deleting one portion's photo leaves the others.
 */
@Service()
export class BeanPhotoCopies {
  private readonly files = inject(UIFileHelper);
  private readonly uiLog = inject(UILog);
  private readonly thumbnails = inject(ThumbnailService);

  /**
   * `count` copies of the photos at `paths`, one list per portion. A photo
   * that cannot be read is left out. Throws when a copy cannot be written;
   * the copies written up to then are deleted again.
   */
  public async copies(
    paths: readonly string[],
    count: number,
  ): Promise<string[][]> {
    const photos: string[] = [];
    for (const path of paths) {
      try {
        const base64 = await this.files.readInternalFileAsBase64(path);
        photos.push(
          await downscaleBase64Image(
            base64,
            PHOTO_COPY_EDGE,
            PHOTO_COPY_QUALITY,
          ),
        );
      } catch (error) {
        this.uiLog.error('Freeze bean - Photo not read', error);
      }
    }
    const written: string[] = [];
    try {
      const copies: string[][] = [];
      for (let portion = 0; portion < count; portion++) {
        const own: string[] = [];
        for (const photo of photos) {
          const path = await this.files.generateInternalPath('photo', '.jpg');
          await this.files.writeInternalFileFromBase64(photo, path);
          written.push(path);
          own.push(path);
        }
        copies.push(own);
      }
      return copies;
    } catch (error) {
      await this.remove(written);
      throw error;
    }
  }

  /** Deletes copies no stored bean refers to; a failure is only logged. */
  public async remove(paths: readonly string[]): Promise<void> {
    for (const path of paths) {
      try {
        await this.files.deleteInternalFile(path);
        void this.thumbnails.deleteThumbnail(path);
      } catch (error) {
        this.uiLog.error('Freeze bean - Copied photo not deleted', error);
      }
    }
  }
}

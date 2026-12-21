import {
  inject,
  InjectionToken,
  SecurityContext,
  Service,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';

import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

import { fitWithin, whiteCanvas } from '../../classes/canvasImage';
import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';
import {
  OriginalVersion,
  THUMBNAIL_JPEG_QUALITY,
  THUMBNAIL_MAX_EDGE_PX,
  thumbnailCachePath,
  thumbnailFolder,
} from './thumbnail-rules';

/** Low-level filesystem & image resizing hooks (replaceable in unit tests). */
export interface ThumbnailOps {
  existsInCache: (path: string) => Promise<boolean>;
  uriInCache: (path: string) => Promise<string>;
  deleteFolderFromCache: (path: string) => Promise<void>;
  convertFileSrc: (uri: string) => string;
  renderThumbnail: (sourceUrl: string) => Promise<Blob | undefined>;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', THUMBNAIL_JPEG_QUALITY),
  );
}

/**
 * Decodes straight to the thumbnail width, so a 48 MP photo is never held
 * in memory at full size. Engines without the resize options decode at
 * full size instead.
 */
async function decodeScaled(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, {
      resizeWidth: THUMBNAIL_MAX_EDGE_PX,
      resizeQuality: 'medium',
    });
  } catch {
    return createImageBitmap(blob);
  }
}

export async function renderThumbnail(
  sourceUrl: string,
): Promise<Blob | undefined> {
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    return undefined;
  }
  const bitmap = await decodeScaled(await response.blob());
  let canvas: HTMLCanvasElement;
  try {
    const { width, height } = fitWithin(
      bitmap.width,
      bitmap.height,
      THUMBNAIL_MAX_EDGE_PX,
    );
    const white = whiteCanvas(width, height);
    if (!white.ctx) {
      return undefined;
    }
    white.ctx.drawImage(bitmap, 0, 0, width, height);
    canvas = white.canvas;
  } finally {
    bitmap.close();
  }
  return (await canvasToJpegBlob(canvas)) ?? undefined;
}

const DEFAULT_OPS: ThumbnailOps = {
  existsInCache: async (path: string) => {
    try {
      await Filesystem.stat({ path, directory: Directory.Cache });
      return true;
    } catch {
      return false;
    }
  },
  uriInCache: async (path: string) => {
    const { uri } = await Filesystem.getUri({
      path,
      directory: Directory.Cache,
    });
    return uri;
  },
  deleteFolderFromCache: async (path: string) => {
    await Filesystem.rmdir({
      path,
      directory: Directory.Cache,
      recursive: true,
    });
  },
  convertFileSrc: (uri: string) => Capacitor.convertFileSrc(uri),
  renderThumbnail,
};

export const THUMBNAIL_OPS = new InjectionToken<ThumbnailOps>('THUMBNAIL_OPS', {
  providedIn: 'root',
  factory: () => DEFAULT_OPS,
});

const MAX_RESOLVED_CACHE = 1000;
// One at a time: each decode can briefly need a large part of the memory.
const MAX_CONCURRENT_GENERATIONS = 1;

/** One lookup or generation, shared by every tile showing the same photo. */
interface Job {
  promise: Promise<SafeResourceUrl | undefined>;
  waiters: number;
  controller: AbortController;
}

/**
 * Generates and caches 256 px JPEG thumbnails in `Directory.Cache` for list
 * tiles so scrolling never decodes 12 MP camera originals on the main thread.
 * Originals in `Directory.Data` are never modified; if thumbnailing fails,
 * callers transparently fall back to the original photo.
 */
@Service()
export class ThumbnailService {
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly platform = inject(Platform);
  private readonly domSanitizer = inject(DomSanitizer);
  private readonly uiLog = inject(UILog);
  private readonly ops = inject(THUMBNAIL_OPS);

  private readonly resolvedCache = new Map<string, SafeResourceUrl>();
  private readonly inFlight = new Map<string, Job>();
  private readonly deletions = new Map<string, number>();
  private activeGenerations = 0;
  // Taken from the end: the tiles the user just scrolled to come first.
  private readonly waiting: (() => void)[] = [];

  /**
   * Returns a URL to the cached thumbnail for `filePath`, generating it lazily
   * on first view if needed. Falls back to the original photo if thumbnailing
   * fails, or `undefined` if the original cannot be read. A generation still
   * waiting for its turn is dropped once every caller's `signal` aborted.
   * Never rejects.
   */
  public async getThumbnailSrc(
    filePath: string,
    signal?: AbortSignal,
  ): Promise<SafeResourceUrl | undefined> {
    if (filePath.startsWith('http')) {
      return filePath;
    }
    const folder = thumbnailFolder(filePath);
    if (!this.isCapacitor() || !folder) {
      return this.originalSrc(filePath);
    }
    const original = await this.originalVersion(filePath);
    const cachePath = original && thumbnailCachePath(filePath, original);
    if (!cachePath || signal?.aborted) {
      return undefined;
    }
    const cached = this.resolvedCache.get(cachePath);
    if (cached) {
      return cached;
    }
    let job = this.inFlight.get(cachePath);
    if (!job) {
      const controller = new AbortController();
      const started: Job = {
        controller,
        waiters: 0,
        promise: this.resolveOrGenerate(
          filePath,
          folder,
          cachePath,
          controller.signal,
        ).finally(() => {
          if (this.inFlight.get(cachePath) === started) {
            this.inFlight.delete(cachePath);
          }
        }),
      };
      job = started;
      this.inFlight.set(cachePath, job);
    }
    this.join(job, cachePath, signal);
    return job.promise;
  }

  /**
   * Best-effort removal of the cached thumbnails of a photo, when the
   * original is deleted or its thumbnail cannot be shown. A generation
   * running meanwhile leaves no file behind.
   */
  public async deleteThumbnail(filePath: string): Promise<void> {
    const folder = thumbnailFolder(filePath);
    if (!folder) {
      return;
    }
    this.deletions.set(folder, (this.deletions.get(folder) ?? 0) + 1);
    for (const key of [...this.resolvedCache.keys()]) {
      if (key.startsWith(`${folder}/`)) {
        this.resolvedCache.delete(key);
      }
    }
    if (!this.isCapacitor()) {
      return;
    }
    await this.deleteFolder(folder);
  }

  private join(job: Job, cachePath: string, signal?: AbortSignal): void {
    job.waiters++;
    signal?.addEventListener(
      'abort',
      () => {
        job.waiters--;
        if (job.waiters === 0) {
          job.controller.abort();
          // A later caller starts afresh instead of joining a dropped job.
          if (this.inFlight.get(cachePath) === job) {
            this.inFlight.delete(cachePath);
          }
        }
      },
      { once: true },
    );
  }

  private async resolveOrGenerate(
    filePath: string,
    folder: string,
    cachePath: string,
    signal: AbortSignal,
  ): Promise<SafeResourceUrl | undefined> {
    try {
      if (await this.ops.existsInCache(cachePath)) {
        return await this.cachedSrc(cachePath);
      }
    } catch {
      // Fall through to generation.
    }

    const original = await this.originalSrc(filePath);
    if (!original) {
      return undefined;
    }
    const rawOriginal = this.domSanitizer.sanitize(
      SecurityContext.RESOURCE_URL,
      original,
    );
    if (!rawOriginal) {
      return original;
    }

    const deletionsBefore = this.deletions.get(folder);
    try {
      const thumbnail = await this.runLimited(signal, () =>
        this.ops.renderThumbnail(rawOriginal),
      );
      if (!thumbnail) {
        return original;
      }
      // Thumbnails of older versions, as from before a backup import.
      await this.deleteFolder(folder);
      await this.uiFileHelper.replaceFileFromBlob(
        thumbnail,
        cachePath,
        `${cachePath}.part`,
        Directory.Cache,
      );
      if (this.deletions.get(folder) !== deletionsBefore) {
        await this.deleteFolder(folder);
        return original;
      }
      return await this.cachedSrc(cachePath);
    } catch (error) {
      this.uiLog.debug(
        'Thumbnail generation failed, falling back to original',
        filePath,
        error,
      );
      return original;
    }
  }

  private async cachedSrc(cachePath: string): Promise<SafeResourceUrl> {
    const uri = await this.ops.uriInCache(cachePath);
    const safe = this.domSanitizer.bypassSecurityTrustResourceUrl(
      this.ops.convertFileSrc(uri),
    );
    if (this.resolvedCache.size >= MAX_RESOLVED_CACHE) {
      this.resolvedCache.clear();
    }
    this.resolvedCache.set(cachePath, safe);
    return safe;
  }

  private async deleteFolder(folder: string): Promise<void> {
    try {
      await this.ops.deleteFolderFromCache(folder);
    } catch {
      // Nothing cached yet.
    }
  }

  private isCapacitor(): boolean {
    return (
      typeof this.platform?.is === 'function' && this.platform.is('capacitor')
    );
  }

  private async originalVersion(
    filePath: string,
  ): Promise<OriginalVersion | undefined> {
    return this.uiFileHelper.statInternalFile(
      await this.uiFileHelper.resolvePhotoPath(filePath),
    );
  }

  private async originalSrc(
    filePath: string,
  ): Promise<SafeResourceUrl | undefined> {
    try {
      return await this.uiFileHelper.getInternalFileSrc(filePath);
    } catch {
      return undefined;
    }
  }

  /** `undefined` without running `task` when `signal` aborts while it waits. */
  private async runLimited<T>(
    signal: AbortSignal,
    task: () => Promise<T>,
  ): Promise<T | undefined> {
    if (signal.aborted) {
      return undefined;
    }
    if (this.activeGenerations < MAX_CONCURRENT_GENERATIONS) {
      this.activeGenerations++;
    } else if (!(await this.turn(signal))) {
      return undefined;
    }
    try {
      return await task();
    } finally {
      // The slot passes on directly, so no new caller slips in between.
      const next = this.waiting.pop();
      if (next) {
        next();
      } else {
        this.activeGenerations--;
      }
    }
  }

  /** True once a slot is handed over, false when `signal` aborts first. */
  private turn(signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const start = () => {
        signal.removeEventListener('abort', drop);
        resolve(true);
      };
      const drop = () => {
        this.waiting.splice(this.waiting.indexOf(start), 1);
        resolve(false);
      };
      signal.addEventListener('abort', drop, { once: true });
      this.waiting.push(start);
    });
  }
}

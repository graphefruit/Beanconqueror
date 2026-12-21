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

import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';
import {
  THUMBNAIL_JPEG_QUALITY,
  THUMBNAIL_MAX_EDGE_PX,
  thumbnailCachePath,
  thumbnailDimensions,
} from './thumbnail-rules';

/** Low-level filesystem & image resizing hooks (replaceable in unit tests). */
export interface ThumbnailOps {
  existsInCache: (path: string) => Promise<boolean>;
  uriInCache: (path: string) => Promise<string>;
  writeCacheBase64: (path: string, base64: string) => Promise<void>;
  deleteFromCache: (path: string) => Promise<void>;
  convertFileSrc: (uri: string) => string;
  renderThumbnailBase64: (sourceUrl: string) => Promise<string | undefined>;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', THUMBNAIL_JPEG_QUALITY),
  );
}

function blobToBase64(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : undefined);
    };
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

export async function renderThumbnailBase64(
  sourceUrl: string,
): Promise<string | undefined> {
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    return undefined;
  }
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  try {
    const { width, height } = thumbnailDimensions(
      bitmap.width,
      bitmap.height,
      THUMBNAIL_MAX_EDGE_PX,
    );
    if (width <= 0 || height <= 0) {
      return undefined;
    }
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return undefined;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
  } finally {
    // Free the decoded full-resolution bitmap immediately instead of waiting for GC.
    bitmap.close();
  }
  const jpegBlob = await canvasToJpegBlob(canvas);
  return jpegBlob ? blobToBase64(jpegBlob) : undefined;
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
  writeCacheBase64: async (path: string, base64: string) => {
    await Filesystem.writeFile({
      path,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
  },
  deleteFromCache: async (path: string) => {
    await Filesystem.deleteFile({ path, directory: Directory.Cache });
  },
  convertFileSrc: (uri: string) => Capacitor.convertFileSrc(uri),
  renderThumbnailBase64,
};

export const THUMBNAIL_OPS = new InjectionToken<ThumbnailOps>('THUMBNAIL_OPS', {
  providedIn: 'root',
  factory: () => DEFAULT_OPS,
});

const MAX_RESOLVED_CACHE = 1000;
const MAX_CONCURRENT_GENERATIONS = 2;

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
  private readonly inFlight = new Map<
    string,
    Promise<SafeResourceUrl | undefined>
  >();
  private activeGenerations = 0;
  private readonly waitQueue: (() => void)[] = [];

  /**
   * Returns a URL to the cached thumbnail for `filePath`, generating it lazily
   * on first view if needed. Falls back to the original photo if thumbnailing
   * fails, or `undefined` if the original cannot be read.
   */
  public async getThumbnailSrc(
    filePath: string,
  ): Promise<SafeResourceUrl | undefined> {
    if (filePath.startsWith('http')) {
      return filePath;
    }
    if (!this.isCapacitor()) {
      return this.originalSrc(filePath);
    }
    const cachePath = thumbnailCachePath(filePath);
    if (!cachePath) {
      return this.originalSrc(filePath);
    }
    const cached = this.resolvedCache.get(cachePath);
    if (cached) {
      return cached;
    }
    let pending = this.inFlight.get(cachePath);
    if (pending === undefined) {
      pending = this.resolveOrGenerate(filePath, cachePath).finally(() =>
        this.inFlight.delete(cachePath),
      );
      this.inFlight.set(cachePath, pending);
    }
    return pending;
  }

  /**
   * Best-effort pre-generation right after saving a new base64 photo so the
   * thumbnail is already cached before the list displays it. Never throws.
   */
  public async pregenerateFromBase64(
    filePath: string,
    base64: string,
  ): Promise<void> {
    if (!this.isCapacitor() || !base64) {
      return;
    }
    const cachePath = thumbnailCachePath(filePath);
    if (!cachePath) {
      return;
    }
    const dataUrl = base64.startsWith('data:')
      ? base64
      : `data:image/jpeg;base64,${base64}`;
    try {
      const thumbBase64 = await this.runLimited(() =>
        this.ops.renderThumbnailBase64(dataUrl),
      );
      if (!thumbBase64) {
        return;
      }
      await this.ops.writeCacheBase64(cachePath, thumbBase64);
      const uri = await this.ops.uriInCache(cachePath);
      this.remember(
        cachePath,
        this.domSanitizer.bypassSecurityTrustResourceUrl(
          this.ops.convertFileSrc(uri),
        ),
      );
    } catch (error) {
      this.uiLog.debug('Thumbnail pre-generation skipped', filePath, error);
    }
  }

  /** Best-effort removal of a cached thumbnail when its original is deleted. */
  public async deleteThumbnail(filePath: string): Promise<void> {
    const cachePath = thumbnailCachePath(filePath);
    if (!cachePath) {
      return;
    }
    this.resolvedCache.delete(cachePath);
    if (!this.isCapacitor()) {
      return;
    }
    try {
      await this.ops.deleteFromCache(cachePath);
    } catch {
      // Cache file may not exist yet; ignore.
    }
  }

  private async resolveOrGenerate(
    filePath: string,
    cachePath: string,
  ): Promise<SafeResourceUrl | undefined> {
    try {
      if (await this.ops.existsInCache(cachePath)) {
        const uri = await this.ops.uriInCache(cachePath);
        const safe = this.domSanitizer.bypassSecurityTrustResourceUrl(
          this.ops.convertFileSrc(uri),
        );
        this.remember(cachePath, safe);
        return safe;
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

    try {
      const thumbBase64 = await this.runLimited(() =>
        this.ops.renderThumbnailBase64(rawOriginal),
      );
      if (!thumbBase64) {
        return original;
      }
      await this.ops.writeCacheBase64(cachePath, thumbBase64);
      const uri = await this.ops.uriInCache(cachePath);
      const safe = this.domSanitizer.bypassSecurityTrustResourceUrl(
        this.ops.convertFileSrc(uri),
      );
      this.remember(cachePath, safe);
      return safe;
    } catch (error) {
      this.uiLog.debug(
        'Thumbnail generation failed, falling back to original',
        filePath,
        error,
      );
      return original;
    }
  }

  private isCapacitor(): boolean {
    return (
      typeof this.platform?.is === 'function' && this.platform.is('capacitor')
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

  private remember(cachePath: string, url: SafeResourceUrl): void {
    if (this.resolvedCache.size >= MAX_RESOLVED_CACHE) {
      this.resolvedCache.clear();
    }
    this.resolvedCache.set(cachePath, url);
  }

  private async runLimited<T>(task: () => Promise<T>): Promise<T> {
    if (this.activeGenerations >= MAX_CONCURRENT_GENERATIONS) {
      await new Promise<void>((resolve) => this.waitQueue.push(resolve));
    }
    this.activeGenerations++;
    try {
      return await task();
    } finally {
      this.activeGenerations--;
      this.waitQueue.shift()?.();
    }
  }
}

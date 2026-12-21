import { SecurityContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';

import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';
import {
  renderThumbnailBase64,
  THUMBNAIL_OPS,
  ThumbnailOps,
  ThumbnailService,
} from './thumbnail.service';

describe('ThumbnailService', () => {
  let service: ThumbnailService;
  let sanitizer: DomSanitizer;
  let isCapacitor: boolean;
  let getInternalFileSrc: jasmine.Spy<
    (path: string) => Promise<SafeResourceUrl>
  >;
  let ops: jasmine.SpyObj<ThumbnailOps>;

  beforeEach(() => {
    isCapacitor = true;
    getInternalFileSrc = jasmine.createSpy('getInternalFileSrc');
    ops = jasmine.createSpyObj<ThumbnailOps>('ThumbnailOps', [
      'existsInCache',
      'uriInCache',
      'writeCacheBase64',
      'deleteFromCache',
      'convertFileSrc',
      'renderThumbnailBase64',
    ]);
    ops.convertFileSrc.and.callFake(
      (uri) => `https://app/_capacitor_file_${uri}`,
    );
    ops.uriInCache.and.callFake((path) => Promise.resolve(`/cache/${path}`));
    ops.writeCacheBase64.and.resolveTo();
    ops.deleteFromCache.and.resolveTo();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: Platform,
          useValue: {
            is: (name: string) => name === 'capacitor' && isCapacitor,
          },
        },
        { provide: UIFileHelper, useValue: { getInternalFileSrc } },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['debug', 'warn', 'error']),
        },
        { provide: THUMBNAIL_OPS, useValue: ops },
      ],
    });
    service = TestBed.inject(ThumbnailService);
    sanitizer = TestBed.inject(DomSanitizer);
  });

  const unwrap = (url: SafeResourceUrl | undefined) =>
    typeof url === 'string'
      ? url
      : sanitizer.sanitize(SecurityContext.RESOURCE_URL, url ?? null);

  it('returns cached thumbnail directly without touching the original', async () => {
    ops.existsInCache.and.resolveTo(true);

    const first = await service.getThumbnailSrc('bean_1.jpg');
    const second = await service.getThumbnailSrc('bean_1.jpg');

    expect(unwrap(first)).toBe(
      'https://app/_capacitor_file_/cache/thumbnails/bean_1.jpg',
    );
    expect(second).toBe(first);
    expect(ops.existsInCache).toHaveBeenCalledTimes(1);
    expect(getInternalFileSrc).not.toHaveBeenCalled();
  });

  it('generates and caches a thumbnail on first view when missing in cache', async () => {
    ops.existsInCache.and.resolveTo(false);
    getInternalFileSrc.and.callFake((p) =>
      Promise.resolve(
        sanitizer.bypassSecurityTrustResourceUrl(
          `https://app/_capacitor_file_/data/${p}`,
        ),
      ),
    );
    ops.renderThumbnailBase64.and.resolveTo('dGh1bWI=');

    const result = await service.getThumbnailSrc('bean_2.png');

    expect(ops.renderThumbnailBase64).toHaveBeenCalledOnceWith(
      'https://app/_capacitor_file_/data/bean_2.png',
    );
    expect(ops.writeCacheBase64).toHaveBeenCalledOnceWith(
      'thumbnails/bean_2.jpg',
      'dGh1bWI=',
    );
    expect(unwrap(result)).toBe(
      'https://app/_capacitor_file_/cache/thumbnails/bean_2.jpg',
    );
  });

  it('falls back to the original photo when thumbnail generation fails', async () => {
    ops.existsInCache.and.resolveTo(false);
    const original = sanitizer.bypassSecurityTrustResourceUrl(
      'https://app/_capacitor_file_/data/bean_3.jpg',
    );
    getInternalFileSrc.and.resolveTo(original);
    ops.renderThumbnailBase64.and.rejectWith(new Error('decode error'));

    const result = await service.getThumbnailSrc('bean_3.jpg');

    expect(result).toBe(original);
    expect(ops.writeCacheBase64).not.toHaveBeenCalled();
  });

  it('returns undefined when the original photo does not exist', async () => {
    ops.existsInCache.and.resolveTo(false);
    getInternalFileSrc.and.rejectWith(new Error('missing'));

    expect(await service.getThumbnailSrc('gone.jpg')).toBeUndefined();
    expect(ops.renderThumbnailBase64).not.toHaveBeenCalled();
  });

  it('returns external URLs directly and delegates on web', async () => {
    expect(await service.getThumbnailSrc('https://example.com/a.jpg')).toBe(
      'https://example.com/a.jpg',
    );
    isCapacitor = false;
    getInternalFileSrc.and.resolveTo('web-url');
    expect(await service.getThumbnailSrc('local.jpg')).toBe('web-url');
    expect(ops.existsInCache).not.toHaveBeenCalled();
  });

  it('pregenerates thumbnails from base64 and removes them on delete', async () => {
    ops.renderThumbnailBase64.and.resolveTo('cHJlZ2Vu');

    await service.pregenerateFromBase64('new_photo.jpg', 'b3JpZ2luYWw=');

    expect(ops.writeCacheBase64).toHaveBeenCalledOnceWith(
      'thumbnails/new_photo.jpg',
      'cHJlZ2Vu',
    );
    // Subsequent lookup hits in-memory cache without stat.
    const cached = await service.getThumbnailSrc('new_photo.jpg');
    expect(unwrap(cached)).toBe(
      'https://app/_capacitor_file_/cache/thumbnails/new_photo.jpg',
    );
    expect(ops.existsInCache).not.toHaveBeenCalled();

    await service.deleteThumbnail('new_photo.jpg');
    expect(ops.deleteFromCache).toHaveBeenCalledOnceWith(
      'thumbnails/new_photo.jpg',
    );
  });

  it('downscales a real image to <= 256 px JPEG via renderThumbnailBase64', async () => {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = 600;
    srcCanvas.height = 300;
    const ctx = srcCanvas.getContext('2d');
    expect(ctx).toBeTruthy();
    ctx.fillStyle = '#6f4e37';
    ctx.fillRect(0, 0, 600, 300);

    const base64 = await renderThumbnailBase64(
      srcCanvas.toDataURL('image/png'),
    );
    expect(base64).toBeDefined();
    expect(base64.length).toBeGreaterThan(0);

    const blob = await fetch(`data:image/jpeg;base64,${base64}`).then((r) =>
      r.blob(),
    );
    const decoded = await createImageBitmap(blob);
    try {
      expect(decoded.width).toBe(256);
      expect(decoded.height).toBe(128);
    } finally {
      decoded.close();
    }
  });
});

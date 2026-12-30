import { SecurityContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { Platform } from '@ionic/angular';

import { Directory, FileInfo } from '@capacitor/filesystem';

import { UIFileHelper } from '../uiFileHelper';
import { UILog } from '../uiLog';
import {
  renderThumbnail,
  THUMBNAIL_OPS,
  ThumbnailOps,
  ThumbnailService,
} from './thumbnail.service';

/** A promise to settle from the test. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('ThumbnailService', () => {
  let service: ThumbnailService;
  let sanitizer: DomSanitizer;
  let isCapacitor: boolean;
  let versions: Map<string, Partial<FileInfo>>;
  let fileHelper: {
    getInternalFileSrc: jasmine.Spy<(path: string) => Promise<SafeResourceUrl>>;
    resolvePhotoPath: jasmine.Spy<(path: string) => Promise<string>>;
    statInternalFile: jasmine.Spy<
      (path: string) => Promise<Partial<FileInfo> | undefined>
    >;
    replaceFileFromBlob: jasmine.Spy<
      (blob: Blob, path: string, part: string, dir: Directory) => Promise<void>
    >;
  };
  let ops: jasmine.SpyObj<ThumbnailOps>;
  const thumb = new Blob(['thumb'], { type: 'image/jpeg' });

  beforeEach(() => {
    isCapacitor = true;
    versions = new Map();
    fileHelper = {
      getInternalFileSrc: jasmine.createSpy('getInternalFileSrc'),
      resolvePhotoPath: jasmine
        .createSpy('resolvePhotoPath')
        .and.callFake((path: string) => Promise.resolve(path)),
      statInternalFile: jasmine
        .createSpy('statInternalFile')
        .and.callFake((path: string) =>
          Promise.resolve(versions.get(path) ?? { mtime: 5, size: 10 }),
        ),
      replaceFileFromBlob: jasmine
        .createSpy('replaceFileFromBlob')
        .and.resolveTo(),
    };
    fileHelper.getInternalFileSrc.and.callFake((p) =>
      Promise.resolve(
        sanitizer.bypassSecurityTrustResourceUrl(
          `https://app/_capacitor_file_/data/${p}`,
        ),
      ),
    );
    ops = jasmine.createSpyObj<ThumbnailOps>('ThumbnailOps', [
      'existsInCache',
      'uriInCache',
      'deleteFolderFromCache',
      'convertFileSrc',
      'renderThumbnail',
    ]);
    ops.convertFileSrc.and.callFake(
      (uri) => `https://app/_capacitor_file_${uri}`,
    );
    ops.uriInCache.and.callFake((path) => Promise.resolve(`/cache/${path}`));
    ops.deleteFolderFromCache.and.resolveTo();
    ops.existsInCache.and.resolveTo(false);
    ops.renderThumbnail.and.resolveTo(thumb);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: Platform,
          useValue: {
            is: (name: string) => name === 'capacitor' && isCapacitor,
          },
        },
        { provide: UIFileHelper, useValue: fileHelper },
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

  const cacheUrl = (path: string) =>
    `https://app/_capacitor_file_/cache/${path}`;
  const dataUrl = (path: string) => `https://app/_capacitor_file_/data/${path}`;

  it('returns a cached thumbnail directly without reading the original', async () => {
    ops.existsInCache.and.resolveTo(true);

    const first = await service.getThumbnailSrc('bean_1.jpg');
    const second = await service.getThumbnailSrc('bean_1.jpg');

    expect(unwrap(first)).toBe(cacheUrl('thumbnails/bean_1.jpg/0-5-10.jpg'));
    expect(second).toBe(first);
    expect(ops.existsInCache).toHaveBeenCalledTimes(1);
    expect(fileHelper.getInternalFileSrc).not.toHaveBeenCalled();
  });

  it('writes a new thumbnail through a separate unfinished file', async () => {
    const result = await service.getThumbnailSrc('bean_2.png');

    expect(ops.renderThumbnail).toHaveBeenCalledOnceWith(dataUrl('bean_2.png'));
    expect(fileHelper.replaceFileFromBlob).toHaveBeenCalledOnceWith(
      thumb,
      'thumbnails/bean_2.png/0-5-10.jpg',
      'thumbnails/bean_2.png/0-5-10.jpg.part',
      Directory.Cache,
    );
    // Thumbnails of earlier versions of the photo go first.
    expect(ops.deleteFolderFromCache).toHaveBeenCalledOnceWith(
      'thumbnails/bean_2.png',
    );
    expect(unwrap(result)).toBe(cacheUrl('thumbnails/bean_2.png/0-5-10.jpg'));
  });

  it('makes a new thumbnail once an import replaced the photo', async () => {
    ops.existsInCache.and.callFake((path) =>
      Promise.resolve(path === 'thumbnails/photo1.jpg/0-5-10.jpg'),
    );
    expect(unwrap(await service.getThumbnailSrc('photo1.jpg'))).toBe(
      cacheUrl('thumbnails/photo1.jpg/0-5-10.jpg'),
    );

    versions.set('photo1.jpg', { mtime: 9, size: 12 });
    const result = await service.getThumbnailSrc('photo1.jpg');

    expect(ops.renderThumbnail).toHaveBeenCalledOnceWith(dataUrl('photo1.jpg'));
    expect(unwrap(result)).toBe(cacheUrl('thumbnails/photo1.jpg/0-9-12.jpg'));
  });

  it('keeps photo.png and photo.jpg apart', async () => {
    await service.getThumbnailSrc('photo.png');
    await service.getThumbnailSrc('photo.jpg');

    expect(
      fileHelper.replaceFileFromBlob.calls.allArgs().map((args) => args[1]),
    ).toEqual([
      'thumbnails/photo.png/0-5-10.jpg',
      'thumbnails/photo.jpg/0-5-10.jpg',
    ]);
  });

  it('shows an absolute file URI as the original', async () => {
    const path = 'file:///var/mobile/photo.jpg';
    const result = await service.getThumbnailSrc(path);

    expect(unwrap(result)).toBe(dataUrl(path));
    expect(fileHelper.statInternalFile).not.toHaveBeenCalled();
    expect(ops.renderThumbnail).not.toHaveBeenCalled();
  });

  it('falls back to the original photo when thumbnail generation fails', async () => {
    ops.renderThumbnail.and.rejectWith(new Error('decode error'));

    const result = await service.getThumbnailSrc('bean_3.jpg');

    expect(unwrap(result)).toBe(dataUrl('bean_3.jpg'));
    expect(fileHelper.replaceFileFromBlob).not.toHaveBeenCalled();
  });

  it('falls back to the original when nothing could be encoded', async () => {
    ops.renderThumbnail.and.resolveTo(undefined);

    expect(unwrap(await service.getThumbnailSrc('bean_4.jpg'))).toBe(
      dataUrl('bean_4.jpg'),
    );
    expect(fileHelper.replaceFileFromBlob).not.toHaveBeenCalled();
  });

  it('falls back to the original when the thumbnail cannot be written', async () => {
    fileHelper.replaceFileFromBlob.and.rejectWith(new Error('disk full'));

    expect(unwrap(await service.getThumbnailSrc('bean_5.jpg'))).toBe(
      dataUrl('bean_5.jpg'),
    );
  });

  it('returns undefined when the original photo does not exist', async () => {
    fileHelper.statInternalFile.and.resolveTo(undefined);

    expect(await service.getThumbnailSrc('gone.jpg')).toBeUndefined();
    expect(ops.renderThumbnail).not.toHaveBeenCalled();
  });

  it('returns undefined when the original cannot be opened', async () => {
    fileHelper.getInternalFileSrc.and.rejectWith(new Error('missing'));

    expect(await service.getThumbnailSrc('gone.jpg')).toBeUndefined();
    expect(ops.renderThumbnail).not.toHaveBeenCalled();
  });

  it('returns external URLs directly and delegates on web', async () => {
    expect(await service.getThumbnailSrc('https://example.com/a.jpg')).toBe(
      'https://example.com/a.jpg',
    );
    isCapacitor = false;
    fileHelper.getInternalFileSrc.and.resolveTo('web-url');
    expect(await service.getThumbnailSrc('local.jpg')).toBe('web-url');
    expect(ops.existsInCache).not.toHaveBeenCalled();
  });

  it('generates a photo shown by several tiles at once only once', async () => {
    const rendered = deferred<Blob>();
    ops.renderThumbnail.and.returnValue(rendered.promise);

    const first = service.getThumbnailSrc('shared.jpg');
    const second = service.getThumbnailSrc('shared.jpg');
    await settle();
    rendered.resolve(thumb);

    expect(await first).toBe(await second);
    expect(ops.renderThumbnail).toHaveBeenCalledTimes(1);
  });

  it('generates one thumbnail at a time, the latest request first', async () => {
    const renders = new Map<string, ReturnType<typeof deferred<Blob>>>();
    ops.renderThumbnail.and.callFake((url) => {
      const render = deferred<Blob>();
      renders.set(url, render);
      return render.promise;
    });

    const a = service.getThumbnailSrc('a.jpg');
    await settle();
    const b = service.getThumbnailSrc('b.jpg');
    const c = service.getThumbnailSrc('c.jpg');
    await settle();
    expect([...renders.keys()]).toEqual([dataUrl('a.jpg')]);

    renders.get(dataUrl('a.jpg'))?.resolve(thumb);
    await a;
    await settle();
    expect([...renders.keys()]).toEqual([dataUrl('a.jpg'), dataUrl('c.jpg')]);

    renders.get(dataUrl('c.jpg'))?.resolve(thumb);
    await c;
    await settle();
    renders.get(dataUrl('b.jpg'))?.resolve(thumb);
    await b;
    expect(renders.size).toBe(3);
  });

  it('drops a waiting generation once its tile is gone', async () => {
    const first = deferred<Blob>();
    ops.renderThumbnail.and.returnValue(first.promise);
    const running = service.getThumbnailSrc('a.jpg');
    await settle();

    const tile = new AbortController();
    const dropped = service.getThumbnailSrc('b.jpg', tile.signal);
    await settle();
    tile.abort();
    first.resolve(thumb);
    await running;
    await dropped;
    await settle();

    expect(ops.renderThumbnail).toHaveBeenCalledOnceWith(dataUrl('a.jpg'));
    // A tile shown again later still gets its thumbnail.
    ops.renderThumbnail.and.resolveTo(thumb);
    expect(unwrap(await service.getThumbnailSrc('b.jpg'))).toBe(
      cacheUrl('thumbnails/b.jpg/0-5-10.jpg'),
    );
  });

  it('keeps a shared generation while another tile still waits for it', async () => {
    const first = deferred<Blob>();
    ops.renderThumbnail.and.returnValue(first.promise);
    const running = service.getThumbnailSrc('a.jpg');
    await settle();

    const gone = new AbortController();
    const kept = new AbortController();
    void service.getThumbnailSrc('b.jpg', gone.signal);
    const waiting = service.getThumbnailSrc('b.jpg', kept.signal);
    await settle();
    gone.abort();
    ops.renderThumbnail.and.resolveTo(thumb);
    first.resolve(thumb);
    await running;

    expect(unwrap(await waiting)).toBe(cacheUrl('thumbnails/b.jpg/0-5-10.jpg'));
  });

  it('does nothing for a tile already gone', async () => {
    const tile = new AbortController();
    tile.abort();

    expect(await service.getThumbnailSrc('a.jpg', tile.signal)).toBeUndefined();
    expect(ops.existsInCache).not.toHaveBeenCalled();
  });

  it('leaves no thumbnail of a photo deleted while it was made', async () => {
    const rendered = deferred<Blob>();
    ops.renderThumbnail.and.returnValue(rendered.promise);
    const pending = service.getThumbnailSrc('gone.jpg');
    await settle();

    await service.deleteThumbnail('gone.jpg');
    ops.deleteFolderFromCache.calls.reset();
    rendered.resolve(thumb);
    const result = await pending;

    expect(fileHelper.replaceFileFromBlob).toHaveBeenCalled();
    // Once for older versions before writing, once for the written one.
    expect(ops.deleteFolderFromCache.calls.allArgs()).toEqual([
      ['thumbnails/gone.jpg'],
      ['thumbnails/gone.jpg'],
    ]);
    expect(unwrap(result)).toBe(dataUrl('gone.jpg'));
  });

  it('forgets a deleted thumbnail and removes its folder', async () => {
    await service.getThumbnailSrc('new_photo.jpg');
    ops.existsInCache.and.resolveTo(true);

    await service.deleteThumbnail('new_photo.jpg');
    await service.getThumbnailSrc('new_photo.jpg');

    expect(ops.deleteFolderFromCache.calls.mostRecent().args).toEqual([
      'thumbnails/new_photo.jpg',
    ]);
    expect(ops.existsInCache).toHaveBeenCalledTimes(2);
  });

  it('ignores a delete without a cache folder', async () => {
    ops.deleteFolderFromCache.and.rejectWith(new Error('no folder'));
    await expectAsync(service.deleteThumbnail('none.jpg')).toBeResolved();
    await expectAsync(
      service.deleteThumbnail('https://x/a.jpg'),
    ).toBeResolved();
    isCapacitor = false;
    await service.deleteThumbnail('web.jpg');
    expect(ops.deleteFolderFromCache).toHaveBeenCalledTimes(1);
  });
});

describe('renderThumbnail', () => {
  function pngUrl(
    width: number,
    height: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): string {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      paint(ctx);
    }
    return canvas.toDataURL('image/png');
  }

  const brown = (width: number, height: number) =>
    pngUrl(width, height, (ctx) => {
      ctx.fillStyle = '#6f4e37';
      ctx.fillRect(0, 0, width, height);
    });

  async function decoded(blob: Blob | undefined) {
    expect(blob).toBeDefined();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return {
      width: canvas.width,
      height: canvas.height,
      pixel: [...ctx.getImageData(1, 1, 1, 1).data.slice(0, 3)],
    };
  }

  it('downscales landscape and portrait images to <= 256 px JPEG', async () => {
    const landscape = await decoded(await renderThumbnail(brown(600, 300)));
    expect([landscape.width, landscape.height]).toEqual([256, 128]);

    const portrait = await decoded(await renderThumbnail(brown(300, 600)));
    expect([portrait.width, portrait.height]).toEqual([128, 256]);
  });

  it('turns transparent areas white, not black', async () => {
    const result = await decoded(
      await renderThumbnail(pngUrl(40, 40, () => undefined)),
    );
    for (const channel of result.pixel) {
      expect(channel).toBeGreaterThan(240);
    }
  });

  it('decodes straight to the thumbnail width', async () => {
    const decode = spyOn(window, 'createImageBitmap').and.callThrough();

    await renderThumbnail(brown(600, 300));

    expect(decode.calls.first().args[1] as unknown).toEqual({
      resizeWidth: 256,
      resizeQuality: 'medium',
    });
  });

  it('decodes at full size where the resize options are not supported', async () => {
    const original = window.createImageBitmap.bind(window);
    const decode = spyOn(window, 'createImageBitmap').and.callFake(
      (source: ImageBitmapSource, options?: ImageBitmapOptions) =>
        options
          ? Promise.reject(new TypeError('unsupported'))
          : original(source),
    );

    const blob = await renderThumbnail(brown(600, 300));

    expect(decode).toHaveBeenCalledTimes(2);
    const result = await decoded(blob);
    expect([result.width, result.height]).toEqual([256, 128]);
  });

  it('has no thumbnail when the original cannot be fetched', async () => {
    spyOn(window, 'fetch').and.resolveTo(new Response(null, { status: 404 }));

    expect(await renderThumbnail('https://app/missing.jpg')).toBeUndefined();
  });

  it('has no thumbnail when the canvas cannot encode', async () => {
    spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake(
      (callback: BlobCallback) => callback(null),
    );

    expect(await renderThumbnail(brown(10, 10))).toBeUndefined();
  });
});

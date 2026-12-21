import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ThumbnailService } from '../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { AsyncImageComponent } from '../async-image.component';

describe('AsyncImageComponent', () => {
  let fixture: ComponentFixture<AsyncImageComponent>;
  let getInternalFileSrc: jasmine.Spy<(path: string) => Promise<string>>;

  beforeEach(() => {
    getInternalFileSrc = jasmine.createSpy('getInternalFileSrc');
    TestBed.configureTestingModule({
      providers: [{ provide: UIFileHelper, useValue: { getInternalFileSrc } }],
    });
    fixture = TestBed.createComponent(AsyncImageComponent);
  });

  async function show(filePath: string | undefined): Promise<void> {
    fixture.componentRef.setInput('filePath', filePath);
    await fixture.whenStable();
  }

  const image = (): HTMLImageElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector('img');

  it('shows nothing without a path', async () => {
    await show(undefined);
    expect(image()).toBeNull();
    await show('');
    expect(image()).toBeNull();
    expect(getInternalFileSrc).not.toHaveBeenCalled();
  });

  it('shows a photo from the web at its address', async () => {
    await show('https://example.com/bean.png');
    expect(image()?.getAttribute('src')).toBe('https://example.com/bean.png');
    expect(getInternalFileSrc).not.toHaveBeenCalled();
  });

  it('shows a stored photo at the address the file helper gives', async () => {
    getInternalFileSrc.and.resolveTo('http://localhost/_capacitor_file_/a.jpg');
    await show('beans/a.jpg');
    expect(getInternalFileSrc).toHaveBeenCalledOnceWith('beans/a.jpg');
    expect(image()?.getAttribute('src')).toBe(
      'http://localhost/_capacitor_file_/a.jpg',
    );
  });

  it('leaves out a photo that cannot be read', async () => {
    getInternalFileSrc.and.rejectWith(new Error('File does not exist'));
    await show('beans/gone.jpg');
    expect(image()).toBeNull();
  });

  it('shows the new photo when the path changes', async () => {
    getInternalFileSrc.and.callFake((path) =>
      Promise.resolve(`http://localhost/${path}`),
    );
    await show('a.jpg');
    await show('b.jpg');
    expect(image()?.getAttribute('src')).toBe('http://localhost/b.jpg');
  });

  it('decodes asynchronously and loads only list thumbnails lazily', async () => {
    await show('https://example.com/bean.png');
    expect(image()?.getAttribute('loading')).toBeNull();
    expect(image()?.getAttribute('decoding')).toBe('async');

    fixture.componentRef.setInput('thumbnail', true);
    await fixture.whenStable();
    expect(image()?.getAttribute('loading')).toBe('lazy');
  });

  it('uses ThumbnailService when thumbnail mode is enabled', async () => {
    const thumbService = TestBed.inject(ThumbnailService);
    const spy = spyOn(thumbService, 'getThumbnailSrc').and.resolveTo(
      'http://localhost/_capacitor_file_/cache/thumbnails/a.jpg',
    );
    fixture.componentRef.setInput('thumbnail', true);
    await show('a.jpg');
    expect(spy).toHaveBeenCalledOnceWith('a.jpg', jasmine.any(AbortSignal));
    expect(getInternalFileSrc).not.toHaveBeenCalled();
    expect(image()?.getAttribute('src')).toBe(
      'http://localhost/_capacitor_file_/cache/thumbnails/a.jpg',
    );
  });

  it('shows the original and drops a thumbnail that cannot be shown', async () => {
    const thumbService = TestBed.inject(ThumbnailService);
    spyOn(thumbService, 'getThumbnailSrc').and.resolveTo(
      'http://localhost/broken-thumb.jpg',
    );
    const drop = spyOn(thumbService, 'deleteThumbnail').and.resolveTo();
    getInternalFileSrc.and.resolveTo('http://localhost/original.jpg');
    fixture.componentRef.setInput('thumbnail', true);
    await show('a.jpg');

    image()?.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    expect(drop).toHaveBeenCalledOnceWith('a.jpg');
    expect(image()?.getAttribute('src')).toBe('http://localhost/original.jpg');

    // The original failing as well is left at that.
    image()?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(drop).toHaveBeenCalledTimes(1);
    expect(getInternalFileSrc).toHaveBeenCalledTimes(1);
  });

  it('cancels the thumbnail of a tile that is removed', async () => {
    const thumbService = TestBed.inject(ThumbnailService);
    let signal: AbortSignal | undefined;
    spyOn(thumbService, 'getThumbnailSrc').and.callFake((_path, s) => {
      signal = s;
      return new Promise(() => undefined);
    });
    fixture.componentRef.setInput('thumbnail', true);
    fixture.componentRef.setInput('filePath', 'a.jpg');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));

    fixture.destroy();

    expect(signal?.aborted).toBeTrue();
  });
});

import { ChangeDetectorRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { createMockUILog } from '../../../test-utils';
import { PhotoViewComponent } from '../photo-view.component';

/** The bean details bind the photos as they do. */
@Component({
  imports: [PhotoViewComponent],
  template: `<photo-view [(data)]="bean" />`,
})
class DetailsComponent {
  public bean = new Bean();
}

describe('PhotoViewComponent', () => {
  let fixture: ComponentFixture<DetailsComponent>;
  let viewPhotos: jasmine.Spy;
  let uiLog: ReturnType<typeof createMockUILog>;

  beforeEach(() => {
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    uiLog = createMockUILog();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UILog, useValue: uiLog },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve('') },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  const thumbs = (): HTMLButtonElement[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button.thumb'),
    );

  function start(attachments: string[]): void {
    fixture = TestBed.createComponent(DetailsComponent);
    fixture.componentInstance.bean.attachments = attachments;
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
  }

  it('shows nothing without photos', () => {
    start([]);
    expect(thumbs().length).toBe(0);
  });

  it('shows a small picture per photo, named by its place', () => {
    start(['https://example.com/a.png', 'https://example.com/b.png']);
    expect(thumbs().map((thumb) => thumb.getAttribute('aria-label'))).toEqual([
      'Photo 1 of 2, open',
      'Photo 2 of 2, open',
    ]);
  });

  it('opens the gallery at the photo tapped and gives the focus back to it', async () => {
    start(['https://example.com/a.png', 'https://example.com/b.png']);

    thumbs()[1].click();
    await fixture.whenStable();

    expect(viewPhotos).toHaveBeenCalledOnceWith(
      fixture.componentInstance.bean,
      1,
    );
    expect(document.activeElement).toBe(thumbs()[1]);
  });

  it('logs a gallery that could not be shown', async () => {
    const cause = new Error('no modal');
    viewPhotos.and.rejectWith(cause);
    start(['https://example.com/a.png']);

    thumbs()[0].click();
    await fixture.whenStable();

    expect(uiLog.warn).toHaveBeenCalledWith('Photos could not be shown', cause);
  });

  it('follows the photos when the details refill the same bean', () => {
    start(['https://example.com/a.png']);
    const bean = fixture.componentInstance.bean;
    bean.initializeByObject({
      ...bean,
      attachments: ['https://example.com/a.png', 'https://example.com/b.png'],
    });
    // The details are checked again, as zone.js does after the edit.
    fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    expect(thumbs().length).toBe(2);
  });
});

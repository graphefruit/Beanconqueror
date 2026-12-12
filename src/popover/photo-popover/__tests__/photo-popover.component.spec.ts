import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { register, type SwiperContainer } from 'swiper/element/bundle';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { PhotoPopoverComponent } from '../photo-popover.component';

// The app registers Swiper's elements once at its start (AppComponent).
register();

describe('PhotoPopoverComponent', () => {
  let fixture: ComponentFixture<PhotoPopoverComponent>;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve('') },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(PhotoPopoverComponent);
  });

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const buttonNamed = (name: string): HTMLElement | undefined =>
    Array.from(page().querySelectorAll<HTMLElement>('ion-button')).find(
      (button) => button.textContent.trim() === name,
    );

  const slides = (): number =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('swiper-slide')
      .length;

  it('shows one slide per photo of the entry', async () => {
    const bean = new Bean();
    bean.attachments = [
      'https://example.com/a.png',
      'https://example.com/b.png',
    ];
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();
    expect(slides()).toBe(2);
  });

  it('names the view and its dots after the photos, not "Back" and "Go to slide"', async () => {
    const bean = new Bean();
    bean.attachments = ['a.png', 'b.png'];
    fixture.componentRef.setInput('data', bean);
    document.body.append(page());
    await fixture.whenStable();
    const swiper = page().querySelector<SwiperContainer>('swiper-container');

    expect(page().querySelector('ion-header')?.textContent).toContain('Photos');
    expect(
      swiper?.swiper?.pagination.bullets[1]?.getAttribute('aria-label'),
    ).toBe('Show photo 2');
    page().remove();
  });

  it('shows no slider without photos', async () => {
    fixture.componentRef.setInput('data', new Bean());
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('swiper-container'),
    ).toBeNull();
  });

  it('closes itself with Back', async () => {
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-header-dismiss-button ion-button')
      .click();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PhotoPopoverComponent.COMPONENT_ID,
    );
  });

  describe('a photo of a form', () => {
    async function openPhoto(index: number): Promise<void> {
      fixture.componentRef.setInput('photos', ['a.jpg', 'b.jpg', 'c.jpg']);
      fixture.componentRef.setInput('index', index);
      await fixture.whenStable();
    }

    it('shows only that photo and says which one it is', async () => {
      await openPhoto(1);

      expect(slides()).toBe(0);
      expect(page().querySelector('swiper-container')).toBeNull();
      expect(page().querySelectorAll('async-image').length).toBe(1);
      expect(page().querySelector('app-header').textContent).toContain(
        'Photo 2 of 3',
      );
    });

    it('offers to make it the cover photo and closes with that choice', async () => {
      await openPhoto(2);

      buttonNamed('Make cover photo').click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, action: 'cover' },
        undefined,
        PhotoPopoverComponent.COMPONENT_ID,
      );
    });

    it('says that the first photo is the cover photo instead of offering it', async () => {
      await openPhoto(0);

      expect(buttonNamed('Make cover photo')).toBeUndefined();
      expect(page().querySelector('ion-footer').textContent).toContain(
        'Cover photo',
      );
    });

    it('offers to delete it and closes with that choice', async () => {
      await openPhoto(0);

      buttonNamed('Delete photo').click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, action: 'delete' },
        undefined,
        PhotoPopoverComponent.COMPONENT_ID,
      );
    });

    it('shows an image symbol behind a photo whose file cannot be read', async () => {
      await openPhoto(0);

      const symbol = page().querySelector('ion-content ion-icon.placeholder');
      expect(symbol?.getAttribute('aria-hidden')).toBe('true');
    });

    // The heading names the photo; an image without a name would be read
    // as its file address.
    it('hides the photo itself from screen readers', async () => {
      await openPhoto(1);

      expect(
        page()
          .querySelector('ion-content async-image')
          ?.closest('[aria-hidden="true"]'),
      ).not.toBeNull();
    });
  });

  it('offers nothing to change when it shows the photos of an entry', async () => {
    const bean = new Bean();
    bean.attachments = ['https://example.com/a.png'];
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();

    expect(page().querySelectorAll('ion-footer ion-button').length).toBe(0);
  });
});

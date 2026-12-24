import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { register, type SwiperContainer } from 'swiper/element/bundle';

import en from '../../../assets/i18n/en.json';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { PhotoPopoverComponent } from '../photo-popover.component';

// The app registers Swiper's elements once at its start (AppComponent).
register();

/** The files of these photos are there; any other path stands for a missing one. */
const THERE = 'photo_';
/** What they show. An address of the web would fail once its answer comes. */
const PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe('PhotoPopoverComponent', () => {
  let fixture: ComponentFixture<PhotoPopoverComponent>;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: Announcer, useValue: { announce } },
        {
          provide: UIFileHelper,
          useValue: {
            getInternalFileSrc: (path: string) =>
              Promise.resolve(path.startsWith(THERE) ? PIXEL : ''),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(PhotoPopoverComponent);
  });

  afterEach(() => page().remove());

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (selector: string): string =>
    (page().querySelector(selector)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const buttonNamed = (name: string): HTMLElement | undefined =>
    Array.from(page().querySelectorAll<HTMLElement>('ion-button, button')).find(
      (button) =>
        (button.getAttribute('aria-label') ?? button.textContent.trim()) ===
        name,
    );
  const swiper = (): SwiperContainer | null =>
    page().querySelector<SwiperContainer>('swiper-container');
  const loaded = (): (string | undefined)[] =>
    Array.from(page().querySelectorAll('swiper-slide')).map(
      (slide) =>
        slide.querySelector('.frame[role="img"]')?.getAttribute('aria-label') ??
        undefined,
    );

  async function show(
    photos: string[],
    inputs: { index?: number; title?: string; single?: boolean } = {},
  ): Promise<void> {
    fixture.componentRef.setInput('photos', photos);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    document.body.append(page());
    await settled();
  }

  /** Rendered, and the missing files known once the images tried to load. */
  async function settled(): Promise<void> {
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  }

  describe('the photos of an entry', () => {
    const four = ['a', 'b', 'c', 'd'].map((name) => `${THERE}${name}.png`);

    it('is named after the entry and closes with ×', async () => {
      await show(four, { title: 'Kiambu AA' });

      expect(text('ion-header h1')).toBe('Kiambu AA');
      page()
        .querySelector<HTMLElement>('ion-header ion-buttons ion-button')
        ?.click();
      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true },
        undefined,
        PhotoPopoverComponent.COMPONENT_ID,
      );
    });

    it('is named "Photos" without a name of the entry', async () => {
      await show(four);
      expect(text('ion-header h1')).toBe('Photos');
    });

    it('starts at the photo tapped and loads only it and its neighbours', async () => {
      await show(four, { title: 'Kiambu AA', index: 2 });

      expect(loaded()).toEqual([
        undefined,
        'Kiambu AA, photo 2 of 4',
        'Kiambu AA, photo 3 of 4',
        'Kiambu AA, photo 4 of 4',
      ]);
      expect(swiper()?.swiper?.activeIndex).toBe(2);
      expect(text('ion-footer .position')).toBe('Photo 3 of 4');
    });

    it('keeps the photos beside the one shown out of reach', async () => {
      await show(four, { index: 1 });

      const slides = Array.from(
        page().querySelectorAll<HTMLElement>('swiper-slide'),
      );
      expect(slides.map((slide) => slide.inert)).toEqual([
        true,
        false,
        true,
        true,
      ]);
    });

    it('goes on with "Next photo", says where it is and loads the next neighbour', async () => {
      await show(four, { title: 'Kiambu AA', index: 1 });

      buttonNamed('Next photo')?.click();
      await settled();

      expect(text('ion-footer .position')).toBe('Photo 3 of 4');
      expect(announce).toHaveBeenCalledWith('Photo 3 of 4');
      expect(loaded()[0]).toBeUndefined();
      expect(loaded()[3]).toBe('Kiambu AA, photo 4 of 4');
    });

    it('stays at both ends, the arrows marked as unavailable there', async () => {
      await show(four, { index: 0 });

      const previous = buttonNamed('Previous photo');
      expect(previous?.getAttribute('aria-disabled')).toBe('true');
      expect(buttonNamed('Next photo')?.hasAttribute('aria-disabled')).toBe(
        false,
      );
      previous?.click();
      await settled();
      expect(text('ion-footer .position')).toBe('Photo 1 of 4');
      expect(announce).not.toHaveBeenCalled();
    });

    it('goes through the photos with the arrow keys', async () => {
      await show(four, { index: 0 });

      page().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      await settled();
      expect(text('ion-footer .position')).toBe('Photo 2 of 4');
      page().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      await settled();
      expect(text('ion-footer .position')).toBe('Photo 1 of 4');
    });

    it('follows a swipe', async () => {
      await show(four, { index: 0 });

      swiper()?.swiper?.slideTo(3, 0);
      await settled();
      expect(text('ion-footer .position')).toBe('Photo 4 of 4');
      expect(announce).toHaveBeenCalledWith('Photo 4 of 4');
    });

    it('zooms with Swiper and keeps its English names and dots away', async () => {
      await show(four);

      const params = swiper()?.swiper?.params;
      expect(params?.zoom).toEqual(jasmine.objectContaining({ maxRatio: 3 }));
      expect(params?.a11y).toEqual(
        jasmine.objectContaining({ enabled: false }),
      );
      expect(page().querySelector('.swiper-pagination-bullet')).toBeNull();
      expect(page().querySelectorAll('.swiper-zoom-container').length).toBe(4);
    });

    it('shows no bar with a single photo', async () => {
      await show([four[0]]);
      expect(page().querySelector('ion-footer')).toBeNull();
    });

    it('says how to delete a photo whose file is missing', async () => {
      await show(['gone.jpg', four[1]], { title: 'Kiambu AA', index: 1 });

      buttonNamed('Previous photo')?.click();
      await settled();
      const frame = page().querySelector('swiper-slide .frame[role="img"]');
      expect(frame?.getAttribute('aria-label')).toBe(
        'Kiambu AA, photo 1 of 2, not found',
      );
      expect(text('swiper-slide .missing-title')).toBe('Photo not found');
      expect(
        page().querySelector('swiper-slide .missing ion-icon'),
      ).not.toBeNull();
      expect(
        page().querySelector('swiper-slide .frame')?.hasAttribute('tabindex'),
      ).toBe(false);
      expect(text('swiper-slide .missing-way')).toBe(
        'The file is missing on this device. Delete it via “Edit”.',
      );
      expect(announce).toHaveBeenCalledWith('Photo 1 of 2, not found');
    });

    it('leaves out the symbol of a missing photo and lets the keys scroll it at large text', async () => {
      page().style.fontSize = '32px';
      await show(['gone.jpg'], { title: 'Kiambu AA' });

      expect(page().querySelector('.missing ion-icon')).toBeNull();
      expect(
        page().querySelector('swiper-slide .frame')?.getAttribute('tabindex'),
      ).toBe('0');
      expect(text('swiper-slide .missing-way')).toBe(
        'The file is missing on this device. Delete it via “Edit”.',
      );
    });

    it('puts the name in a row of its own below × at large text', async () => {
      page().style.fontSize = '32px';
      await show(four, { title: 'Kiambu AA' });

      const toolbars = page().querySelectorAll('ion-header ion-toolbar');
      expect(toolbars.length).toBe(2);
      expect(toolbars[0].querySelector('h1')).toBeNull();
      expect(toolbars[1].querySelector('h1')?.textContent?.trim()).toBe(
        'Kiambu AA',
      );
      expect(page().querySelectorAll('h1').length).toBe(1);
    });

    it('offers nothing to change', async () => {
      await show(four);
      expect(buttonNamed('Delete photo')).toBeUndefined();
      expect(buttonNamed('Make cover photo')).toBeUndefined();
    });
  });

  describe('a photo of a form', () => {
    const three = ['a', 'b', 'c'].map((name) => `${THERE}${name}.png`);

    it('shows only that photo, named after the entry, and says which one it is', async () => {
      await show(three, { index: 1, single: true, title: 'Kiambu AA' });

      expect(swiper()).toBeNull();
      expect(page().querySelectorAll('async-image').length).toBe(1);
      expect(text('ion-header h1')).toBe('Kiambu AA');
      expect(text('ion-footer .position')).toBe('Photo 2 of 3');
      expect(
        page().querySelector('.frame[role="img"]')?.getAttribute('aria-label'),
      ).toBe('Kiambu AA, photo 2 of 3');
    });

    it('offers to make it the cover photo and closes with that choice', async () => {
      await show(three, { index: 2, single: true });

      buttonNamed('Make cover photo')?.click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, action: 'cover' },
        undefined,
        PhotoPopoverComponent.COMPONENT_ID,
      );
    });

    it('says that the first photo is the cover photo instead of offering it', async () => {
      await show(three, { index: 0, single: true });

      expect(buttonNamed('Make cover photo')).toBeUndefined();
      expect(text('ion-footer .cover')).toBe('Cover photo');
    });

    it('offers to delete it and closes with that choice', async () => {
      await show(three, { index: 0, single: true });

      buttonNamed('Delete photo')?.click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { dismissed: true, action: 'delete' },
        undefined,
        PhotoPopoverComponent.COMPONENT_ID,
      );
    });

    it('offers only deleting for a photo whose file is missing', async () => {
      await show([three[0], 'gone.jpg'], { index: 1, single: true });

      expect(text('.missing')).toBe('Photo not found');
      expect(page().querySelector('.missing-way')).toBeNull();
      expect(buttonNamed('Make cover photo')).toBeUndefined();
      expect(buttonNamed('Delete photo')).toBeDefined();
    });

    it('does not move with the arrow keys', async () => {
      await show(three, { index: 1, single: true });

      page().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      await settled();
      expect(text('ion-footer .position')).toBe('Photo 2 of 3');
    });
  });
});

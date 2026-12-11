import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { UIAlert } from '../../../services/uiAlert';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import {
  advance,
  createMockUIAlert,
  createMockUIFileHelper,
  drainMicrotasks,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils';
import { AsyncImageComponent } from '../../async-image/async-image.component';
import { PhotoAddComponent } from '../photo-add.component';

/** A form with OnPush that binds the field both ways, as the edit forms do. */
@Component({
  template: '<photo-add [(data)]="entry" />',
  imports: [PhotoAddComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushFormComponent {
  public entry = new Bean();
}

/** The time the component waits before it refreshes the slider. */
const SLIDER_REFRESH_DELAY = 250;

describe('PhotoAddComponent', () => {
  let component: PhotoAddComponent;
  let fixture: ComponentFixture<PhotoAddComponent>;
  let uiImage: jasmine.SpyObj<any>;
  let uiFileHelper: jasmine.SpyObj<any>;
  let uiAlert: jasmine.SpyObj<any>;
  let uiToast: jasmine.SpyObj<any>;
  let swiper: jasmine.SpyObj<any>;
  /** Ends the deletion of a file; one entry per file that is being deleted. */
  let fileDeletions: { done: () => void; fail: (error: Error) => void }[];

  beforeEach(async () => {
    uiImage = jasmine.createSpyObj('UIImage', [
      'showOptionChooser',
      'choosePhoto',
      'takePhoto',
      'removePhotoOnSave',
      'reportPhotoNotAdded',
    ]);
    uiFileHelper = createMockUIFileHelper();
    fileDeletions = [];
    // On a device a file is deleted by the native side, which answers only
    // after the view has been updated.
    uiFileHelper.deleteInternalFile.and.callFake(
      () =>
        new Promise<void>((done, fail) => fileDeletions.push({ done, fail })),
    );
    uiAlert = createMockUIAlert();
    uiToast = jasmine.createSpyObj('UIToast', ['showInfoToast']);
    swiper = jasmine.createSpyObj('Swiper', ['update', 'slideTo']);

    await TestBed.configureTestingModule({
      imports: [PhotoAddComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIImage, useValue: uiImage },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIToast, useValue: uiToast },
      ],
    })
      // Showing a photo needs the file system and plays no part here.
      .overrideComponent(PhotoAddComponent, {
        remove: { imports: [AsyncImageComponent] },
      })
      .compileComponents();
    installFakeClock();
  });

  afterEach(async () => {
    // A closed form leaves no slider refresh behind, only the change
    // detection Angular still scheduled.
    fixture?.destroy();
    await advance();
    uninstallFakeClock();
  });

  /**
   * Shows the component for a bean with these photos, at the moment the form
   * opens. Only a stored bean has a uuid.
   */
  function open(attachments: string[], uuid = ''): void {
    const bean = new Bean();
    bean.config.uuid = uuid;
    bean.attachments = attachments;
    fixture = TestBed.createComponent(PhotoAddComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', bean);
    render();
  }

  /** Updates the view; the slider only exists while there is a photo. */
  function render(): void {
    fixture.detectChanges();
    const slides: { swiper?: unknown } | null =
      fixture.nativeElement.querySelector('swiper-container');
    if (slides) {
      slides.swiper = swiper;
    }
  }

  /** The photos on the slides, in their order. */
  function shown(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('async-image'),
      (image) => (image as HTMLElement & { filePath: string }).filePath,
    );
  }

  /** Lets the refreshes pass that the opening of the form starts. */
  async function settle(): Promise<void> {
    await advance(2 * SLIDER_REFRESH_DELAY);
    swiper.update.calls.reset();
  }

  /** The photo buttons as the user finds them: move left, move right, delete. */
  function slideButtons(index: number): HTMLIonButtonElement[] {
    const slide = fixture.nativeElement.querySelectorAll('swiper-slide')[index];
    return Array.from(slide.querySelectorAll('ion-button'));
  }

  /** Taps "delete" on a photo; the view is updated before the file is gone. */
  async function tapDelete(index: number): Promise<void> {
    slideButtons(index)[2].click();
    await drainMicrotasks();
    render();
  }

  async function fileDeleted(): Promise<void> {
    fileDeletions.shift().done();
    await drainMicrotasks();
    render();
  }

  async function fileNotDeleted(): Promise<void> {
    fileDeletions.shift().fail(new Error('no file'));
    await drainMicrotasks();
    render();
  }

  async function choose(option: string): Promise<void> {
    uiImage.showOptionChooser.and.resolveTo(option);
    fixture.nativeElement.querySelector('ion-item').click();
    await drainMicrotasks();
    render();
  }

  describe('opening', () => {
    it('refreshes the slider once the photos are shown', async () => {
      open(['a.jpg']);

      await advance(2 * SLIDER_REFRESH_DELAY - 1);
      expect(swiper.update).not.toHaveBeenCalled();
      await advance(1);
      expect(swiper.update).toHaveBeenCalledTimes(1);
    });

    it('shows no slider without photos', async () => {
      open([]);

      await advance(2 * SLIDER_REFRESH_DELAY);
      expect(
        fixture.nativeElement.querySelector('swiper-container'),
      ).toBeNull();
    });
  });

  describe('deleting a photo of an entry that is not stored yet', () => {
    it('removes the photo and its file and tells the form', async () => {
      open(['a.jpg', 'b.jpg']);
      await settle();

      await tapDelete(0);
      await fileDeleted();
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['b.jpg']);
      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
      expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith('IMAGE_DELETED');
      expect(shown()).toEqual(component.data().attachments);
      expect(swiper.update).toHaveBeenCalledTimes(1);
    });

    it('removes the photo also when its file cannot be deleted', async () => {
      open(['a.jpg']);
      await settle();

      await tapDelete(0);
      await fileNotDeleted();
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual([]);
      expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
        'IMAGE_NOT_DELETED',
      );
      expect(shown()).toEqual(component.data().attachments);
      expect(
        fixture.nativeElement.querySelector('swiper-container'),
      ).toBeNull();
    });

    it('removes the last photo while the form still refreshes the slider after opening', async () => {
      open(['a.jpg']);
      await advance(SLIDER_REFRESH_DELAY);

      await tapDelete(0);
      await fileDeleted();

      await expectAsync(advance(SLIDER_REFRESH_DELAY)).toBeResolved();
      expect(component.data().attachments).toEqual([]);
      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
      expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith('IMAGE_DELETED');
      expect(shown()).toEqual(component.data().attachments);
      expect(swiper.update).not.toHaveBeenCalled();
    });

    it('removes the last photo long after opening', async () => {
      open(['a.jpg']);
      await advance(60_000);
      swiper.update.calls.reset();

      await tapDelete(0);
      await fileDeleted();

      await expectAsync(advance(SLIDER_REFRESH_DELAY)).toBeResolved();
      expect(component.data().attachments).toEqual([]);
      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
      expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith('IMAGE_DELETED');
      expect(shown()).toEqual(component.data().attachments);
      expect(swiper.update).not.toHaveBeenCalled();
    });

    it('removes all photos one right after the other', async () => {
      open(['a.jpg', 'b.jpg']);
      await settle();

      await tapDelete(0);
      await fileDeleted();
      await tapDelete(0);
      await fileDeleted();

      await expectAsync(advance(SLIDER_REFRESH_DELAY)).toBeResolved();
      expect(component.data().attachments).toEqual([]);
      expect(uiFileHelper.deleteInternalFile.calls.allArgs()).toEqual([
        ['a.jpg'],
        ['b.jpg'],
      ]);
      expect(shown()).toEqual([]);
    });

    it('removes the last photo right after a photo was moved', async () => {
      open(['a.jpg', 'b.jpg']);
      await settle();

      slideButtons(0)[1].click();
      render();
      await tapDelete(0);
      await fileDeleted();
      await tapDelete(0);

      await expectAsync(advance(SLIDER_REFRESH_DELAY)).toBeResolved();
      expect(component.data().attachments).toEqual([]);
    });
  });

  describe('deleting a photo of a stored entry', () => {
    it('takes the photo off the form and leaves its file to the save', async () => {
      open(['a.jpg', 'b.jpg'], 'bean-1');
      await settle();

      await tapDelete(0);
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['b.jpg']);
      expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
      expect(uiImage.removePhotoOnSave).toHaveBeenCalledOnceWith(
        component.data(),
        'a.jpg',
      );
      expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith('IMAGE_DELETED');
      expect(shown()).toEqual(component.data().attachments);
    });

    it('leaves the photos of the stored entry as they are', async () => {
      // The forms copy the entry, but not its list of photos.
      const stored = ['a.jpg', 'b.jpg'];
      open(stored, 'bean-1');
      await settle();

      await tapDelete(0);

      expect(stored).toEqual(['a.jpg', 'b.jpg']);
      expect(component.data().attachments).toEqual(['b.jpg']);
    });

    for (const option of ['TAKE', 'CHOOSE', 'CLIPBOARD']) {
      it(`deletes the file of a photo that was added in the form (${option})`, async () => {
        uiImage.takePhoto.and.resolveTo('added.jpg');
        uiImage.choosePhoto.and.resolveTo(['added.jpg']);
        spyOn(navigator.clipboard, 'read').and.rejectWith(new Error('no item'));
        spyOn(navigator.clipboard, 'readText').and.resolveTo(
          'data:image/jpeg;base64,AAAA',
        );
        uiFileHelper.generateInternalPath.and.resolveTo('added.jpg');
        uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
          path: 'added.jpg',
        });
        const stored = ['a.jpg'];
        open(stored, 'bean-1');
        await settle();
        await choose(option);

        expect(component.data().attachments).toEqual(['a.jpg', 'added.jpg']);
        await tapDelete(1);
        await fileDeleted();
        await advance(SLIDER_REFRESH_DELAY);

        expect(component.data().attachments).toEqual(['a.jpg']);
        expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith(
          'added.jpg',
        );
        expect(uiImage.removePhotoOnSave).not.toHaveBeenCalled();
        // A cancelled form must not leave the deleted file on the stored entry.
        expect(stored).toEqual(['a.jpg']);
      });
    }

    it('leaves the order of the photos of the stored entry as it is', async () => {
      const stored = ['a.jpg', 'b.jpg'];
      open(stored, 'bean-1');
      await settle();

      slideButtons(0)[1].click();
      render();
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['b.jpg', 'a.jpg']);
      expect(stored).toEqual(['a.jpg', 'b.jpg']);
    });
  });

  describe('changing the photos of an entry that is not stored yet', () => {
    it('keeps the list of the caller, who cleans up after a cancelled form', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      const shared = ['a.jpg', 'b.jpg'];
      open(shared);
      await settle();

      await tapDelete(0);
      await fileDeleted();
      await choose('TAKE');
      await advance(SLIDER_REFRESH_DELAY);

      expect(shared).toEqual(['b.jpg', 'taken.jpg']);
      expect(component.data().attachments).toBe(shared);
    });
  });

  describe('photos the form puts on its entry', () => {
    it('shows the photos a form copied after it opened', async () => {
      const form = TestBed.createComponent(OnPushFormComponent);
      form.detectChanges();
      await advance(2 * SLIDER_REFRESH_DELAY);

      // The green bean form copies the photos of its template after opening.
      form.componentInstance.entry.attachments = ['copied.jpg'];
      // The green bean form is checked whenever zone.js sees the copying end.
      form.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      form.detectChanges();

      const shownInForm = Array.from(
        form.nativeElement.querySelectorAll('async-image'),
        (image) => (image as HTMLElement & { filePath: string }).filePath,
      );
      expect(shownInForm).toEqual(['copied.jpg']);
      const slides: { swiper?: unknown } =
        form.nativeElement.querySelector('swiper-container');
      slides.swiper = swiper;
    });

    it('shows the photos of another entry the form switches to', async () => {
      open(['a.jpg']);
      await settle();
      const other = new Bean();
      other.attachments = ['b.jpg', 'c.jpg'];

      fixture.componentRef.setInput('data', other);
      render();

      expect(shown()).toEqual(['b.jpg', 'c.jpg']);
    });
  });

  describe('in a form with OnPush', () => {
    it('puts a taken photo on the entry of the form and shows it', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      uiImage.showOptionChooser.and.resolveTo('TAKE');
      const form = TestBed.createComponent(OnPushFormComponent);
      const entry = form.componentInstance.entry;
      form.detectChanges();

      form.nativeElement.querySelector('ion-item').click();
      await drainMicrotasks();
      form.detectChanges();

      const slides: { swiper?: unknown } =
        form.nativeElement.querySelector('swiper-container');
      slides.swiper = swiper;
      expect(form.componentInstance.entry).toBe(entry);
      expect(entry.attachments).toEqual(['taken.jpg']);
      expect(form.nativeElement.querySelectorAll('swiper-slide').length).toBe(
        1,
      );
      await advance(2 * SLIDER_REFRESH_DELAY);
    });
  });

  describe('changing the order', () => {
    it('moves a photo to the right and follows it', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg']);
      await settle();

      slideButtons(0)[1].click();
      render();
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['b.jpg', 'a.jpg', 'c.jpg']);
      expect(swiper.slideTo).toHaveBeenCalledOnceWith(1, 200, false);
      expect(swiper.update).toHaveBeenCalledTimes(1);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('moves a photo to the left and follows it', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg']);
      await settle();

      slideButtons(2)[0].click();
      render();
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['a.jpg', 'c.jpg', 'b.jpg']);
      expect(swiper.slideTo).toHaveBeenCalledOnceWith(1, 200, false);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('offers no move beyond the first and the last photo', async () => {
      open(['a.jpg', 'b.jpg']);
      await settle();

      const disabled = [0, 1].map((index) =>
        slideButtons(index).map((button) => button.disabled),
      );
      expect(disabled).toEqual([
        [true, false, false],
        [false, true, false],
      ]);
    });
  });

  describe('adding a photo', () => {
    it('adds the photo taken with the camera', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      open(['a.jpg']);
      await settle();

      await choose('TAKE');
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['a.jpg', 'taken.jpg']);
      expect(shown()).toEqual(component.data().attachments);
      expect(swiper.update).toHaveBeenCalledTimes(1);
    });

    it('shows the first photo of a bean that had none', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      open([]);
      await settle();

      await choose('TAKE');
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['taken.jpg']);
      expect(shown()).toEqual(component.data().attachments);
      expect(
        fixture.nativeElement.querySelectorAll('swiper-slide').length,
      ).toBe(1);
    });

    it('leaves telling why the camera took no photo to the photo service', async () => {
      const cause = new Error('User denied access');
      uiImage.takePhoto.and.rejectWith(cause);
      open([]);
      await settle();

      await choose('TAKE');

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(component.data().attachments).toEqual([]);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('adds all photos chosen from the library', async () => {
      uiImage.choosePhoto.and.resolveTo(['one.jpg', 'two.jpg']);
      open(['a.jpg']);
      await settle();

      await choose('CHOOSE');
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual([
        'a.jpg',
        'one.jpg',
        'two.jpg',
      ]);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('changes nothing when no photo is chosen from the library', async () => {
      uiImage.choosePhoto.and.resolveTo([]);
      open(['a.jpg']);
      await settle();

      await choose('CHOOSE');
      await advance(SLIDER_REFRESH_DELAY);

      expect(component.data().attachments).toEqual(['a.jpg']);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('leaves telling why the library gave no photo to the photo service', async () => {
      const cause = 'We found no file urls';
      uiImage.choosePhoto.and.rejectWith(cause);
      open([]);
      await settle();

      await choose('CHOOSE');

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('reads the clipboard when the user chooses it', async () => {
      open([]);
      await settle();
      const readClipboard = spyOn(component, 'addBase64ImageFromClipboard');

      await choose('CLIPBOARD');

      expect(readClipboard).toHaveBeenCalledTimes(1);
      expect(uiImage.takePhoto).not.toHaveBeenCalled();
      expect(uiImage.choosePhoto).not.toHaveBeenCalled();
    });
  });

  // The clipboard plugin runs its browser implementation here, which reads
  // `navigator.clipboard`.
  describe('adding the image of the clipboard', () => {
    function clipboardHolds(text: string): void {
      spyOn(navigator.clipboard, 'read').and.rejectWith(new Error('no item'));
      spyOn(navigator.clipboard, 'readText').and.resolveTo(text);
    }

    it('stores a PNG image as a photo', async () => {
      const image = 'data:image/png;base64,AAAA';
      clipboardHolds(image);
      uiFileHelper.generateInternalPath.and.resolveTo('photo-1.png');
      uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
        path: 'stored/photo-1.png',
      });
      open([]);

      await component.addBase64ImageFromClipboard();

      expect(uiFileHelper.generateInternalPath).toHaveBeenCalledOnceWith(
        'photo',
        '.png',
      );
      expect(uiFileHelper.writeInternalFileFromBase64).toHaveBeenCalledOnceWith(
        image,
        'photo-1.png',
      );
      expect(component.data().attachments).toEqual(['stored/photo-1.png']);
      render();
      // Shown like the other ways of adding.
      expect(shown()).toEqual(component.data().attachments);
    });

    it('stores any other image as a JPEG photo', async () => {
      clipboardHolds('data:image/jpeg;base64,AAAA');
      uiFileHelper.generateInternalPath.and.resolveTo('photo-1.jpg');
      uiFileHelper.writeInternalFileFromBase64.and.resolveTo({
        path: 'stored/photo-1.jpg',
      });
      open(['a.jpg']);

      await component.addBase64ImageFromClipboard();

      expect(uiFileHelper.generateInternalPath).toHaveBeenCalledOnceWith(
        'photo',
        '.jpg',
      );
      expect(component.data().attachments).toEqual([
        'a.jpg',
        'stored/photo-1.jpg',
      ]);
    });

    it('reports an image that cannot be stored and adds nothing', async () => {
      clipboardHolds('data:image/png;base64,AAAA');
      const cause = new Error('disk full');
      uiFileHelper.generateInternalPath.and.resolveTo('photo-1.png');
      uiFileHelper.writeInternalFileFromBase64.and.rejectWith(cause);
      open(['a.jpg']);

      await component.addBase64ImageFromClipboard();
      render();

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(component.data().attachments).toEqual(['a.jpg']);
      expect(shown()).toEqual(['a.jpg']);
    });

    it('tells when the clipboard holds no image', async () => {
      clipboardHolds('some text');
      open([]);

      await component.addBase64ImageFromClipboard();

      expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
        'NO_IMAGE_IN_CLIPBOARD',
      );
      expect(uiFileHelper.writeInternalFileFromBase64).not.toHaveBeenCalled();
      expect(component.data().attachments).toEqual([]);
    });
  });
});

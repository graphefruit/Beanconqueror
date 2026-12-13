import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import type { PhotoAction } from '../../../popover/photo-popover/photo-popover.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { drainMicrotasks } from '../../../test-utils';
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

/** The services the component uses, as spies. */
type Spies = Record<string, jasmine.Spy>;

describe('PhotoAddComponent', () => {
  let component: PhotoAddComponent;
  let fixture: ComponentFixture<PhotoAddComponent>;
  let uiImage: Spies;
  let uiFileHelper: Spies;
  let uiAlert: Spies;
  let uiToast: Spies;
  let uiLog: Spies;
  let announcer: Spies;
  /** Ends the undo toast that is up longest: with "Undo" or without. */
  let undoToasts: ((undo: boolean) => void)[];

  beforeEach(async () => {
    uiImage = jasmine.createSpyObj('UIImage', [
      'showOptionChooser',
      'choosePhoto',
      'takePhoto',
      'removePhotoOnSave',
      'reportPhotoNotAdded',
      'openPhoto',
      'photoAdded',
      'wasAdded',
      'deletePhoto',
    ]);
    // As UIImage: remembers the photos added, deletes through the file helper.
    const added = new Set<string>();
    uiImage.photoAdded.and.callFake((_entry: object, path: string) =>
      added.add(path),
    );
    uiImage.wasAdded.and.callFake((_entry: object, path: string) =>
      added.has(path),
    );
    uiImage.deletePhoto.and.callFake(
      (_entry: object, path: string): Promise<void> =>
        (uiFileHelper.deleteInternalFile(path) as Promise<void>).catch(
          (error: unknown) => {
            uiLog.warn('not deleted', error);
          },
        ),
    );
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', [
      'generateInternalPath',
      'writeInternalFileFromBase64',
      'deleteInternalFile',
      'getInternalFileSrc',
    ]);
    uiFileHelper.deleteInternalFile.and.resolveTo();
    uiFileHelper.getInternalFileSrc.and.resolveTo('');
    uiAlert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    uiLog = jasmine.createSpyObj('UILog', ['warn', 'debug']);
    announcer = jasmine.createSpyObj('Announcer', ['announce']);
    uiToast = jasmine.createSpyObj('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    undoToasts = [];
    uiToast.showUndoToast.and.callFake(
      (_message, _params, { until }: { until?: DestroyRef } = {}) =>
        new Promise<boolean>((resolve) => {
          undoToasts.push(resolve);
          // Like UIToast: the toast closes with the form.
          until?.onDestroy(() => resolve(false));
        }),
    );

    await TestBed.configureTestingModule({
      imports: [PhotoAddComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIImage, useValue: uiImage },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIToast, useValue: uiToast },
        { provide: UILog, useValue: uiLog },
        { provide: Announcer, useValue: announcer },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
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
    fixture.detectChanges();
  }

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const group = (): HTMLElement => element().querySelector('[role="group"]');
  const buttons = (): HTMLButtonElement[] =>
    Array.from(group().querySelectorAll('button'));
  /** The photo buttons, without the button to add one, which comes last. */
  const thumbs = (): HTMLButtonElement[] => buttons().slice(0, -1);
  const addButton = (): HTMLButtonElement => buttons().at(-1);

  /** The photos shown, in their order. */
  function shown(): (string | undefined)[] {
    return fixture.debugElement
      .queryAll(By.directive(AsyncImageComponent))
      .map((image) =>
        (image.componentInstance as AsyncImageComponent).filePath(),
      );
  }

  /** Taps photo `index` and closes the photo with `action`. */
  async function tapPhoto(
    index: number,
    action: PhotoAction | undefined,
  ): Promise<void> {
    uiImage.openPhoto.and.resolveTo(action);
    thumbs()[index].click();
    await drainMicrotasks();
    fixture.detectChanges();
  }

  async function endUndoToast(undo: boolean): Promise<void> {
    undoToasts.shift()(undo);
    await drainMicrotasks();
    fixture.detectChanges();
  }

  async function choose(option: string): Promise<void> {
    uiImage.showOptionChooser.and.resolveTo(option);
    addButton().click();
    await drainMicrotasks();
    fixture.detectChanges();
  }

  describe('showing the photos', () => {
    it('shows a button per photo and one to add a photo, in a group named by the count', () => {
      open(['a.jpg', 'b.jpg', 'c.jpg']);

      expect(group().getAttribute('aria-label')).toBe('Photos, 3');
      expect(thumbs().map((thumb) => thumb.getAttribute('aria-label'))).toEqual(
        [
          'Photo 1 of 3, cover photo, open',
          'Photo 2 of 3, open',
          'Photo 3 of 3, open',
        ],
      );
      expect(addButton().getAttribute('aria-label')).toBe('Add Photo');
      // The visible text is part of the name (WCAG 2.5.3).
      expect(addButton().textContent.trim()).toBe('Photo');
      expect(shown()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(element().querySelector('swiper-container')).toBeNull();
    });

    it('says that there is no photo yet', () => {
      open([]);

      expect(group().getAttribute('aria-label')).toBe('Photos, none yet');
      expect(buttons()).toEqual([addButton()]);
      expect(shown()).toEqual([]);
    });

    it('marks only the first photo as the cover photo', () => {
      open(['a.jpg', 'b.jpg']);

      const marked = thumbs().map(
        (thumb) => thumb.querySelector('.cover-mark') !== null,
      );
      expect(marked).toEqual([true, false]);
    });

    it('shows an image symbol behind a photo whose file cannot be read', () => {
      open(['missing.jpg']);

      const symbol = thumbs()[0].querySelector('ion-icon.placeholder');
      expect(symbol?.getAttribute('aria-hidden')).toBe('true');
    });
  });

  describe('opening a photo', () => {
    it('opens the tapped photo of the form in full', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg'], 'bean-1');

      await tapPhoto(1, undefined);

      expect(uiImage.openPhoto).toHaveBeenCalledOnceWith(
        ['a.jpg', 'b.jpg', 'c.jpg'],
        1,
      );
      expect(component.data().attachments).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(uiToast.showUndoToast).not.toHaveBeenCalled();
    });

    // WebKit does not focus a tapped button, so Ionic has no photo to give
    // the focus back to.
    it('puts the focus back on the photo when it is closed without a choice', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg'], 'bean-1');

      await tapPhoto(1, undefined);
      await fixture.whenStable();

      expect(document.activeElement).toBe(thumbs()[1]);
    });

    it('keeps the photos when the photo cannot be opened', async () => {
      open(['a.jpg']);
      uiImage.openPhoto.and.rejectWith(new Error('no modal'));

      thumbs()[0].click();
      await drainMicrotasks();

      expect(uiLog.warn).toHaveBeenCalledTimes(1);
      expect(component.data().attachments).toEqual(['a.jpg']);
    });
  });

  describe('making a photo the cover photo', () => {
    it('puts it first in the form and leaves the stored entry as it is', async () => {
      const stored = ['a.jpg', 'b.jpg', 'c.jpg'];
      open(stored, 'bean-1');

      await tapPhoto(2, 'cover');

      expect(component.data().attachments).toEqual(['c.jpg', 'a.jpg', 'b.jpg']);
      expect(shown()).toEqual(['c.jpg', 'a.jpg', 'b.jpg']);
      // Cancelling the form keeps the order.
      expect(stored).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(announcer.announce).toHaveBeenCalledOnceWith(
        'Cover photo changed',
      );
    });

    it('changes the list of the caller of a new entry', async () => {
      const shared = ['a.jpg', 'b.jpg'];
      open(shared);

      await tapPhoto(1, 'cover');

      expect(component.data().attachments).toBe(shared);
      expect(shared).toEqual(['b.jpg', 'a.jpg']);
    });

    it('moves the focus to the new cover photo', async () => {
      open(['a.jpg', 'b.jpg']);

      await tapPhoto(1, 'cover');
      await fixture.whenStable();

      expect(document.activeElement).toBe(thumbs()[0]);
      expect(thumbs()[0].getAttribute('aria-label')).toBe(
        'Photo 1 of 2, cover photo, open',
      );
    });
  });

  describe('deleting a photo of a stored entry', () => {
    it('takes it off the form, offers Undo and leaves its file to the save', async () => {
      const stored = ['a.jpg', 'b.jpg'];
      open(stored, 'bean-1');

      await tapPhoto(0, 'delete');

      expect(component.data().attachments).toEqual(['b.jpg']);
      expect(shown()).toEqual(['b.jpg']);
      expect(stored).toEqual(['a.jpg', 'b.jpg']);
      expect(uiImage.removePhotoOnSave).toHaveBeenCalledOnceWith(
        component.data(),
        'a.jpg',
      );
      expect(uiToast.showUndoToast).toHaveBeenCalledOnceWith(
        'PHOTO_REMOVED_UNDO',
        undefined,
        jasmine.objectContaining({ until: jasmine.anything() }),
      );

      await endUndoToast(false);

      expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
      expect(component.data().attachments).toEqual(['b.jpg']);
    });

    it('keeps the toast off the buttons at the foot of the form', async () => {
      open(['a.jpg']);
      const page = document.createElement('div');
      page.className = 'ion-page';
      const footer = document.createElement('ion-footer');
      page.append(element(), footer);
      document.body.append(page);

      await tapPhoto(0, 'delete');

      const options = uiToast.showUndoToast.calls.mostRecent().args[2] as {
        above?: HTMLElement;
      };
      expect(options.above).toBe(footer);
      page.remove();
    });

    it('puts the photo back where it was with Undo', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg'], 'bean-1');

      await tapPhoto(1, 'delete');
      await endUndoToast(true);

      expect(component.data().attachments).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(shown()).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(uiToast.announceUndone).toHaveBeenCalledTimes(1);
      // The save skips photos the entry still shows (UIImage.deleteRemovedPhotos).
      expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    for (const option of ['TAKE', 'CHOOSE', 'CLIPBOARD']) {
      it(`deletes the file of a photo added in the form only once Undo is gone (${option})`, async () => {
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
        await choose(option);
        expect(component.data().attachments).toEqual(['a.jpg', 'added.jpg']);
        expect(uiImage.photoAdded).toHaveBeenCalledOnceWith(
          component.data(),
          'added.jpg',
        );

        await tapPhoto(1, 'delete');
        expect(component.data().attachments).toEqual(['a.jpg']);
        expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();

        await endUndoToast(false);

        expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith(
          'added.jpg',
        );
        expect(uiImage.removePhotoOnSave).not.toHaveBeenCalled();
        // A cancelled form must not leave the deleted file on the stored entry.
        expect(stored).toEqual(['a.jpg']);
      });
    }
  });

  describe('deleting a photo of an entry that is not stored yet', () => {
    it('deletes its file once the undo toast is gone', async () => {
      open(['a.jpg', 'b.jpg']);

      await tapPhoto(0, 'delete');
      expect(component.data().attachments).toEqual(['b.jpg']);
      expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();

      await endUndoToast(false);

      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
      expect(uiImage.removePhotoOnSave).not.toHaveBeenCalled();
    });

    it('never deletes the file of a photo that was put back', async () => {
      open(['a.jpg', 'b.jpg']);

      await tapPhoto(1, 'delete');
      await endUndoToast(true);

      expect(component.data().attachments).toEqual(['a.jpg', 'b.jpg']);
      expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    });

    it('deletes the file when the form closes while Undo is still offered', async () => {
      open(['a.jpg']);
      const entry = component.data();

      await tapPhoto(0, 'delete');
      fixture.destroy();
      await drainMicrotasks();

      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith('a.jpg');
      expect(entry.attachments).toEqual([]);
    });

    it('keeps the photo off when its file cannot be deleted', async () => {
      uiFileHelper.deleteInternalFile.and.rejectWith(new Error('no file'));
      open(['a.jpg']);

      await tapPhoto(0, 'delete');
      await endUndoToast(false);

      expect(component.data().attachments).toEqual([]);
      expect(uiLog.warn).toHaveBeenCalledTimes(1);
    });

    it('keeps the list of the caller, who cleans up after a cancelled form', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      const shared = ['a.jpg', 'b.jpg'];
      open(shared);

      await tapPhoto(0, 'delete');
      await endUndoToast(false);
      await choose('TAKE');

      expect(shared).toEqual(['b.jpg', 'taken.jpg']);
      expect(component.data().attachments).toBe(shared);
    });
  });

  describe('the focus after deleting', () => {
    it('moves to the photo that took the place of the deleted one', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg']);

      await tapPhoto(0, 'delete');
      await fixture.whenStable();

      expect(document.activeElement).toBe(thumbs()[0]);
      expect(shown()[0]).toBe('b.jpg');
    });

    it('moves to the photo before a deleted last one', async () => {
      open(['a.jpg', 'b.jpg']);

      await tapPhoto(1, 'delete');
      await fixture.whenStable();

      expect(document.activeElement).toBe(thumbs()[0]);
    });

    it('moves to the button to add a photo when no photo is left', async () => {
      open(['a.jpg']);

      await tapPhoto(0, 'delete');
      await fixture.whenStable();

      expect(document.activeElement).toBe(addButton());
    });
  });

  describe('photos the form puts on its entry', () => {
    it('shows the photos a form copied after it opened', () => {
      const form = TestBed.createComponent(OnPushFormComponent);
      form.detectChanges();

      // The green bean form copies the photos of its template after opening.
      form.componentInstance.entry.attachments = ['copied.jpg'];
      // The green bean form is checked whenever zone.js sees the copying end.
      form.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      form.detectChanges();

      const shownInForm = form.debugElement
        .queryAll(By.directive(AsyncImageComponent))
        .map((image) =>
          (image.componentInstance as AsyncImageComponent).filePath(),
        );
      expect(shownInForm).toEqual(['copied.jpg']);
      form.destroy();
    });

    it('shows the photos of another entry the form switches to', () => {
      open(['a.jpg']);
      const other = new Bean();
      other.attachments = ['b.jpg', 'c.jpg'];

      fixture.componentRef.setInput('data', other);
      fixture.detectChanges();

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

      const add = Array.from<HTMLButtonElement>(
        form.nativeElement.querySelectorAll('button'),
      ).at(-1);
      add.click();
      await drainMicrotasks();
      form.detectChanges();

      expect(form.componentInstance.entry).toBe(entry);
      expect(entry.attachments).toEqual(['taken.jpg']);
      expect(
        form.debugElement.queryAll(By.directive(AsyncImageComponent)).length,
      ).toBe(1);
      form.destroy();
    });
  });

  describe('adding a photo', () => {
    it('adds the photo taken with the camera', async () => {
      uiImage.takePhoto.and.resolveTo('taken.jpg');
      open(['a.jpg']);

      await choose('TAKE');

      expect(component.data().attachments).toEqual(['a.jpg', 'taken.jpg']);
      expect(shown()).toEqual(component.data().attachments);
      expect(group().getAttribute('aria-label')).toBe('Photos, 2');
    });

    it('leaves telling why the camera took no photo to the photo service', async () => {
      const cause = new Error('User denied access');
      uiImage.takePhoto.and.rejectWith(cause);
      open([]);

      await choose('TAKE');

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(component.data().attachments).toEqual([]);
      expect(shown()).toEqual([]);
    });

    it('adds all photos chosen from the library', async () => {
      uiImage.choosePhoto.and.resolveTo(['one.jpg', 'two.jpg']);
      open(['a.jpg']);

      await choose('CHOOSE');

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

      await choose('CHOOSE');

      expect(component.data().attachments).toEqual(['a.jpg']);
      expect(shown()).toEqual(component.data().attachments);
    });

    it('leaves telling why the library gave no photo to the photo service', async () => {
      const cause = 'We found no file urls';
      uiImage.choosePhoto.and.rejectWith(cause);
      open([]);

      await choose('CHOOSE');

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(shown()).toEqual([]);
    });

    it('reads the clipboard when the user chooses it', async () => {
      open([]);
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
      fixture.detectChanges();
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
      fixture.detectChanges();

      expect(uiImage.reportPhotoNotAdded).toHaveBeenCalledOnceWith(cause);
      expect(component.data().attachments).toEqual(['a.jpg']);
      expect(shown()).toEqual(['a.jpg']);
    });

    it('tells when the clipboard holds no image', async () => {
      clipboardHolds('some text');
      open([]);

      await component.addBase64ImageFromClipboard();

      expect(uiAlert.showMessage).toHaveBeenCalledOnceWith(
        'No image in clipboard',
      );
      expect(uiFileHelper.writeInternalFileFromBase64).not.toHaveBeenCalled();
      expect(component.data().attachments).toEqual([]);
    });
  });
});

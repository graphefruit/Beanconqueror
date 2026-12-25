import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  provideZonelessChangeDetection,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import type { PhotoAction } from '../../../popover/photo-popover/photo-popover.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import type { PhotoOwner } from '../../../stores/photo-rules';
import { drainMicrotasks } from '../../../test-utils';
import { AsyncImageComponent } from '../../async-image/async-image.component';
import { PHOTO_REMOVED, PhotoAddComponent } from '../photo-add.component';

/** A form with OnPush that binds the field both ways, as the edit forms do. */
@Component({
  template: '<photo-add [(data)]="entry" />',
  imports: [PhotoAddComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OnPushFormComponent {
  public entry = new Bean();
}

/**
 * The rating of a brew: the photos beside other values, in a card of 334, with the tokens.
 * The form keeps them in a signal and hears of a change by `changed` alone.
 */
@Component({
  template: `<div class="card" style="width: 334px">
    <photo-add
      box
      [data]="owner"
      [name]="name"
      [foot]="foot"
      (changed)="photos.set($event)"
    />
    <output>{{ shown() }}</output>
  </div>`,
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../theme/bq-tokens.scss',
  // The reset of Ionic, which tests do not load.
  styles: '* { box-sizing: border-box; }',
  imports: [PhotoAddComponent],
})
class RatingCardComponent {
  public owner: PhotoOwner = { config: { uuid: '' }, attachments: [] };
  public name = '';
  public readonly bar = document.createElement('footer');
  public readonly foot = () => this.bar;
  public readonly photos = signal<readonly string[]>([]);
  protected readonly shown = computed(() => this.photos().join(', '));
}

/** The services the component uses, as spies. */
type Spies = Record<string, jasmine.Spy>;

describe('PhotoAddComponent', () => {
  let component: PhotoAddComponent;
  let fixture: ComponentFixture<PhotoAddComponent>;
  let uiImage: Spies;
  let uiFileHelper: Spies;
  let uiToast: Spies;
  let uiLog: Spies;
  let announcer: Spies;
  /** Ends the undo toast that is up longest: with "Undo" or without. */
  let undoToasts: ((undo: boolean) => void)[];

  beforeEach(async () => {
    uiImage = jasmine.createSpyObj('UIImage', [
      'pickPhotos',
      'removePhotoOnSave',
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
      'deleteInternalFile',
      'getInternalFileSrc',
    ]);
    uiFileHelper.deleteInternalFile.and.resolveTo();
    uiFileHelper.getInternalFileSrc.and.resolveTo('');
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
    bean.name = 'Kiambu AA';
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

  /** Taps "Add Photo" and picks `paths`. */
  async function pick(paths: string[]): Promise<void> {
    uiImage.pickPhotos.and.resolveTo(paths);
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
    it('opens the tapped photo of the form in full, named after the entry', async () => {
      open(['a.jpg', 'b.jpg', 'c.jpg'], 'bean-1');

      await tapPhoto(1, undefined);

      expect(uiImage.openPhoto).toHaveBeenCalledOnceWith(
        ['a.jpg', 'b.jpg', 'c.jpg'],
        1,
        'Kiambu AA',
      );
      expect(component.data().attachments).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
      expect(uiToast.showUndoToast).not.toHaveBeenCalled();
    });

    it('names the photo after the name typed in the form, before the stored one', async () => {
      open(['a.jpg', 'b.jpg'], 'bean-1');
      fixture.componentRef.setInput('name', ' Kiambu AB ');

      await tapPhoto(0, undefined);

      expect(uiImage.openPhoto).toHaveBeenCalledOnceWith(
        ['a.jpg', 'b.jpg'],
        0,
        'Kiambu AB',
      );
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

    it('deletes the file of a photo added in the form only once Undo is gone', async () => {
      const stored = ['a.jpg'];
      open(stored, 'bean-1');
      await pick(['added.jpg']);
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
      const shared = ['a.jpg', 'b.jpg'];
      open(shared);

      await tapPhoto(0, 'delete');
      await endUndoToast(false);
      await pick(['taken.jpg']);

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
      uiImage.pickPhotos.and.resolveTo(['taken.jpg']);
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

  describe('in a card beside the boxes of values', () => {
    let card: ComponentFixture<RatingCardComponent>;

    function show(photos: string[], name = ''): void {
      card = TestBed.createComponent(RatingCardComponent);
      card.componentInstance.owner.attachments = photos;
      card.componentInstance.name = name;
      fixture = card as unknown as typeof fixture;
      document.body.append(element());
      card.detectChanges();
    }

    afterEach(() => element().remove());

    it('tells its form what the photos are after each change', async () => {
      show(['a.jpg']);
      const heard: string[] = [];
      const hear = () =>
        heard.push(element().querySelector('output').textContent);
      await pick(['b.jpg']);
      hear();
      await tapPhoto(1, 'cover');
      hear();
      await tapPhoto(1, 'delete');
      hear();
      await endUndoToast(true);
      hear();

      expect(heard).toEqual([
        'a.jpg, b.jpg',
        'b.jpg, a.jpg',
        'b.jpg',
        'b.jpg, a.jpg',
      ]);
      expect(card.componentInstance.owner.attachments).toEqual([
        'b.jpg',
        'a.jpg',
      ]);
    });

    it('offers Undo above the bar that its form names, with keys that a dialog lets Tab come to', async () => {
      show(['a.jpg', 'b.jpg']);
      await tapPhoto(0, 'delete');

      expect(uiToast.showUndoToast).toHaveBeenCalledOnceWith(
        'PHOTO_REMOVED_UNDO',
        undefined,
        {
          until: jasmine.any(Object),
          above: card.componentInstance.bar,
          key: PHOTO_REMOVED,
          inReach: true,
        },
      );
    });

    it('tells nothing while nothing has changed', async () => {
      show(['a.jpg']);
      await pick([]);
      await tapPhoto(0, undefined);

      expect(card.componentInstance.photos()).toEqual([]);
    });

    it('titles a photo with the name it is given, as its owner has none', async () => {
      show(['a.jpg'], 'Kiambu AA');
      await tapPhoto(0, undefined);
      expect(uiImage.openPhoto).toHaveBeenCalledWith(['a.jpg'], 0, 'Kiambu AA');

      element().remove();
      show(['a.jpg']);
      await tapPhoto(0, undefined);
      expect(uiImage.openPhoto).toHaveBeenCalledWith(['a.jpg'], 0, '');
    });

    it('has tiles of 64 with the corners of the boxes, from edge to edge of its card', () => {
      show(['a.jpg']);

      const [photo, add] = [thumbs()[0], addButton()].map((tile) => ({
        box: tile.getBoundingClientRect(),
        style: getComputedStyle(tile),
      }));
      for (const { box, style } of [photo, add]) {
        expect([box.width, box.height]).toEqual([64, 64]);
        expect(style.borderRadius).toBe('12px');
      }
      expect(photo.box.left).toBe(
        element().querySelector('.card').getBoundingClientRect().left,
      );
      expect(add.box.left - photo.box.right).toBe(8);
      expect(add.style.borderColor).toBe('rgb(138, 116, 100)');
      expect(photo.style.borderTopWidth).toBe('0px');
    });

    it('adds a photo by a plus, which a screen reader hears as before', () => {
      show([]);

      expect(addButton().textContent.trim()).toBe('');
      expect(addButton().getAttribute('aria-label')).toBe('Add Photo');
      expect(
        addButton().querySelector<HTMLIonIconElement>('ion-icon').name,
      ).toBe('add-outline');
    });
  });

  describe('adding a photo', () => {
    it('adds the photos picked after the others', async () => {
      open(['a.jpg']);

      await pick(['one.jpg', 'two.jpg']);

      expect(uiImage.pickPhotos).toHaveBeenCalledTimes(1);
      expect(component.data().attachments).toEqual([
        'a.jpg',
        'one.jpg',
        'two.jpg',
      ]);
      expect(shown()).toEqual(component.data().attachments);
      expect(group().getAttribute('aria-label')).toBe('Photos, 3');
    });

    it('leaves no file behind of a photo that comes once its form has closed', async () => {
      open(['a.jpg']);
      let comes: (paths: string[]) => void;
      uiImage.pickPhotos.and.returnValue(
        new Promise<string[]>((resolve) => (comes = resolve)),
      );
      addButton().click();
      const entry = component.data();
      fixture.destroy();

      comes(['late.jpg']);
      await drainMicrotasks();

      expect(entry.attachments).toEqual(['a.jpg']);
      expect(uiFileHelper.deleteInternalFile).toHaveBeenCalledOnceWith(
        'late.jpg',
      );
    });

    it('changes nothing when no photo was picked', async () => {
      open(['a.jpg']);

      await pick([]);

      expect(component.data().attachments).toEqual(['a.jpg']);
      expect(shown()).toEqual(component.data().attachments);
    });
  });
});

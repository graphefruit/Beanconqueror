import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DoCheck,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, cameraOutline, imageOutline, star } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import type { PhotoAction } from '../../popover/photo-popover/photo-popover.component';
import { Announcer } from '../../services/a11y/announcer.service';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import {
  photoTitle,
  withCover,
  withoutPhoto,
  withPhotoAt,
  type PhotoOwner,
} from '../../stores/photo-rules';
import { AsyncImageComponent } from '../async-image/async-image.component';

const NO_PHOTOS: readonly string[] = [];

/** The message in the form of a brew that offers a photo back; closed by this key it is gone for good. */
export const PHOTO_REMOVED = 'photo-removed';

/**
 * The photos of a form: a small picture per photo, which opens it in full
 * ("Make cover photo", "Delete photo"), and a tile to add one.
 */
@Component({
  selector: 'photo-add',
  templateUrl: './photo-add.component.html',
  styleUrls: ['./photo-add.component.scss'],
  imports: [AsyncImageComponent, TranslatePipe, IonIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.box]': 'box()' },
})
export class PhotoAddComponent<
  T extends PhotoOwner = PhotoOwner,
> implements DoCheck {
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Whose photos they are, mostly the entry of the form. The form and the parts
   * beside this field share it (the bean tab, the brew form and its graph), so the
   * photos are put on it instead of handing back a new one that the others would
   * not see.
   */
  public readonly data = model.required<T>();
  /**
   * The name typed in the form, which titles a photo opened in full; a form
   * whose entry holds the photos only passes it (the brew form does not).
   */
  public readonly name = input<string>();
  /** In a card beside the boxes of values, which gives it the room around. */
  public readonly box = input(false, { transform: booleanAttribute });
  /**
   * What the message with "Undo" stands above, asked as it comes; the footer of its page
   * by default.
   */
  public readonly foot = input(() => this.footOfPage());
  /**
   * The photos after each change made here, "Undo" too, for a form that does not
   * look at their owner itself.
   */
  public readonly changed = output<readonly string[]>();
  /** The photos shown; every change sets them again, even with the same list. */
  protected readonly attachments = linkedSignal<readonly string[]>(
    () => this.data()?.attachments ?? NO_PHOTOS,
    { equal: () => false },
  );
  protected readonly group = computed(() => {
    const count = this.attachments().length;
    return count > 0
      ? { key: 'PHOTOS_GROUP', params: { count } }
      : { key: 'PHOTOS_GROUP_NONE', params: {} };
  });
  protected readonly thumbs = computed(() => {
    const count = this.attachments().length;
    return this.attachments().map((path, index) => ({
      path,
      index,
      key: index === 0 ? 'PHOTO_THUMB_COVER' : 'PHOTO_THUMB',
      params: { index: index + 1, count },
    }));
  });
  private readonly thumbButtons =
    viewChildren<ElementRef<HTMLButtonElement>>('thumb');
  private readonly addButton =
    viewChild.required<ElementRef<HTMLButtonElement>>('add');

  constructor() {
    addIcons({ addOutline, cameraOutline, imageOutline, star });
  }

  /**
   * A form may still replace the photos of its entry itself, as the green
   * bean form does after copying the photos of a template.
   */
  public ngDoCheck(): void {
    const photos = this.data()?.attachments ?? NO_PHOTOS;
    if (photos !== this.attachments()) {
      this.attachments.set(photos);
    }
  }

  public async addImage(): Promise<void> {
    const entry = this.data();
    const paths = await this.uiImage.pickPhotos();
    if (this.destroyRef.destroyed) {
      // Nobody would see them any more.
      for (const path of paths) {
        await this.uiImage.deletePhoto(entry, path);
      }
    } else if (paths.length > 0) {
      this.add(paths);
    }
  }

  protected async open(index: number): Promise<void> {
    const photos = this.attachments();
    const path = photos[index];
    let action: PhotoAction | undefined;
    try {
      action = await this.uiImage.openPhoto(
        photos,
        index,
        this.name()?.trim() || photoTitle(this.data()),
      );
    } catch (error) {
      this.uiLog.warn('Photo could not be opened', error);
      return;
    }
    const at = this.attachments().indexOf(path);
    if (at < 0) {
      return;
    }
    if (action === 'cover') {
      this.change(withCover(this.attachments(), at));
      this.announcer.announce(this.translate.instant('COVER_PHOTO_SET'));
      this.focusAfterRender(0);
    } else if (action === 'delete') {
      await this.delete(at);
    } else {
      // WebKit does not focus a tapped button, so Ionic has nothing to give
      // the focus back to.
      this.focusAfterRender(at);
    }
  }

  /**
   * Takes the photo off at once and offers to put it back. The file of a
   * photo the stored entry shows is left to the save; the file of a photo
   * that only this form knows is deleted once "Undo" is gone.
   */
  private async delete(index: number): Promise<void> {
    const entry = this.data();
    const path = this.attachments()[index];
    const onlyHere = !entry.config.uuid || this.uiImage.wasAdded(entry, path);
    this.change(withoutPhoto(this.attachments(), index));
    if (!onlyHere) {
      this.uiImage.removePhotoOnSave(entry, path);
    }
    this.focusAfterRender(index);

    const undone = await this.uiToast.showUndoToast(
      'PHOTO_REMOVED_UNDO',
      undefined,
      {
        until: this.destroyRef,
        above: this.foot()(),
        ...(this.box() && { key: PHOTO_REMOVED, inReach: true }),
      },
    );
    if (undone && this.data() === entry) {
      this.change(withPhotoAt(this.attachments(), index, path));
      this.uiToast.announceUndone();
      return;
    }
    if (onlyHere && !entry.attachments.includes(path)) {
      await this.uiImage.deletePhoto(entry, path);
    }
  }

  private footOfPage(): HTMLElement | undefined {
    return (
      this.host.nativeElement
        .closest('.ion-page')
        ?.querySelector<HTMLElement>('ion-footer') ?? undefined
    );
  }

  private add(paths: string[]): void {
    for (const path of paths) {
      this.uiImage.photoAdded(this.data(), path);
    }
    this.change([...this.attachments(), ...paths]);
  }

  /**
   * Sets the photos of the entry. The form of a stored entry shares the list
   * with that entry, which keeps its photos as they are until the form is
   * saved: such a form gets a list of its own. A new entry keeps the list of
   * its caller.
   */
  private change(photos: string[]): void {
    const entry = this.data();
    if (entry.config.uuid) {
      entry.attachments = photos;
    } else {
      entry.attachments.splice(0, entry.attachments.length, ...photos);
    }
    this.attachments.set(entry.attachments);
    // A new list each time, as that of the entry may be the same one as before.
    this.changed.emit([...entry.attachments]);
  }

  /** Focuses photo `index`, else the one before it, else "Add Photo". */
  private focusAfterRender(index: number): void {
    afterNextRender(
      () => {
        const thumbs = this.thumbButtons();
        const target =
          thumbs[Math.min(index, thumbs.length - 1)] ?? this.addButton();
        target.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}

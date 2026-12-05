import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DoCheck,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  model,
  viewChild,
  viewChildren,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, imageOutline, star } from 'ionicons/icons';

import { Clipboard } from '@capacitor/clipboard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import type { PhotoAction } from '../../popover/photo-popover/photo-popover.component';
import { Announcer } from '../../services/a11y/announcer.service';
import { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIToast } from '../../services/uiToast';
import { withCover, withoutPhoto, withPhotoAt } from '../../stores/photo-rules';
import { AsyncImageComponent } from '../async-image/async-image.component';

export type PhotoEntry =
  Brew | Bean | GreenBean | Mill | Preparation | RoastingMachine;

const NO_PHOTOS: readonly string[] = [];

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
})
export class PhotoAddComponent implements DoCheck {
  private readonly uiImage = inject(UIImage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * The entry of the form. The form and the parts beside this field share it
   * (the bean tab, the brew form and its graph), so the photos are put on it
   * instead of handing back a new entry that the others would not see.
   */
  public readonly data = model.required<PhotoEntry>();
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
  /** Photos added here: no stored entry refers to their files yet. */
  private readonly addedPaths = new Set<string>();

  constructor() {
    addIcons({ cameraOutline, imageOutline, star });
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

  public async addBase64ImageFromClipboard(): Promise<void> {
    try {
      const currentData = await Clipboard.read();

      if (
        currentData.value === undefined ||
        currentData.value === '' ||
        currentData.value === null ||
        currentData.value.indexOf('data:image/') === -1
      ) {
        void this.uiAlert.showMessage(
          this.translate.instant('NO_IMAGE_IN_CLIPBOARD'),
        );
        return;
      }

      let ending = '.jpg';
      if (currentData.value.indexOf('data:image/png;base64,') > -1) {
        ending = '.png';
      }
      const fileName = await this.uiFileHelper.generateInternalPath(
        'photo',
        ending,
      );
      const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
        currentData.value,
        fileName,
      );
      this.add([fileUri.path]);
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
    }
  }

  public async addImage(): Promise<void> {
    const option: unknown = await this.uiImage.showOptionChooser();
    if (option === 'CLIPBOARD') {
      await this.addBase64ImageFromClipboard();
      return;
    }
    try {
      const paths: unknown[] =
        option === 'CHOOSE'
          ? await this.uiImage.choosePhoto()
          : [await this.uiImage.takePhoto()];
      if (paths.length > 0) {
        this.add(paths.map(String));
      }
    } catch (error) {
      this.uiImage.reportPhotoNotAdded(error);
    }
  }

  protected async open(index: number): Promise<void> {
    const photos = this.attachments();
    const path = photos[index];
    let action: PhotoAction | undefined;
    try {
      action = await this.uiImage.openPhoto(photos, index);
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
    const onlyHere = !entry.config.uuid || this.addedPaths.has(path);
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
        above:
          this.host.nativeElement
            .closest('.ion-page')
            ?.querySelector<HTMLElement>('ion-footer') ?? undefined,
      },
    );
    if (undone && this.data() === entry) {
      this.change(withPhotoAt(this.attachments(), index, path));
      this.uiToast.announceUndone();
      return;
    }
    if (onlyHere && !entry.attachments.includes(path)) {
      this.addedPaths.delete(path);
      try {
        await this.uiFileHelper.deleteInternalFile(path);
      } catch (error) {
        // The photo is off the entry; a file that is left over does no harm.
        this.uiLog.warn('Removed photo could not be deleted', error);
      }
    }
  }

  private add(paths: string[]): void {
    for (const path of paths) {
      this.addedPaths.add(path);
    }
    this.change([...this.attachments(), ...paths]);
  }

  /**
   * Sets the photos of the entry. The form of a stored entry shares the list
   * with that entry, which keeps its photos as they are until the form is
   * saved: such a form gets a list of its own. A new entry keeps the list of
   * its caller, who deletes the files of a cancelled form (AI import).
   */
  private change(photos: string[]): void {
    const entry = this.data();
    if (entry.config.uuid) {
      entry.attachments = photos;
    } else {
      entry.attachments.splice(0, entry.attachments.length, ...photos);
    }
    this.attachments.set(entry.attachments);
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

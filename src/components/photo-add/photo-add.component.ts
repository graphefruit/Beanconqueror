import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DoCheck,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  OnDestroy,
  OnInit,
  viewChild,
} from '@angular/core';

import { IonButton, IonIcon, IonItem } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowBackOutline,
  arrowForwardOutline,
  cameraOutline,
  trash,
} from 'ionicons/icons';

import { Clipboard } from '@capacitor/clipboard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIImage } from '../../services/uiImage';
import { UIToast } from '../../services/uiToast';
import { AsyncImageComponent } from '../async-image/async-image.component';

export type PhotoEntry =
  Brew | Bean | GreenBean | Mill | Preparation | RoastingMachine;

const NO_PHOTOS: readonly string[] = [];

/** The swiper element, as far as the photo field uses it. */
interface PhotoSlides {
  swiper: {
    update(): void;
    slideTo(index: number, speed: number, runCallbacks: boolean): void;
  };
}

@Component({
  selector: 'photo-add',
  templateUrl: './photo-add.component.html',
  styleUrls: ['./photo-add.component.scss'],
  imports: [AsyncImageComponent, TranslatePipe, IonItem, IonIcon, IonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PhotoAddComponent implements OnInit, DoCheck, OnDestroy {
  private readonly uiImage = inject(UIImage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);

  /**
   * The entry of the form. The form and the parts beside this field share it
   * (the bean tab, the brew form and its graph), so the photos are put on it
   * instead of handing back a new entry that the others would not see.
   */
  public readonly data = model.required<PhotoEntry>();
  /** A small tile "Photo" inside a card, as the redesigned forms show it. */
  public readonly tile = input(false, { transform: booleanAttribute });
  /** The photos shown; every change sets them again, even with the same list. */
  protected readonly attachments = linkedSignal<readonly string[]>(
    () => this.data()?.attachments ?? NO_PHOTOS,
    { equal: () => false },
  );
  private readonly photoSlides =
    viewChild<ElementRef<PhotoSlides>>('photoSlides');
  /** Photos added here: no stored entry refers to their files yet. */
  private readonly addedPaths = new Set<string>();
  private readonly sliderRefreshes = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    addIcons({ arrowBackOutline, arrowForwardOutline, cameraOutline, trash });
  }

  public ngOnInit() {
    // iOS Issue, update slider component
    this.later(() => this.updateSlider());
  }

  public ngOnDestroy(): void {
    this.sliderRefreshes.forEach(clearTimeout);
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

  public async deleteImage(_index: number): Promise<void> {
    const entry = this.data();
    const removed = entry.attachments[_index];
    if (removed === undefined) {
      return;
    }
    this.change((photos) => photos.splice(_index, 1));
    try {
      if (entry.config.uuid && !this.addedPaths.delete(removed)) {
        // The stored entry still shows this photo: its file has to outlive
        // a cancelled form and a save that fails.
        this.uiImage.removePhotoOnSave(entry, removed);
      } else {
        await this.uiFileHelper.deleteInternalFile(removed);
      }
      this.updateSlider();
      void this.uiToast.showInfoToast('IMAGE_DELETED');
    } catch {
      void this.uiToast.showInfoToast('IMAGE_NOT_DELETED');
    }
  }

  public sortLeft(_index: number): void {
    this.swap(_index - 1, _index);
  }

  public sortRight(_index: number): void {
    this.swap(_index + 1, _index);
  }

  public swap(index1: number, index2: number): void {
    this.change((photos) => {
      [photos[index1], photos[index2]] = [photos[index2], photos[index1]];
    });
    this.updateSlider();
    this.photoSlides()?.nativeElement.swiper.slideTo(index1, 200, false);
  }

  private add(paths: string[]): void {
    for (const path of paths) {
      this.addedPaths.add(path);
    }
    this.change((photos) => photos.push(...paths));
    this.updateSlider();
  }

  /**
   * Changes the photos of the entry. The form of a stored entry shares the
   * list with that entry, which keeps its photos as they are until the form
   * is saved: such a form gets a list of its own. A new entry keeps the list
   * of its caller, who deletes the files of a cancelled form (AI import).
   */
  private change(edit: (photos: string[]) => void): void {
    const entry = this.data();
    const photos = entry.config.uuid
      ? [...entry.attachments]
      : entry.attachments;
    edit(photos);
    entry.attachments = photos;
    this.attachments.set(photos);
  }

  private updateSlider(): void {
    if (this.photoSlides()) {
      this.later(() =>
        // The slider is gone when the last photo was deleted in the meantime.
        this.photoSlides()?.nativeElement.swiper.update(),
      );
    }
  }

  private later(refresh: () => void): void {
    const id = setTimeout(() => {
      this.sliderRefreshes.delete(id);
      refresh();
    }, 250);
    this.sliderRefreshes.add(id);
  }
}

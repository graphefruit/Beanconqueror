import { computed, inject, Service, signal } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, clipboardOutline, imageOutline } from 'ionicons/icons';

import {
  Camera,
  CameraDirection,
  CameraResultType,
  CameraSource,
} from '@capacitor/camera';
import { Clipboard } from '@capacitor/clipboard';
import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { GreenBean } from '../classes/green-bean/green-bean';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { RoastingMachine } from '../classes/roasting-machine/roasting-machine';
import { Settings } from '../classes/settings/settings';
import { Water } from '../classes/water/water';
import { NoticeSheetComponent } from '../components/notice-sheet/notice-sheet.component';
import { ActionSheetComponent } from '../components/ui/action-sheet/action-sheet.component';
import {
  PhotoAction,
  PhotoPopoverComponent,
} from '../popover/photo-popover/photo-popover.component';
import { photoTitle } from '../stores/photo-rules';
import { PHOTO_REFERENCES } from './attachmentManifest/photo-references';
import { TabletLayoutService } from './tabletLayout/tablet-layout.service';
import { ThumbnailService } from './thumbnail/thumbnail.service';
import { UIAlert } from './uiAlert';
import { UIFileHelper } from './uiFileHelper';
import { UIHelper } from './uiHelper';
import { UILog } from './uiLog';
import { UISettingsStorage } from './uiSettingsStorage';

@Service()
export class UIImage {
  private readonly platform = inject(Platform);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly translate = inject(TranslateService);
  private readonly uiAlert = inject(UIAlert);
  private readonly modalCtrl = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiLog = inject(UILog);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly photoReferences = inject(PHOTO_REFERENCES, {
    optional: true,
  });
  private readonly thumbnailService = inject(ThumbnailService, {
    optional: true,
  });

  /**
   * Photos the user took off a stored entry in its form, by entry. The
   * stored entry refers to their files until the form is saved, so they are
   * only deleted then (`deleteRemovedPhotos`), and never when it is cancelled.
   */
  private readonly removedPhotos = new WeakMap<object, string[]>();
  /**
   * Photos added in a form, by entry: until the form is saved, no stored
   * entry refers to their files (`deleteAddedPhotos`).
   */
  private readonly addedPhotos = new WeakMap<object, Set<string>>();

  public removePhotoOnSave(_entry: object, _path: string): void {
    const paths = this.removedPhotos.get(_entry) ?? [];
    paths.push(_path);
    this.removedPhotos.set(_entry, paths);
  }

  public photoAdded(_entry: object, _path: string): void {
    const paths = this.addedPhotos.get(_entry) ?? new Set<string>();
    paths.add(_path);
    this.addedPhotos.set(_entry, paths);
  }

  public wasAdded(_entry: object, _path: string): boolean {
    return this.addedPhotos.get(_entry)?.has(_path) ?? false;
  }

  /**
   * Deletes the files of the photos that were taken off `_entry` in its
   * form. Only to be called after the entry was stored without them.
   */
  public async deleteRemovedPhotos(_entry: {
    attachments: string[];
  }): Promise<void> {
    const paths = this.removedPhotos.get(_entry) ?? [];
    this.removedPhotos.delete(_entry);
    // Stored: the photos added are the entry's now.
    this.addedPhotos.delete(_entry);
    for (const path of paths) {
      // A form that reloads its entry shows the photo again.
      if (!_entry.attachments.includes(path)) {
        await this.deletePhoto(_entry, path);
      }
    }
  }

  /**
   * Deletes the files of the photos added in the form of `_entry`, once it
   * is left without saving.
   */
  public async deleteAddedPhotos(_entry: object): Promise<void> {
    for (const path of [...(this.addedPhotos.get(_entry) ?? [])]) {
      await this.deletePhoto(_entry, path);
    }
  }

  /**
   * Deletes the file of photo `_path`, which is off `_entry`, unless a
   * stored entry still refers to it, as a saved form or a copied entry may.
   * A file that cannot be deleted is left over and only logged.
   */
  public async deletePhoto(_entry: object, _path: string): Promise<void> {
    this.addedPhotos.get(_entry)?.delete(_path);
    try {
      // Without the stored entries to look at, no file is safe to delete.
      if (this.photoReferences?.isReferenced(_path) ?? true) {
        return;
      }
      await this.uiFileHelper.deleteInternalFile(_path);
      void this.thumbnailService?.deleteThumbnail(_path);
    } catch (error) {
      this.uiLog.warn('Removed photo could not be deleted', error);
    }
  }

  private getImageQuality(): number {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    return settings.image_quality;
  }

  private async saveBase64Photo(base64: string): Promise<string> {
    const fileName = await this.uiFileHelper.generateInternalPath(
      'photo',
      '.jpg',
    );
    const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
      base64,
      fileName,
    );
    // Ready before a list shows the new photo.
    void this.thumbnailService?.getThumbnailSrc(fileUri.path);
    return fileUri.path;
  }

  public async takePhoto(): Promise<string> {
    const imageData = await Camera.getPhoto({
      correctOrientation: true,
      direction: CameraDirection.Rear,
      quality: this.getImageQuality(),
      resultType: CameraResultType.Base64, // starts with 'data:image/jpeg;base64,'
      saveToGallery: false,
      source: CameraSource.Camera,
    });

    const fileUri = await this.saveBase64Photo(imageData.base64String);
    return fileUri;
  }

  /**
   * Tells the user why a photo from `takePhoto` or `choosePhoto` was not
   * added. Closing the camera or the photo picker without a photo is no
   * error: the camera plugin rejects with "User cancelled photos app" then,
   * the file picker of `choosePhoto` with "pickFiles canceled.".
   */
  public reportPhotoNotAdded(_error: unknown): void {
    const message = (_error as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string' && /cancel/i.test(message)) {
      this.uiLog.debug('Photo not added: camera or photo picker closed');
      return;
    }
    this.uiLog.warn('Photo could not be added', _error);
    // The camera plugin rejects with "User denied access to camera/photos".
    if (typeof message === 'string' && /denied/i.test(message)) {
      void NoticeSheetComponent.show(
        this.modalCtrl,
        this.tabletLayout.tablet(),
        this.translate.instant('PHOTO_ACCESS_DENIED_TITLE'),
        this.translate.instant('PHOTO_ACCESS_DENIED'),
      );
      return;
    }
    void this.uiAlert.showMessage(
      'PHOTO_COULD_NOT_BE_ADDED',
      'ERROR_OCCURED',
      undefined,
      true,
    );
  }

  public async choosePhoto(): Promise<any> {
    const promise = new Promise(async (resolve, reject) => {
      try {
        const fileurls: Array<string> = [];

        let result;
        if (this.platform.is('ios')) {
          // iOS keeps HEIC unless asked to transcode; photos are stored as .jpg.
          result = await FilePicker.pickImages({ skipTranscoding: false });
        } else {
          result = await FilePicker.pickFiles({
            types: ['image/png', 'image/jpeg', 'image/heic'],
          });
        }

        const total = result.files.length;
        await this.uiAlert.showLoadingCount(
          'WAIT.PHOTOS',
          total,
          'PLEASE_WAIT',
        );

        let done = 0;
        for await (const file of result.files) {
          try {
            let imageBase64 = '';
            if (this.platform.is('android')) {
              /**Even so we set the type above, you could choose zip...**/
              if (file.mimeType.indexOf('image') >= 0) {
                imageBase64 = await this.uiFileHelper.readFileAsBase64(
                  file.path,
                );
              }
            } else {
              imageBase64 = await this.uiFileHelper.readFileAsBase64(file.path);
            }

            if (imageBase64 !== '') {
              try {
                const newUri = await this.saveBase64Photo(imageBase64);
                fileurls.push(newUri);
              } catch (ex) {}
            }
          } catch (ex) {
            setTimeout(() => {
              this.uiAlert.hideLoadingSpinner();
            }, 50);
            reject(ex);
          }
          this.uiAlert.setLoadingCount('WAIT.PHOTOS', ++done, total);
        }
        setTimeout(() => {
          this.uiAlert.hideLoadingSpinner();
        }, 50);
        // this.__cleanupCamera();

        if (fileurls.length > 0) {
          resolve(fileurls);
        } else {
          reject('We found no file urls');
        }
      } catch (ex) {
        this.uiAlert.hideLoadingSpinner();
        // Only the picker and the spinner throw here, both with an Error.
        reject(ex as Error);
      }
    });

    return promise;
  }

  /**
   * Where the photo comes from: a sheet "Add Photo" with the camera, the
   * library and the clipboard, which closes with "×" too (undefined).
   */
  private chooseSource(): Promise<string | undefined> {
    addIcons({ cameraOutline, clipboardOutline, imageOutline });
    return ActionSheetComponent.pick(this.modalCtrl, {
      id: 'photo-source',
      title: this.translate.instant('ADD_PHOTO'),
      groups: signal([
        {
          actions: [
            { role: 'TAKE', translationKey: 'RECORD', icon: 'camera-outline' },
            { role: 'CHOOSE', translationKey: 'CHOOSE', icon: 'image-outline' },
            {
              role: 'CLIPBOARD',
              translationKey: 'CLIPBOARD',
              icon: 'clipboard-outline',
            },
          ],
        },
      ]),
      tablet: this.tabletLayout.tablet(),
    });
  }

  private readonly picking = signal<Promise<unknown> | undefined>(undefined);
  /** The camera or the library is open, or what came from it is being stored. */
  public readonly isPicking = computed(() => this.picking() !== undefined);

  /**
   * Asks for a photo from the camera, the library or the clipboard and
   * stores it; the paths of the stored photos. Tells the user why none was
   * added, except when they closed the camera or the picker; then and when
   * nothing was chosen, it resolves no paths.
   */
  public async pickPhotos(): Promise<string[]> {
    const picked = this.pick();
    this.picking.set(picked);
    try {
      return await picked;
    } finally {
      this.picking.set(undefined);
    }
  }

  /** Once whoever has asked for photos has them. */
  public async picked(): Promise<void> {
    await this.picking();
    await new Promise((resolve) => setTimeout(resolve));
  }

  private async pick(): Promise<string[]> {
    const option = await this.chooseSource();
    if (option === undefined) {
      return [];
    }
    try {
      if (option === 'CLIPBOARD') {
        return await this.photoFromClipboard();
      }
      const paths: unknown[] =
        option === 'CHOOSE'
          ? await this.choosePhoto()
          : [await this.takePhoto()];
      return paths.map(String);
    } catch (error) {
      this.reportPhotoNotAdded(error);
      return [];
    }
  }

  /**
   * Stores the image in the clipboard; its path, or none where there is no image, which
   * it tells the user.
   */
  public async photoFromClipboard(): Promise<string[]> {
    const { value } = await Clipboard.read().catch((error: unknown) => {
      // So the plugin calls an empty clipboard.
      if (/no data/i.test(String((error as Error | undefined)?.message))) {
        return { value: '' };
      }
      throw error;
    });
    if (typeof value !== 'string' || !value.includes('data:image/')) {
      void this.uiAlert.showMessage(
        this.translate.instant('NO_IMAGE_IN_CLIPBOARD'),
      );
      return [];
    }
    const ending = value.includes('data:image/png;base64,') ? '.png' : '.jpg';
    const fileName = await this.uiFileHelper.generateInternalPath(
      'photo',
      ending,
    );
    const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
      value,
      fileName,
    );
    return [fileUri.path];
  }

  /**
   * Shows the photos of an entry in full, from photo `index` on, named after
   * the entry.
   */
  public async viewPhotos(
    _data:
      Bean | GreenBean | Brew | RoastingMachine | Water | Mill | Preparation,
    index = 0,
  ): Promise<void> {
    const modal = await this.presentPhotos({
      photos: _data.attachments ?? [],
      index,
      title: photoTitle(_data),
    });
    // After Ionic has given the focus back, so the caller can move it.
    await modal.onDidDismiss();
  }

  /** Shows photo `index` of a form in full; resolves what the user chose. */
  public async openPhoto(
    photos: readonly string[],
    index: number,
    title = '',
  ): Promise<PhotoAction | undefined> {
    const modal = await this.presentPhotos({
      photos,
      index,
      title,
      single: true,
    });
    // After Ionic has given the focus back, so the form can move it.
    const { data } = await modal.onDidDismiss<{ action?: PhotoAction }>();
    return data?.action;
  }

  /** Dark in both modes, named after the entry; the focus on its name. */
  private async presentPhotos(props: {
    photos: readonly string[];
    index: number;
    title: string;
    single?: boolean;
  }): Promise<HTMLIonModalElement> {
    const modal = await this.modalCtrl.create({
      component: PhotoPopoverComponent,
      id: PhotoPopoverComponent.COMPONENT_ID,
      cssClass: 'bq-always-dark',
      componentProps: props,
      htmlAttributes: {
        'aria-label': props.title || this.translate.instant('PHOTOS'),
      },
    });
    await modal.present();
    // Who was quicker than the opening keeps the focus on the button pressed.
    if (!modal.querySelector(':focus')) {
      modal.querySelector<HTMLElement>('h1')?.focus();
    }
    return modal;
  }
}

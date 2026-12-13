import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonRow,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  addOutline,
  close,
  closeOutline,
  imagesOutline,
  trash,
  trashOutline,
} from 'ionicons/icons';

import {
  Camera,
  CameraDirection,
  CameraResultType,
  CameraSource,
} from '@capacitor/camera';
import { Clipboard } from '@capacitor/clipboard';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { UIAlert } from '../../services/uiAlert';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { AsyncImageComponent } from '../async-image/async-image.component';
import { HeaderDismissButtonComponent } from '../header/header-dismiss-button.component';
import { HeaderComponent } from '../header/header.component';

/** The swiper element, as far as the gallery uses it. */
interface GallerySlides {
  swiper?: { update(): void; slideTo(index: number): void };
}

@Component({
  selector: 'ai-import-photo-gallery',
  templateUrl: './ai-import-photo-gallery.component.html',
  styleUrls: ['./ai-import-photo-gallery.component.scss'],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    AsyncImageComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
    IonItem,
    IonLabel,
    IonToggle,
    HeaderDismissButtonComponent,
    HeaderComponent,
    IonCol,
    IonRow,
  ],
})
export class AiImportPhotoGalleryComponent {
  public static readonly COMPONENT_ID = 'ai-import-photo-gallery';

  private readonly modalCtrl = inject(ModalController);
  private readonly uiImage = inject(UIImage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly photoPaths = signal<readonly string[]>([]);
  public readonly attachPhotos = signal(false);
  public readonly maxPhotos: number = 4;

  private readonly photoSlides =
    viewChild<ElementRef<GallerySlides>>('photoSlides');

  constructor() {
    addIcons({
      add,
      addOutline,
      close,
      closeOutline,
      imagesOutline,
      trash,
      trashOutline,
    });
  }

  /**
   * Add a photo via camera or library picker.
   * Uses Camera plugin directly to ensure HEIC images are converted to JPEG.
   *
   * Error handling: User cancellations are expected behavior and silently ignored.
   * Actual errors (permission issues, storage failures) are logged for debugging.
   */
  public async addPhoto(): Promise<void> {
    if (this.photoPaths().length >= this.maxPhotos) {
      return;
    }

    try {
      const option = await this.uiImage.showOptionChooser();

      if (option === 'TAKE' || option === 'CHOOSE') {
        // Use Camera plugin for both camera and library - it handles HEIC conversion
        const source =
          option === 'TAKE' ? CameraSource.Camera : CameraSource.Photos;
        try {
          const imageData = await Camera.getPhoto({
            correctOrientation: true,
            direction: CameraDirection.Rear,
            quality: 90,
            resultType: CameraResultType.Base64,
            saveToGallery: false,
            source: source,
          });

          if (imageData?.base64String) {
            // Save to internal storage
            const fileName = await this.uiFileHelper.generateInternalPath(
              'photo',
              '.jpg',
            );
            const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
              imageData.base64String,
              fileName,
            );

            if (fileUri.path) {
              this.addPath(fileUri.path);
            }
          }
        } catch (e: any) {
          // User cancellation is expected behavior, log actual errors
          const isCancellation = this.isCancellationError(e);
          if (!isCancellation) {
            this.uiLog.error(
              `AI Import Gallery: Camera error: ${e?.message || e}`,
            );
          }
        }
      } else if (option === 'CLIPBOARD') {
        await this.addBase64ImageFromClipboard();
      }
    } catch (e: any) {
      // Option chooser dismissal - only log unexpected errors
      const isDismissal = this.isOptionChooserDismissal(e);
      if (!isDismissal) {
        this.uiLog.error(
          `AI Import Gallery: Option chooser error: ${e?.message || e}`,
        );
      }
    }
  }

  /**
   * Add an image from the device clipboard (base64-encoded).
   */
  private async addBase64ImageFromClipboard(): Promise<void> {
    const currentData = await Clipboard.read();

    if (!currentData.value || currentData.value.indexOf('data:image/') === -1) {
      this.uiAlert.showMessage(this.translate.instant('NO_IMAGE_IN_CLIPBOARD'));
      return;
    }

    const ending =
      currentData.value.indexOf('data:image/png;base64,') > -1
        ? '.png'
        : '.jpg';
    const fileName = await this.uiFileHelper.generateInternalPath(
      'photo',
      ending,
    );
    const fileUri = await this.uiFileHelper.writeInternalFileFromBase64(
      currentData.value,
      fileName,
    );

    if (fileUri.path) {
      this.addPath(fileUri.path);
    }
  }

  /**
   * Check if an error represents a user cancellation (camera/photo picker).
   */
  private isCancellationError(e: any): boolean {
    if (!e) return true; // No error is effectively a cancellation
    const message = e?.message?.toLowerCase() || '';
    const code = e?.code || '';
    return (
      message.includes('cancel') ||
      message.includes('user denied') ||
      message.includes('permission denied') ||
      code === 'USER_CANCELLED' ||
      code === 'PERMISSION_DENIED'
    );
  }

  /**
   * Check if an error represents option chooser dismissal.
   */
  private isOptionChooserDismissal(e: any): boolean {
    if (!e) return true; // No error is effectively a dismissal
    const message = e?.message?.toLowerCase() || '';
    return (
      message.includes('dismiss') ||
      message.includes('cancel') ||
      message.includes('backdrop')
    );
  }

  /**
   * Remove a photo at the given index
   */
  public async removePhoto(index: number): Promise<void> {
    const paths = this.photoPaths();
    if (index < 0 || index >= paths.length) {
      return;
    }
    const path = paths[index];
    const wasLastPhoto = paths.length === 1;
    const wasAtEnd = index === paths.length - 1;

    try {
      await this.uiFileHelper.deleteInternalFile(path);
    } catch (e) {
      // File may not exist, continue anyway
    }

    this.photoPaths.update((current) => current.filter((p) => p !== path));
    this.updateSlider();

    // Slide to appropriate photo after removal
    this.manageFocusAfterRemoval(wasLastPhoto, wasAtEnd, index);
  }

  /**
   * Start the analysis with collected photos
   */
  public startAnalysis(): void {
    this.uiLog.log(
      `AI Import Gallery: Starting analysis with ${this.photoPaths().length} photos: ${JSON.stringify(this.photoPaths())}`,
    );
    this.modalCtrl.dismiss(
      {
        photoPaths: [...this.photoPaths()],
        attachPhotos: this.attachPhotos(),
      },
      'confirm',
      AiImportPhotoGalleryComponent.COMPONENT_ID,
    );
  }

  /**
   * Cancel and clean up all photos
   */
  public async cancel(): Promise<void> {
    // Clean up all saved photos on cancel
    for (const path of this.photoPaths()) {
      try {
        await this.uiFileHelper.deleteInternalFile(path);
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    this.modalCtrl.dismiss(
      null,
      'cancel',
      AiImportPhotoGalleryComponent.COMPONENT_ID,
    );
  }

  /** Adds a stored photo and slides to it. */
  private addPath(path: string): void {
    this.photoPaths.update((current) => [...current, path]);
    this.updateSlider();
    this.later(() => {
      // Allow swiper update to complete
      this.photoSlides()?.nativeElement.swiper?.slideTo(
        this.photoPaths().length - 1,
      );
    }, 300);
  }

  /**
   * Slide to the appropriate photo after a removal
   */
  private manageFocusAfterRemoval(
    wasLastPhoto: boolean,
    wasAtEnd: boolean,
    removedIndex: number,
  ): void {
    if (wasLastPhoto) {
      return;
    }
    this.later(() => {
      const newIndex = wasAtEnd ? removedIndex - 1 : removedIndex;
      const targetIndex = Math.max(
        0,
        Math.min(newIndex, this.photoPaths().length - 1),
      );
      this.photoSlides()?.nativeElement.swiper?.slideTo(targetIndex);
    }, 300);
  }

  /**
   * Update the swiper after adding/removing photos
   */
  private updateSlider(): void {
    if (this.photoSlides()) {
      this.later(() => {
        this.photoSlides()?.nativeElement.swiper?.update();
      }, 250);
    }
  }

  /** Runs `step` after `ms`, unless the gallery is closed before. */
  private later(step: () => void, ms: number): void {
    // A file operation can outlast the gallery, and a closed view takes no more listeners.
    if (this.destroyRef.destroyed) {
      return;
    }
    const id = setTimeout(() => {
      unregister();
      step();
    }, ms);
    const unregister = this.destroyRef.onDestroy(() => clearTimeout(id));
  }
}

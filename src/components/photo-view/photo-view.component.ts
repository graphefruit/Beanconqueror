import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DoCheck,
  ElementRef,
  inject,
  model,
  signal,
  viewChildren,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { imageOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { AsyncImageComponent } from '../async-image/async-image.component';

const NO_PHOTOS: readonly string[] = [];

/**
 * The photos of a detail: a small picture per photo, which opens the
 * gallery at that photo.
 */
@Component({
  selector: 'photo-view',
  templateUrl: './photo-view.component.html',
  styleUrls: ['./photo-view.component.scss'],
  imports: [AsyncImageComponent, IonIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoViewComponent implements DoCheck {
  private readonly uiImage = inject(UIImage);
  private readonly uiLog = inject(UILog);

  /** A model, as the details bind it with `[(data)]`; the photos are only shown. */
  public readonly data = model<
    Brew | Bean | GreenBean | Mill | Preparation | undefined
  >();
  protected readonly attachments = signal(NO_PHOTOS);
  protected readonly thumbs = computed(() => {
    const photos = this.attachments();
    return photos.map((path, index) => ({
      path,
      index,
      params: { index: index + 1, count: photos.length },
    }));
  });
  private readonly thumbButtons =
    viewChildren<ElementRef<HTMLButtonElement>>('thumb');

  constructor() {
    addIcons({ imageOutline });
  }

  /**
   * The details refill the same object after an edit (initializeByObject), so the input does not
   * change; the photos are compared on every check of the details instead.
   */
  public ngDoCheck(): void {
    this.attachments.set(this.data()?.attachments ?? NO_PHOTOS);
  }

  protected async open(index: number): Promise<void> {
    const entry = this.data();
    if (!entry) {
      return;
    }
    try {
      await this.uiImage.viewPhotos(entry, index);
    } catch (error) {
      this.uiLog.warn('Photos could not be shown', error);
    }
    // WebKit does not focus a tapped button, so Ionic has nothing to give
    // the focus back to.
    this.thumbButtons()[index]?.nativeElement.focus();
  }
}

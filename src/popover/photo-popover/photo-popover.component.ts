import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  input,
  linkedSignal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  imageOutline,
  star,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import type { SwiperContainer } from 'swiper/element/bundle';

import { appTextScale } from '../../classes/angular/text-scale';
import { AsyncImageComponent } from '../../components/async-image/async-image.component';
import { largeTextOf } from '../../components/ui/cell-grid/large-text';
import { Announcer } from '../../services/a11y/announcer.service';
import { appText } from '../../services/i18n/app-language';
import { photoAlt, photoLoaded, photoStep } from '../../stores/photo-rules';

/** What the user chose for a photo of a form. */
export type PhotoAction = 'cover' | 'delete';

const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
};

/**
 * The photos of an entry in full, dark in both modes: the name of the entry
 * on top, the photo, and "‹ Photo 2 of 3 ›" below it, so the photos can be
 * gone through without swiping. Swiping changes the photo, a double tap and
 * two fingers zoom; only the photo shown and its neighbours are loaded.
 * `single` shows photo `index` of a form alone, with what can be done to it.
 */
@Component({
  selector: 'photo-popover',
  templateUrl: './photo-popover.component.html',
  styleUrls: ['./photo-popover.component.scss'],
  imports: [
    AsyncImageComponent,
    NgTemplateOutlet,
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonToolbar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '(keydown)': 'key($event)' },
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PhotoPopoverComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modalController = inject(ModalController);
  private readonly announcer = inject(Announcer);
  private readonly t = appText();
  private readonly swiper = viewChild<ElementRef<SwiperContainer>>('swiper');
  private readonly images = viewChildren(AsyncImageComponent);

  public static COMPONENT_ID = 'photo-popover';

  // Set by UIImage.viewPhotos and UIImage.openPhoto through componentProps.
  public readonly photos = input<readonly string[]>([]);
  /** The photo shown first. */
  public readonly index = input(0);
  /** The name of the entry. */
  public readonly title = input('');
  /** One photo of a form, which can be made the cover photo or deleted. */
  public readonly single = input(false);

  protected readonly active = linkedSignal(() => this.index());
  protected readonly heading = computed(() => this.title() || this.t('PHOTOS'));
  private readonly missing = computed(
    () =>
      new Set(
        this.images()
          .filter((image) => image.missing())
          .map((image) => image.filePath()),
      ),
  );
  protected readonly slides = computed(() => {
    const photos = this.photos();
    const missing = this.missing();
    return photos.map((path, index) => {
      const gone = missing.has(path);
      const alt = photoAlt(this.title(), index, photos.length, gone);
      return {
        path,
        index,
        gone,
        alt: this.t(alt.key, alt.params),
        near: photoLoaded(index, this.active()),
        shown: index === this.active(),
      };
    });
  });
  /** The slide of a form's photo, alone. */
  protected readonly slide = computed(() => this.slides()[this.index()]);
  protected readonly position = computed(() =>
    this.t('PHOTO_OF', {
      index: this.active() + 1,
      count: this.photos().length,
    }),
  );
  private readonly textScale = appTextScale();
  /**
   * At large text (200 %, on a small phone from 130 %) the name takes a row
   * of its own and the placeholder leaves out its symbol, so the way to
   * delete the photo stays in sight.
   */
  protected readonly large = largeTextOf(() => this.host.nativeElement);
  /** At 200 % text on a small phone the position takes a line of its own above the arrows. */
  protected readonly stackedBar = computed(() => this.textScale() >= 1.75);
  protected readonly atStart = computed(() => this.active() === 0);
  protected readonly atEnd = computed(
    () => this.active() >= this.photos().length - 1,
  );

  constructor() {
    addIcons({
      chevronBackOutline,
      chevronForwardOutline,
      closeOutline,
      imageOutline,
      star,
    });
    afterRenderEffect(() => {
      const element = this.swiper()?.nativeElement;
      if (element && !element.swiper) {
        // Its own names ("slide 1 / 3") and dots would speak English beside
        // the bar; the bar and the names of the photos say it instead.
        Object.assign(element, {
          initialSlide: this.index(),
          zoom: { maxRatio: 3 },
          a11y: { enabled: false },
          keyboard: { enabled: false },
        });
        element.initialize?.();
      }
    });
  }

  /** Previous and next photo; at both ends the button stays where it is. */
  protected step(delta: number): void {
    const next = photoStep(this.active(), this.photos().length, delta);
    if (next === this.active()) {
      return;
    }
    const swiper = this.swiper()?.nativeElement.swiper;
    if (swiper) {
      swiper.slideTo(next);
    } else {
      this.show(next);
    }
  }

  /** A swipe or a step moved Swiper on. */
  protected changed(): void {
    const index = this.swiper()?.nativeElement.swiper?.activeIndex;
    if (index !== undefined && index !== this.active()) {
      this.show(index);
    }
  }

  /** The arrow keys go through the photos, wherever the focus is. */
  protected key(event: KeyboardEvent): void {
    const delta = STEPS[event.key];
    if (delta === undefined || this.single() || this.photos().length < 2) {
      return;
    }
    event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget as Element).direction;
    this.step(rtl === 'rtl' ? -delta : delta);
  }

  public dismiss(action?: PhotoAction): void {
    void this.modalController.dismiss(
      action ? { dismissed: true, action } : { dismissed: true },
      undefined,
      PhotoPopoverComponent.COMPONENT_ID,
    );
  }

  private show(index: number): void {
    this.active.set(index);
    const gone = this.slides()[index]?.gone ?? false;
    this.announcer.announce(
      this.t(gone ? 'PHOTO_OF_MISSING' : 'PHOTO_OF', {
        index: index + 1,
        count: this.photos().length,
      }),
    );
  }
}

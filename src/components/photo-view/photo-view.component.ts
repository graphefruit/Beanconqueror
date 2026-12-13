import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  DoCheck,
  ElementRef,
  inject,
  model,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { GreenBean } from '../../classes/green-bean/green-bean';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { AsyncImageComponent } from '../async-image/async-image.component';

const NO_PHOTOS: readonly string[] = [];

/** A swiper element; `swiper` is set once the element has started. */
interface SwiperElement extends HTMLElement {
  swiper?: { update(): void };
}

@Component({
  selector: 'photo-view',
  templateUrl: './photo-view.component.html',
  styleUrls: ['./photo-view.component.scss'],
  imports: [AsyncImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PhotoViewComponent implements OnInit, DoCheck {
  /** A model, as the details bind it with `[(data)]`; the photos are only shown. */
  public readonly data = model<
    Brew | Bean | GreenBean | Mill | Preparation | undefined
  >();
  protected readonly attachments = signal(NO_PHOTOS);
  private readonly photoSlides =
    viewChild<ElementRef<SwiperElement>>('photoSlides');
  private readonly destroyRef = inject(DestroyRef);

  /**
   * The details refill the same object after an edit (initializeByObject), so the input does not
   * change; the photos are compared on every check of the details instead.
   */
  public ngDoCheck(): void {
    this.attachments.set(this.data()?.attachments ?? NO_PHOTOS);
  }

  public ngOnInit(): void {
    // iOS lays the slider out wrongly until it is updated after the start.
    const update = setTimeout(
      () => this.photoSlides()?.nativeElement.swiper?.update(),
      500,
    );
    this.destroyRef.onDestroy(() => clearTimeout(update));
  }
}

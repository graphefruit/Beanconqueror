import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { AsyncImageComponent } from '../../async-image/async-image.component';
import { Drawing, drawingOf } from './drawn-areas';

/**
 * The picture of an entry in a list: a sand tile of 40 with the
 * drawing (`icon`), a picture of the app (`image`) shown whole over it, and
 * the photo (`photo`) filling it when there is one.
 * The drawing lies below the photo, so it shows while the photo loads or
 * when it cannot be read. The tile is the same in both modes; the name of
 * the row says what it shows, so screen readers skip it.
 *
 * With a `size`, or where it is to `fill` its place, every drawing looks equally large,
 * however much of its square it takes, a pale one has a quiet edge, and any other sign
 * keeps its measure.
 */
@Component({
  selector: 'app-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, AsyncImageComponent],
  styleUrl: './thumb.component.scss',
  host: {
    'aria-hidden': 'true',
    '[class.fitted]': 'fitted()',
    '[class.fill]': 'fill()',
    '[attr.data-size]': 'size()',
    '[attr.data-roast]': 'stage()',
  },
  template: `
    <ion-icon
      [name]="icon()"
      [class.covered]="imageLoaded()"
      [class.outline]="isOutline()"
      [class.drawing]="drawnIcon() !== null"
      [class.pale]="drawnIcon()?.isPale"
      [style]="drawnIcon()?.place"
    />
    @if (image(); as src) {
      <img
        class="cover"
        alt=""
        [class.drawing]="drawnImage() !== null"
        [class.pale]="drawnImage()?.isPale"
        [style]="drawnImage()?.place"
        [src]="src"
        (load)="imageLoaded.set(true)"
      />
    }
    @if (photo(); as path) {
      <async-image class="cover" [filePath]="path" thumbnail />
    }
  `,
})
export class ThumbComponent {
  /** Name of the drawing, a registered icon. */
  public readonly icon = input.required<string>();
  /** A picture that comes with the app, e.g. of a water profile. */
  public readonly image = input<string | undefined>(undefined);
  /** Path of the first photo of the entry. */
  public readonly photo = input<string | undefined>(undefined);
  /** 40, 48 in a row, 76 in the head of a page, 84 at the edge of a card. */
  public readonly size = input<'small' | 'row' | 'head' | 'edge' | null>(null);
  /** As large as its place, which rounds its corners, e.g. in a strip of pictures. */
  public readonly fill = input(false, { transform: booleanAttribute });
  /** The degree of roast of a bean, 1 to 5, which colours the tile; 0 for none. */
  public readonly roast = input(0);

  protected readonly fitted = computed(
    () => this.fill() || this.size() !== null,
  );
  protected readonly stage = computed(() =>
    this.roast() > 0 ? Math.min(5, Math.ceil(this.roast())) : null,
  );
  protected readonly isOutline = computed(() => !drawingOf(this.icon()));
  protected readonly drawnIcon = computed(() => this.drawn(this.icon()));
  protected readonly drawnImage = computed(() =>
    this.drawn(this.image() ?? ''),
  );

  // A picture of the app may be cut out, as the photo of a machine: the
  // drawing would show through it once it is there.
  protected readonly imageLoaded = linkedSignal({
    source: this.image,
    computation: () => false,
  });

  private drawn(picture: string): Drawing | null {
    return this.fitted() ? drawingOf(picture) : null;
  }
}

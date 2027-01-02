import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { AsyncImageComponent } from '../../async-image/async-image.component';
import { drawingOf } from './drawn-areas';

/**
 * The picture of an entry: a sand tile with the drawing (`icon`), a picture of
 * the app (`image`) shown whole over it, and the photo (`photo`) filling it when
 * there is one. The drawing lies below the photo, so it shows while the photo
 * loads; `image` is loaded in place of a photo that cannot be shown. The tile is the same in both modes; the name
 * beside it says what it shows, so screen readers skip it.
 *
 * Every drawing looks equally large, however much of its square it takes, a pale
 * one has a quiet edge, a see-through one a finer one, and any other sign keeps its measure.
 */
@Component({
  selector: 'app-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, AsyncImageComponent],
  styleUrl: './thumb.component.scss',
  host: {
    'aria-hidden': 'true',
    '[class.fill]': 'fill()',
    '[class.drawn]': 'isDrawn()',
    '[class.frozen]': 'frozen()',
    '[attr.data-size]': 'fill() ? null : size()',
    '[attr.data-roast]': 'stage()',
  },
  template: `
    <ion-icon
      [name]="icon()"
      [class.covered]="imageLoaded()"
      [class.drawing]="drawnIcon() !== null"
      [class.edged]="drawnIcon()?.needsEdge"
      [class.glass]="drawnIcon()?.isGlass"
      [style]="drawnIcon()?.place"
    />
    @if (imageShown(); as src) {
      <img
        class="cover"
        alt=""
        [attr.loading]="lazy() ? 'lazy' : null"
        [class.drawing]="drawnImage() !== null"
        [class.edged]="drawnImage()?.needsEdge"
        [class.glass]="drawnImage()?.isGlass"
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
  /**
   * 40, 48 in a row, 76 in the head of a page (a drawing 96) and always in that of a
   * form, 84 at the edge of a card, which sets the measures there (`app-list-row leadFill`).
   */
  public readonly size = input<'small' | 'row' | 'head' | 'form' | 'edge'>(
    'small',
  );
  /** As large as its place, which rounds its corners, e.g. in a strip of pictures. */
  public readonly fill = input(false, { transform: booleanAttribute });
  /** Among many pictures: `image` is loaded once it comes near the screen. */
  public readonly lazy = input(false, { transform: booleanAttribute });
  /** The degree of roast of a bean, 1 to 5, which colours the tile; 0 for none. */
  public readonly roast = input(0);
  /** A frozen bean: its sign on the tile of ice. */
  public readonly frozen = input(false, { transform: booleanAttribute });

  private readonly photoShown = viewChild(AsyncImageComponent);
  /** With a photo only once that has turned out to be missing. */
  protected readonly imageShown = computed(() =>
    this.photo() && !this.photoShown()?.missing() ? undefined : this.image(),
  );

  protected readonly stage = computed(() =>
    this.roast() > 0 ? Math.min(5, Math.ceil(this.roast())) : null,
  );
  protected readonly drawnIcon = computed(() => drawingOf(this.icon()));
  protected readonly drawnImage = computed(() =>
    drawingOf(this.imageShown() ?? ''),
  );
  /** What is seen is a drawing, no photo and no picture of a pack. */
  protected readonly isDrawn = computed(
    () =>
      !this.photo() &&
      (this.image() ? this.drawnImage() : this.drawnIcon()) !== null,
  );

  // A picture of the app may be cut out, as the photo of a machine: the
  // drawing would show through it once it is there.
  protected readonly imageLoaded = linkedSignal({
    source: this.imageShown,
    computation: () => false,
  });
}

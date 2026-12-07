import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { AsyncImageComponent } from '../../async-image/async-image.component';

/**
 * The picture of an entry in a list (V5 T10): a sand tile of 40 with the
 * drawing (`icon`), and the photo (`photo`) filling it when there is one.
 * The drawing lies below the photo, so it shows while the photo loads or
 * when it cannot be read. The tile is the same in both modes; the name of
 * the row says what it shows, so screen readers skip it.
 */
@Component({
  selector: 'app-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, AsyncImageComponent],
  styleUrl: './thumb.component.scss',
  host: { 'aria-hidden': 'true' },
  template: `
    <ion-icon [name]="icon()" />
    @if (image(); as src) {
      <img class="cover" alt="" [src]="src" />
    }
    @if (photo(); as path) {
      <async-image class="cover" [filePath]="path" />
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
}

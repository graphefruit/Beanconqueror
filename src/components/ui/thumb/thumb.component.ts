import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { AsyncImageComponent } from '../../async-image/async-image.component';

/**
 * The picture of an entry in a list (V5 T10): a sand tile of 40 with the
 * drawing (`icon`), a picture of the app (`image`) shown whole over it, and
 * the photo (`photo`) filling it when there is one.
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
    <ion-icon [name]="icon()" [class.covered]="imageLoaded()" />
    @if (image(); as src) {
      <img class="cover" alt="" [src]="src" (load)="imageLoaded.set(true)" />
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

  // A picture of the app may be cut out, as the photo of a machine: the
  // drawing would show through it once it is there.
  protected readonly imageLoaded = linkedSignal({
    source: this.image,
    computation: () => false,
  });
}

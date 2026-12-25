import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  untracked,
  viewChildren,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import type { BrewReading } from '../../../../brew-session/brew-session';
import { appLanguage } from '../../../../services/i18n/app-language';
import { oncePerFrame } from './frame-writer';
import type { ReadingFacts, ReadingPlace } from './reading-place';
import { ReadingComponent } from './reading.component';

/**
 * Up to four values of a brew side by side, as they are measured: small on a card, where each
 * leads to its device, `large` on the plate of a running brew. There is a place for each value
 * and not for each device, as one can send two of them.
 *
 * Whoever shows it hands over each reading with write(), which passes every signal: nothing is
 * rendered for it, and only the text of a number that is another one now changes in the page.
 */
@Component({
  selector: 'app-readings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, ReadingComponent],
  host: {
    '[class.large]': 'large()',
    '[class.one]': 'places().length === 1',
    '[class.three]': 'places().length === 3',
    '[class.four]': 'places().length === 4',
  },
  templateUrl: './readings.component.html',
  styleUrls: ['./readings.component.scss', './readings-large.scss'],
})
export class ReadingsComponent {
  public readonly places = input.required<readonly ReadingPlace[]>();
  public readonly facts = input<ReadingFacts>({});
  public readonly large = input(false, { transform: booleanAttribute });
  /** A brew runs, see ReadingComponent. */
  public readonly running = input(false);
  /** A place with a `tap` was tapped. */
  public readonly tapped = output<ReadingPlace>();

  private readonly language = appLanguage();
  private readonly shown = viewChildren(ReadingComponent);
  private reading: BrewReading = { seconds: 0 };
  private readonly showSoon = oncePerFrame(
    () => this.show(this.reading),
    inject(DestroyRef),
  );

  constructor() {
    addIcons({ chevronForwardOutline });
    // New places are empty, or what the numbers follow from is another one.
    afterRenderEffect(() => {
      this.shown();
      this.places();
      this.facts();
      this.language();
      untracked(() => this.show(this.reading));
    });
  }

  /** Goes into the page with the next frame, unless a newer one has come by then. */
  public write(reading: BrewReading): void {
    this.reading = reading;
    this.showSoon();
  }

  /** The same at once, for a place that waits for the frame itself. */
  public show(reading: BrewReading): void {
    this.reading = reading;
    for (const shown of this.shown()) {
      shown.show(reading, this.facts());
    }
  }
}

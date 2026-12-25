import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  chevronForwardOutline,
  expandOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import type {
  BrewSession,
  BrewState,
} from '../../../../brew-session/brew-session';
import { devicePlaces } from '../../../../components/brews/live/readings/device-places';
import { ReadingsComponent } from '../../../../components/brews/live/readings/readings.component';
import { NoteLineComponent } from '../../../../components/brews/note-line/note-line.component';
import { appText } from '../../../../services/i18n/app-language';
import { CARD_HEADS } from '../../../../stores/brews/brew-card-heads';
import type { ChosenReference } from '../../../../stores/brews/brew-entry';
import type { ReadingCell } from '../../../../stores/brews/device-line-rules';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import { isWeightIgnored } from '../../../../stores/brews/live-view-rules';
import type { Told } from '../told';
import { warningLine, type WarningLine } from './warning-lines';

/**
 * What the devices send, each value a key to its device, and what is wrong with them. Before
 * the shot also the curve to brew against and the way into the live view.
 *
 * It follows the readings itself, as they must not pass through a signal, and rests while it
 * is `covered`.
 */
@Component({
  selector: 'app-measuring-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NoteLineComponent, ReadingsComponent, TranslatePipe],
  templateUrl: './measuring-card.component.html',
  styleUrl: './measuring-card.component.scss',
})
export class MeasuringCardComponent {
  public readonly cells = input.required<readonly ReadingCell[]>();
  /** What tells the values apart, see cellsNamedBy(). */
  public readonly names = input<'device' | 'value'>('device');
  public readonly readings = input.required<BrewSession['readings']>();
  /** A silent scale and a sensor that is missing can come together. */
  public readonly warnings = input<readonly DeviceWarning[]>([]);
  public readonly reference = input<ChosenReference>();
  public readonly state = input<BrewState>({ phase: 'before' });
  /** The machine sends nothing in the shot to come, its curve is taken over afterwards. */
  public readonly importsCurve = input(false, { transform: booleanAttribute });
  /** The live view lies over the form: nobody sees what is written here. */
  public readonly covered = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  private readonly text = appText();
  private readonly values = viewChild(ReadingsComponent);

  protected readonly title = CARD_HEADS.measuring.title;
  protected readonly places = computed(() =>
    devicePlaces(
      this.cells(),
      { names: this.names(), isWarned: this.warnings().length > 0 },
      this.text,
    ),
  );
  /** While the scale is ignored the last weight taken stands here, as on the plate. */
  protected readonly facts = computed(() => ({
    weightIgnored: isWeightIgnored(this.state()),
  }));
  protected readonly lines = computed(() => this.warnings().map(warningLine));
  /** A live view of devices that are all away would be empty. */
  protected readonly leadsOn = computed(
    () =>
      this.importsCurve() ||
      (this.state().phase === 'before' &&
        this.cells().some(({ away }) => !away)),
  );
  protected readonly referenceText = computed(() => {
    const reference = this.reference();
    if (!reference) {
      return this.text('CHOOSE_REFERENCE_GRAPH');
    }
    return 'name' in reference
      ? `${this.text('GRAPH_VALUES_REFERENCE')} · ${reference.name}`
      : this.text('GRAPH_REFERENCE_CURVE');
  });

  constructor() {
    addIcons({ analyticsOutline, chevronForwardOutline, expandOutline });
    effect((onCleanup) => {
      const values = this.values();
      const readings = this.readings();
      if (values && !this.covered()) {
        values.write(untracked(readings.latest));
        const following = readings.changes$.subscribe((reading) =>
          values.write(reading),
        );
        onCleanup(() => following.unsubscribe());
      }
    });
  }

  protected help({ tells }: WarningLine): void {
    tells.forEach((told) => this.told.emit(told));
  }
}

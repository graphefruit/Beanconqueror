import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import type { BrewSession } from '../../../../brew-session/brew-session';
import { devicePlaces } from '../../../../components/brews/live/readings/device-places';
import { ReadingsComponent } from '../../../../components/brews/live/readings/readings.component';
import { appText } from '../../../../services/i18n/app-language';
import type { ChosenReference } from '../../../../stores/brews/brew-entry';
import type { ReadingCell } from '../../../../stores/brews/device-line-rules';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import type { Told } from '../told';

/** What the devices send, what is wrong with them, and the curve to brew against. */
@Component({
  selector: 'app-measuring-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadingsComponent],
  template: `
    <app-readings [places]="places()" />
    @for (warning of warnings(); track warning.text) {
      <p>{{ warning.text }} {{ warning.more }}</p>
    }
    <button type="button" (click)="told.emit({ do: 'live' })">Live</button>
  `,
})
export class MeasuringCardComponent {
  public readonly cells = input.required<readonly ReadingCell[]>();
  /** What tells the values apart, see cellsNamedBy(). */
  public readonly names = input<'device' | 'value'>('device');
  public readonly readings = input.required<BrewSession['readings']>();
  /** A silent scale and a sensor that is missing can come together. */
  public readonly warnings = input<readonly DeviceWarning[]>([]);
  public readonly reference = input<ChosenReference>();
  public readonly told = output<Told>();

  private readonly text = appText();
  protected readonly places = computed(() =>
    devicePlaces(
      this.cells(),
      { names: this.names(), isWarned: this.warnings().length > 0 },
      this.text,
    ),
  );
}

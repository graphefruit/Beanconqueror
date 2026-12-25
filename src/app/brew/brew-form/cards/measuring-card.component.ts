import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BrewSession } from '../../../../brew-session/brew-session';
import { ReadingsComponent } from '../../../../components/brews/live/readings/readings.component';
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
    <app-readings [cells]="cells()" [names]="names()" />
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
}

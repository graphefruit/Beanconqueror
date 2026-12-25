import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type {
  BrewReading,
  BrewState,
} from '../../../../brew-session/brew-session';
import type { ClockTime } from '../../../../brew-session/rules/timer-status';
import type {
  BrewTarget,
  LivePlate,
} from '../../../../stores/brews/live-view-rules';

/** Weight and time as large as they go, the way to the target, and the smaller values below. */
@Component({
  selector: 'app-live-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ layout().main }} {{ target()?.grams }} {{ state().phase }}`,
})
export class LivePlateComponent {
  public readonly layout = input.required<LivePlate>();
  public readonly target = input<BrewTarget | null>(null);
  /** Grams, for the ratio; undefined for a brew without a dose. */
  public readonly dose = input<number>();
  /** Who sends the values, by the name in LivePlate. */
  public readonly names = input<Readonly<Record<string, string>>>({});
  public readonly state = input.required<BrewState>();

  /** Straight into the text of what has changed, once per frame. */
  public write(_reading: BrewReading): void {
    // Nothing is written yet.
  }

  public writeTime(_time: ClockTime): void {
    // Nothing is written yet.
  }
}

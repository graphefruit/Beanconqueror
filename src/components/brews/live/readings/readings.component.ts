import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { BrewReading } from '../../../../brew-session/brew-session';
import type { ReadingCell } from '../../../../stores/brews/device-line-rules';

/** Up to four values as the devices send them, in the form, the live view and the barista mode. */
@Component({
  selector: 'app-readings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (cell of cells(); track cell.value) {
      <p>{{ cell.name }}: {{ cell.state }}</p>
    }
  `,
})
export class ReadingsComponent {
  public readonly cells = input.required<readonly ReadingCell[]>();
  /** What tells them apart, see cellsNamedBy(). */
  public readonly names = input<'device' | 'value'>('device');
  public readonly large = input(false, { transform: booleanAttribute });
  /** A value was tapped, which leads to its device. */
  public readonly pressed = output<ReadingCell>();

  /** Straight into the text of what has changed, once per frame. */
  public write(_reading: BrewReading): void {
    // Nothing is written yet.
  }
}

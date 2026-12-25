import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { DeviceLine } from '../../../stores/brews/device-line-rules';
import type { BrewDevice } from '../../../stores/brews/device-standing-rules';
import type { DeviceKey } from '../../../stores/brews/device-text';

/** What was tapped at the end of a row. */
export interface PressedDevice {
  readonly device: BrewDevice;
  readonly press: DeviceKey['press'];
}

/** A row for each device: what it reads, how it stands, and why it does not count. */
@Component({
  selector: 'app-devices-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (line of devices(); track line.name) {
      <p>{{ line.name }}: {{ line.state }} {{ line.reason }}</p>
    }
  `,
})
export class DevicesSheetComponent {
  public readonly devices = input.required<readonly DeviceLine[]>();
  /** One of two cups stands on the scale; undefined where nobody is asked. */
  public readonly cups = input<boolean>();
  public readonly pressed = output<PressedDevice>();
  public readonly cupsChanged = output<boolean>();
}

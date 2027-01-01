import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { MACHINE_TYPE_KEYS } from '../../../app/profile/devices/devices';
import type {
  MeasureSources,
  SourceDevice,
  UnusedReason,
} from '../../../brew-session/rules/measure-sources';
import type { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { DeviceState } from '../../../stores/devices/device-state';

/** What each device beside a machine measures; that a machine is not followed is said of no value. */
const VALUE_KEYS: Readonly<Record<SourceDevice, string>> = {
  machine: '',
  scale: 'BREW_FLOW_WEIGHT',
  pressureSensor: 'BREW_PRESSURE_FLOW',
  thermometer: 'BREW_TEMPERATURE_REALTIME',
};

const REASON_KEYS: Readonly<Record<UnusedReason, string>> = {
  machineMeasures: 'BREW_DEVICE_UNUSED.FROM_MACHINE',
  espressoOnly: 'BREW_DEVICE_UNUSED.ESPRESSO_ONLY',
  afterStart: 'BREW_DEVICE_UNUSED.FROM_NEXT_BREW',
  readAtStart: 'BREW_DEVICE_UNUSED.READ_AT_START',
  notBeside: 'BREW_DEVICE_UNUSED.NO_THERMOMETER',
};

/**
 * The connected devices that a brew takes nothing from, each with the reason: a
 * line below its name says where the value comes from, or when it counts. One
 * device can stand there twice, once for each value that it would measure.
 */
@Component({
  selector: 'brew-unused-devices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @for (row of rows(); track row.device) {
      <p>
        <span class="name">{{
          row.device === 'machine' ? (row.name | translate) : row.name
        }}</span>
        <span class="reason">{{
          row.reason
            | translate
              : {
                  value: (row.value | translate),
                  machine: (measuredBy() | translate),
                }
        }}</span>
      </p>
    }
  `,
  styles: `
    /* As the row of the scale above: in line with the text of the fields around it. */
    p {
      display: flex;
      flex-direction: column;
      gap: var(--bq-text-gap);
      margin: 0;
      padding: var(--bq-space-2) var(--bq-space-4);
    }

    .name {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
      overflow-wrap: break-word;
    }

    .reason {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: break-word;
    }
  `,
})
export class BrewUnusedDevicesComponent {
  public readonly sources = input.required<MeasureSources>();
  /** The machine that is connected now, which a running brew may not follow. */
  public readonly machine = input<PreparationDeviceType>();

  private readonly deviceState = inject(DeviceState);

  /** The machine that measures in place of the devices beside it. */
  protected readonly measuredBy = computed(
    () => MACHINE_TYPE_KEYS[this.sources().machine] ?? '',
  );

  protected readonly rows = computed(() => {
    const names: Readonly<Record<SourceDevice, string | undefined>> = {
      machine: MACHINE_TYPE_KEYS[this.machine()],
      scale: this.deviceState.scale()?.device_name,
      pressureSensor: this.deviceState.pressureDevice()?.device_name,
      thermometer: this.deviceState.temperatureDevice()?.device_name,
    };
    return this.sources()
      .unused.map(({ device, why }) => ({
        device,
        name: names[device],
        value: VALUE_KEYS[device],
        reason: REASON_KEYS[why],
      }))
      .filter(({ name }) => name);
  });
}

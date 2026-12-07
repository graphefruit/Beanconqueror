import { inject, Service } from '@angular/core';

import { Settings } from '../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { IScaleSetup } from '../interfaces/settings/iScaleSetup';
import { DeviceState } from '../stores/devices/device-state';
import {
  differentRoles,
  readSetups,
  scaleFor,
  scaleForBeanWeighing,
  scaleTypeOf,
  setupOf,
} from '../stores/settings/scale-role-rules';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UILog } from './uiLog';
import { UISettingsStorage } from './uiSettingsStorage';

/**
 * Connects the scale that fits, on demand, once two scales are set up by
 * brewing style: on opening a brew and on every change of its method, for
 * the barista mode and for weighing beans. With one scale it does nothing:
 * that scale stays connected as before. Errors end as the state "not found"
 * of the search (DeviceState.scaleSearch), never as an exception.
 */
@Service()
export class ScaleSwitch {
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly deviceState = inject(DeviceState);
  // Read when needed, not as a store signal: the legacy brew and bean forms inject this.
  private readonly uiSettings = inject(UISettingsStorage);
  private readonly uiLog = inject(UILog);

  private settings(): Settings | undefined {
    return this.uiSettings.getSettings();
  }

  public setups(): IScaleSetup[] {
    const settings = this.settings();
    return settings ? readSetups(settings) : [];
  }

  public twoScales(): boolean {
    return differentRoles(this.setups());
  }

  /**
   * Connects the scale of `style` (undefined: the scale for everything).
   * `again`: also when that scale was just looked for in vain, as when a
   * brew opens; a change of the method within the brew does not search a
   * scale again that was not found.
   */
  public follow(style: PREPARATION_STYLE_TYPE | undefined, again: boolean) {
    if (!this.twoScales()) {
      return;
    }
    const setup = scaleFor(style, this.setups());
    if (!setup) {
      return;
    }
    const search = this.deviceState.scaleSearch();
    const same = search && search.id.toLowerCase() === setup.id.toLowerCase();
    if (
      same &&
      (search.state === 'searching' || (!again && search.state === 'not-found'))
    ) {
      return;
    }
    this.connect(setup.id);
  }

  /** Beans are weighed on the connected scale, else the one for everything, else the one used last. */
  public forBeans(): void {
    if (!this.twoScales() || this.bluetooth.getScale()) {
      return;
    }
    const setup = scaleForBeanWeighing(
      this.setups(),
      '',
      this.settings()?.scale_id ?? '',
    );
    if (setup && this.deviceState.scaleSearch()?.state !== 'searching') {
      this.connect(setup.id);
    }
  }

  /** "Try again" after a scale was not found. */
  public retry(): void {
    const search = this.deviceState.scaleSearch();
    if (search) {
      this.connect(search.id);
    }
  }

  /** The other scale for this brew only; the setups stay. */
  public useOther(): void {
    const other = this.other();
    if (other) {
      this.connect(other);
    }
  }

  /** The id of the scale set up besides the one looked for; '' for none. */
  public other(): string {
    const search = this.deviceState.scaleSearch();
    const setups = this.setups();
    if (!search || !setupOf(setups, search.id)) {
      return '';
    }
    return (
      setups.find((setup) => setup.id.toLowerCase() !== search.id.toLowerCase())
        ?.id ?? ''
    );
  }

  private connect(id: string): void {
    const settings = this.settings();
    const type = settings
      ? (scaleTypeOf(settings, id) ?? settings.scale_type)
      : null;
    this.bluetooth.connectScale(id, type).catch((error: unknown) => {
      this.uiLog.error('Scale could not be connected', error);
      this.deviceState.setScaleSearch({ id, state: 'not-found' });
    });
  }
}

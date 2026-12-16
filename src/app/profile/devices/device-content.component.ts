import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { DEVICE_KIND_TITLE, DevicePage } from './devices';
import { KnownDevicesAllComponent } from './known-devices-all.component';
import { LiveGraphSettingsComponent } from './live-graph-settings.component';
import { PressureDeviceComponent } from './pressure-device.component';
import { RefractometerDeviceComponent } from './refractometer-device.component';
import { ScaleDeviceComponent } from './scale-device.component';
import { ScaleSetupComponent } from './scale-setup.component';
import { TemperatureDeviceComponent } from './temperature-device.component';

/** The title of each page below the devices group, a translation key. */
export const DEVICE_PAGE_TITLES: Readonly<Record<DevicePage, string>> = {
  waage: DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  'waage-1': DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  'waage-2': DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  drucksensor: DEVICE_KIND_TITLE[BluetoothTypes.PRESSURE],
  thermometer: DEVICE_KIND_TITLE[BluetoothTypes.TEMPERATURE],
  refraktometer: DEVICE_KIND_TITLE[BluetoothTypes.TDS],
  'bekannte-geraete': 'DEVICES.KNOWN',
  'live-graph': 'DEVICES.LIVE_GRAPH',
};

/**
 * The content of a page below the devices group: on a page of its own on a
 * phone, beside the hub on a wide tablet.
 */
@Component({
  selector: 'app-device-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScaleDeviceComponent,
    ScaleSetupComponent,
    PressureDeviceComponent,
    TemperatureDeviceComponent,
    RefractometerDeviceComponent,
    KnownDevicesAllComponent,
    LiveGraphSettingsComponent,
  ],
  template: `
    @switch (page()) {
      @case ('waage') {
        <app-scale-device [scrolling]="scrolling()" />
      }
      @case ('waage-1') {
        <app-scale-setup [index]="0" [scrolling]="scrolling()" />
      }
      @case ('waage-2') {
        <app-scale-setup [index]="1" [scrolling]="scrolling()" />
      }
      @case ('drucksensor') {
        <app-pressure-device [scrolling]="scrolling()" />
      }
      @case ('thermometer') {
        <app-temperature-device />
      }
      @case ('refraktometer') {
        <app-refractometer-device [scrolling]="scrolling()" />
      }
      @case ('bekannte-geraete') {
        <app-known-devices-all />
      }
      @case ('live-graph') {
        <app-live-graph-settings [scrolling]="scrolling()" />
      }
    }
  `,
})
export class DeviceContentComponent {
  public readonly page = input.required<DevicePage>();
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);
}

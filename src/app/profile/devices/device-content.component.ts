import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { SettingsStore } from '../../../stores/settings/settings.store';
import { DevicePage, shownDevicePage } from './devices';
import { KnownDevicesAllComponent } from './known-devices-all.component';
import { LiveGraphSettingsComponent } from './live-graph-settings.component';
import { PressureDeviceComponent } from './pressure-device.component';
import { RefractometerDeviceComponent } from './refractometer-device.component';
import { ScaleDeviceComponent } from './scale-device.component';
import { ScaleSetupComponent } from './scale-setup.component';
import { TemperatureDeviceComponent } from './temperature-device.component';

/**
 * The content of a page below the devices group: on a page of its own on a
 * phone, beside the hub on a wide tablet.
 */
@Component({
  selector: 'app-device-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }

    /* 14 to the first card, as below the head of a device. */
    :host(:not(:has(app-device-head))) {
      padding-block-start: calc(var(--bq-space-1) / 2);
    }
  `,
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
    @switch (shown()) {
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

  private readonly settings = inject(SettingsStore).settings;
  protected readonly shown = computed(() =>
    shownDevicePage(this.page(), this.settings()),
  );
}

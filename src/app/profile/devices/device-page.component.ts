import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { focusOnEnter } from '../../settings/group/focus-on-enter';
import { DEVICE_KIND_TITLE, DevicePage, DEVICES_PATH } from './devices';
import { KnownDevicesAllComponent } from './known-devices-all.component';
import { LiveGraphSettingsComponent } from './live-graph-settings.component';
import { PressureDeviceComponent } from './pressure-device.component';
import { RefractometerDeviceComponent } from './refractometer-device.component';
import { ScaleDeviceComponent } from './scale-device.component';
import { TemperatureDeviceComponent } from './temperature-device.component';

const TITLES: Readonly<Record<DevicePage, string>> = {
  waage: DEVICE_KIND_TITLE[BluetoothTypes.SCALE],
  drucksensor: DEVICE_KIND_TITLE[BluetoothTypes.PRESSURE],
  thermometer: DEVICE_KIND_TITLE[BluetoothTypes.TEMPERATURE],
  refraktometer: DEVICE_KIND_TITLE[BluetoothTypes.TDS],
  'bekannte-geraete': 'DEVICES.KNOWN',
  'live-graph': 'DEVICES.LIVE_GRAPH',
};

/**
 * A page below the devices group; the route data names which. With
 * `?focus=<setting id>` that control takes focus once the page is in.
 */
@Component({
  selector: 'app-device-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    ScaleDeviceComponent,
    PressureDeviceComponent,
    TemperatureDeviceComponent,
    RefractometerDeviceComponent,
    KnownDevicesAllComponent,
    LiveGraphSettingsComponent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-back-button
            icon="beanconqueror-back"
            [defaultHref]="backHref"
            [attr.aria-label]="'BACK' | translate"
          />
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title | translate }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content
      [scrollEvents]="true"
      (ionScrollStart)="scrollStart()"
      (ionScrollEnd)="scrollEnd()"
    >
      @switch (page) {
        @case ('waage') {
          <app-scale-device [scrolling]="scrolling()" />
        }
        @case ('drucksensor') {
          <app-pressure-device [scrolling]="scrolling()" />
        }
        @case ('thermometer') {
          <app-temperature-device [scrolling]="scrolling()" />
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
    </ion-content>
  `,
})
export class DevicePageComponent {
  protected readonly page = inject(ActivatedRoute).snapshot.data
    .page as DevicePage;
  protected readonly title = TITLES[this.page];
  protected readonly backHref = DEVICES_PATH;

  /** Sliders take no touch while the page scrolls and shortly after. */
  protected readonly scrolling = signal(false);
  private scrollEndTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly focusTarget = focusOnEnter();

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.scrollEndTimer));
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }

  protected scrollStart(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrolling.set(true);
  }

  protected scrollEnd(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrollEndTimer = setTimeout(() => this.scrolling.set(false), 1000);
  }
}

export default DevicePageComponent;

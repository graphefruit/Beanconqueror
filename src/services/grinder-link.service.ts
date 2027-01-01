import { computed, DestroyRef, inject, Injectable } from '@angular/core';

import { Observable } from 'rxjs';

import { BluetoothTypes, GrinderType } from '../classes/devices/types';
import { DeviceState } from '../stores/devices/device-state';
import { FoundGrinder } from '../stores/mills/grinder-link-rules';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { GrinderConnection } from './coffeeBluetoothDevices/grinder-connection';
import { SearchAccess } from './search-access.service';

/** A grinder the Bluetooth search found. */
export interface NearbyGrinder {
  readonly id: string;
  readonly name: string;
  readonly type: GrinderType;
}

/**
 * The Bluetooth grinder of one mill for a screen about its connection, which provides
 * it: while the screen is in sight the grinder stays connected, also in the background.
 * How it stands is in `DeviceState`. Nothing is stored here.
 */
@Injectable()
export class GrinderLink {
  private readonly connection = inject(GrinderConnection);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly access = inject(SearchAccess);
  private readonly state = inject(DeviceState);

  private mill = '';

  /** The grinder that is connected, whichever mill it belongs to. */
  public readonly connected = computed(() => {
    const device = this.state.grinder();
    return device
      ? { id: device.device_id, name: device.device_name }
      : undefined;
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.close());
  }

  /** The screen about the grinder of `mill` is in sight. It connects nothing. */
  public open(mill: string): void {
    this.mill = mill;
    this.connection.hold(this, mill, 'page');
  }

  /** The screen is out of sight. What is connected stays so. */
  public close(): void {
    this.connection.release(this);
  }

  /**
   * The grinders nearby. One that is connected tells nobody of itself any more, so it
   * is there at once. The search takes the scan from every other one, see `ready()`.
   */
  public search(): Observable<NearbyGrinder> {
    return this.bluetooth.scanForDevicesAndReport(
      BluetoothTypes.GRINDER,
    ) as Observable<NearbyGrinder>;
  }

  /** Once the app has connected what it knows after its start, the scale above all. */
  public ready(): Promise<void> {
    return this.state.startConnectionDone();
  }

  /** Connects the one the user has picked, which need not be stored yet. */
  public async pick(grinder: FoundGrinder): Promise<void> {
    await this.connection.connectFound(this.mill, grinder);
  }

  /** Connects the one that is stored, after asking for what the search needs. */
  public async connect(): Promise<void> {
    await this.access.ask();
    await this.connection.connect(this.mill);
  }

  /** The user disconnects it; false, and he is told, where that failed. */
  public disconnect(): Promise<boolean> {
    return this.connection.disconnect();
  }

  /** Lets go of what was picked and is not to be kept. */
  public leave(): void {
    this.connection.leaveMill(this.mill);
  }
}

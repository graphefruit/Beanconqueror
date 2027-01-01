import { computed, Service, signal } from '@angular/core';

import { BluetoothScale } from '../../classes/devices/bluetoothDevice';
import { GrinderDevice } from '../../classes/devices/grinderBluetoothDevice';
import { PressureDevice } from '../../classes/devices/pressureBluetoothDevice';
import { RefractometerDevice } from '../../classes/devices/refractometerBluetoothDevice';
import { TemperatureDevice } from '../../classes/devices/temperatureBluetoothDevice';
import { BluetoothTypes } from '../../classes/devices/types';
import { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import { SearchProblem } from '../settings/search-blocked-rules';

/** How the search for the scale or the grinder of the brew went; the last two say why it could not search. */
export type ScaleSearchState =
  'searching' | 'connected' | 'not-found' | 'bluetooth-off' | 'permission';

export interface ScaleSearch {
  readonly id: string;
  readonly state: ScaleSearchState;
  /** With `permission`: whether Android still shows a question for it. */
  readonly askable?: boolean;
}

/** The search for the scale `id` that `problem` keeps from running. */
export function blockedSearch(
  id: string,
  { reason, ...rest }: SearchProblem,
): ScaleSearch {
  return { id, state: reason, ...rest };
}

/** What keeps the search from running; none while it runs or has ended. */
export function problemOf(search: ScaleSearch): SearchProblem | undefined {
  const { state, askable } = search;
  return state === 'bluetooth-off' || state === 'permission'
    ? { reason: state, askable }
    : undefined;
}

/**
 * The connected Bluetooth devices as signals. `CoffeeBluetoothDevicesService`
 * sets them; its fields and the devices' emitters stay for the code that uses
 * them.
 */
@Service()
export class DeviceState {
  private readonly scaleDevice = signal<BluetoothScale | null>(null);
  private readonly pressureSource = signal<PressureDevice | null>(null);
  private readonly temperatureSource = signal<TemperatureDevice | null>(null);
  private readonly refractometerSource = signal<RefractometerDevice | null>(
    null,
  );
  private readonly grinderDevice = signal<GrinderDevice | null>(null);

  public readonly scale = this.scaleDevice.asReadonly();
  public readonly pressureDevice = this.pressureSource.asReadonly();
  public readonly temperatureDevice = this.temperatureSource.asReadonly();
  public readonly refractometerDevice = this.refractometerSource.asReadonly();
  /** Set once the grinder has told its values. */
  public readonly grinder = this.grinderDevice.asReadonly();

  public readonly scaleConnected = computed(() => !!this.scale());
  public readonly pressureConnected = computed(() => !!this.pressureDevice());
  public readonly temperatureConnected = computed(
    () => !!this.temperatureDevice(),
  );

  /** Whether a device of the kind is connected; reads its signal. */
  public connected(kind: KnownDeviceKind): boolean {
    switch (kind) {
      case BluetoothTypes.SCALE:
        return this.scaleConnected();
      case BluetoothTypes.PRESSURE:
        return this.pressureConnected();
      case BluetoothTypes.TEMPERATURE:
        return this.temperatureConnected();
      case BluetoothTypes.TDS:
        return !!this.refractometerDevice();
    }
  }

  /** The id of the connected device of the kind, '' for none. */
  public connectedId(kind: KnownDeviceKind): string {
    switch (kind) {
      case BluetoothTypes.SCALE:
        return this.scale()?.device_id ?? '';
      case BluetoothTypes.PRESSURE:
        return this.pressureDevice()?.device_id ?? '';
      case BluetoothTypes.TEMPERATURE:
        return this.temperatureDevice()?.device_id ?? '';
      case BluetoothTypes.TDS:
        return this.refractometerDevice()?.device_id ?? '';
    }
  }

  private readonly scaleSearchSource = signal<ScaleSearch | undefined>(
    undefined,
  );
  /**
   * The scale the app looks for on its own (two scales by brewing style):
   * its id and how the search went; undefined while none was looked for.
   */
  public readonly scaleSearch = this.scaleSearchSource.asReadonly();

  public setScaleSearch(search: ScaleSearch | undefined): void {
    this.scaleSearchSource.set(search);
  }

  private readonly grinderSearchSource = signal<ScaleSearch | undefined>(
    undefined,
  );
  /**
   * The grinder the app looks for, by the id stored at it, and how that went;
   * waiting for other searches counts as searching.
   */
  public readonly grinderSearch = this.grinderSearchSource.asReadonly();

  public setGrinderSearch(search: ScaleSearch | undefined): void {
    this.grinderSearchSource.set(search);
  }

  private readonly startConnectionSource = signal(false);
  /** While the app scans for and connects the saved devices after its start. */
  public readonly startConnectionRunning =
    this.startConnectionSource.asReadonly();

  private startConnectionWaiting: (() => void)[] = [];

  public setStartConnectionRunning(running: boolean): void {
    this.startConnectionSource.set(running);
    if (!running) {
      const waiting = this.startConnectionWaiting;
      this.startConnectionWaiting = [];
      waiting.forEach((resume) => resume());
    }
  }

  /** Resolves once the start connection is over, at once when none runs. */
  public startConnectionDone(): Promise<void> {
    if (!this.startConnectionSource()) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.startConnectionWaiting.push(resolve));
  }

  public setScale(scale: BluetoothScale | null): void {
    this.scaleDevice.set(scale);
  }

  public setPressureDevice(device: PressureDevice | null): void {
    this.pressureSource.set(device);
  }

  public setTemperatureDevice(device: TemperatureDevice | null): void {
    this.temperatureSource.set(device);
  }

  public setRefractometerDevice(device: RefractometerDevice | null): void {
    this.refractometerSource.set(device);
  }

  public setGrinder(device: GrinderDevice | null): void {
    this.grinderDevice.set(device);
  }
}

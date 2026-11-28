import {
  computed,
  inject,
  NgZone,
  Service,
  signal,
  Signal,
  WritableSignal,
} from '@angular/core';

import { Subscription } from 'rxjs';

import { BluetoothScale } from '../../classes/devices/bluetoothDevice';
import { PressureDevice } from '../../classes/devices/pressureBluetoothDevice';
import {
  RefractometerDevice,
  RefractometerReading,
} from '../../classes/devices/refractometerBluetoothDevice';
import { TemperatureDevice } from '../../classes/devices/temperatureBluetoothDevice';
import {
  FlowReading,
  flowReading,
  readingDelay,
  refractometerReading,
  sameWeight,
  WeightReading,
  weightReading,
} from './device-reading-rules';

/**
 * The connected Bluetooth devices and their latest readings as signals.
 * `CoffeeBluetoothDevicesService` sets the devices; its fields and the
 * devices' emitters stay for the code that uses them.
 */
@Service()
export class DeviceState {
  private readonly zone = inject(NgZone);

  private readonly scaleDevice = signal<BluetoothScale | null>(null);
  private readonly pressureSource = signal<PressureDevice | null>(null);
  private readonly temperatureSource = signal<TemperatureDevice | null>(null);
  private readonly refractometerSource = signal<RefractometerDevice | null>(
    null,
  );

  private readonly weightSample = new SampledReading<WeightReading>(
    this.zone,
    sameWeight,
  );
  private readonly flowSample = new SampledReading<FlowReading>(this.zone);
  private readonly pressureSample = new SampledReading<number>(this.zone);
  private readonly temperatureSample = new SampledReading<number>(this.zone);
  private readonly refractometerResult = signal<RefractometerReading | null>(
    null,
  );

  private readonly subscriptions = new Map<string, Subscription>();

  public readonly scale = this.scaleDevice.asReadonly();
  public readonly pressureDevice = this.pressureSource.asReadonly();
  public readonly temperatureDevice = this.temperatureSource.asReadonly();
  public readonly refractometerDevice = this.refractometerSource.asReadonly();

  public readonly scaleConnected = computed(() => this.scale() !== null);
  public readonly pressureConnected = computed(
    () => this.pressureDevice() !== null,
  );
  public readonly temperatureConnected = computed(
    () => this.temperatureDevice() !== null,
  );
  public readonly refractometerConnected = computed(
    () => this.refractometerDevice() !== null,
  );

  /** `null` while no scale is connected or it sent nothing yet. */
  public readonly weight: Signal<WeightReading | null> =
    this.weightSample.value;
  public readonly flow: Signal<FlowReading | null> = this.flowSample.value;
  /** In bar. */
  public readonly pressure: Signal<number | null> = this.pressureSample.value;
  /** In °C. */
  public readonly temperature: Signal<number | null> =
    this.temperatureSample.value;
  /** The last result of a test on the refractometer. */
  public readonly refractometer = this.refractometerResult.asReadonly();

  public setScale(scale: BluetoothScale | null): void {
    this.replace('scale', this.scaleDevice, scale, [
      this.weightSample,
      this.flowSample,
    ]);
    if (scale) {
      this.listen(
        'scale',
        scale.weightChange.subscribe((event) =>
          this.weightSample.push(weightReading(event)),
        ),
        scale.flowChange.subscribe((event) =>
          this.flowSample.push(flowReading(event)),
        ),
      );
    }
  }

  public setPressureDevice(device: PressureDevice | null): void {
    this.replace('pressure', this.pressureSource, device, [
      this.pressureSample,
    ]);
    if (device) {
      this.listen(
        'pressure',
        device.pressureChange.subscribe((event) =>
          this.pressureSample.push(event.actual),
        ),
      );
    }
  }

  public setTemperatureDevice(device: TemperatureDevice | null): void {
    this.replace('temperature', this.temperatureSource, device, [
      this.temperatureSample,
    ]);
    if (device) {
      this.listen(
        'temperature',
        device.temperatureChange.subscribe((event) =>
          this.temperatureSample.push(event.actual),
        ),
      );
    }
  }

  public setRefractometerDevice(device: RefractometerDevice | null): void {
    this.replace('refractometer', this.refractometerSource, device, []);
    this.refractometerResult.set(null);
    if (device) {
      this.listen(
        'refractometer',
        // The event carries no values; the device holds the result.
        device.resultEvent.subscribe(() =>
          this.refractometerResult.set(
            refractometerReading(device.getLastReading()),
          ),
        ),
      );
    }
  }

  private replace<T>(
    kind: string,
    source: WritableSignal<T | null>,
    device: T | null,
    readings: SampledReading<unknown>[],
  ): void {
    this.subscriptions.get(kind)?.unsubscribe();
    this.subscriptions.delete(kind);
    for (const reading of readings) {
      reading.reset();
    }
    source.set(device);
  }

  private listen(kind: string, ...subscriptions: Subscription[]): void {
    const all = new Subscription();
    for (const subscription of subscriptions) {
      all.add(subscription);
    }
    this.subscriptions.set(kind, all);
  }
}

/**
 * Holds the latest of frequent readings, written at most every
 * `READING_INTERVAL_MS`; the last one of a burst follows after the interval.
 * Only a template that reads the signal renders again, and only when the
 * value changed.
 */
class SampledReading<T> {
  private readonly latest: WritableSignal<T | null>;
  public readonly value: Signal<T | null>;
  private lastWrite = Number.NEGATIVE_INFINITY;
  private pending: T | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  public constructor(
    private readonly zone: NgZone,
    same: (a: T, b: T) => boolean = Object.is,
  ) {
    this.latest = signal<T | null>(null, {
      equal: (a, b) => a === b || (a !== null && b !== null && same(a, b)),
    });
    this.value = this.latest.asReadonly();
  }

  public push(reading: T): void {
    this.pending = reading;
    if (this.timer !== undefined) {
      return;
    }
    const delay = readingDelay(this.lastWrite, Date.now());
    if (delay === 0) {
      this.write();
      return;
    }
    // A timer inside Angular's zone would check the whole app every time.
    this.timer = this.zone.runOutsideAngular(() =>
      setTimeout(() => {
        this.timer = undefined;
        this.write();
      }, delay),
    );
  }

  public reset(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = null;
    this.lastWrite = Number.NEGATIVE_INFINITY;
    this.latest.set(null);
  }

  private write(): void {
    this.lastWrite = Date.now();
    this.latest.set(this.pending);
    this.pending = null;
  }
}

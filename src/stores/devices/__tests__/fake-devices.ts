import { PeripheralData } from '../../../classes/devices/ble.types';
import { BluetoothScale } from '../../../classes/devices/bluetoothDevice';
import { PressureDevice } from '../../../classes/devices/pressureBluetoothDevice';
import { RefractometerDevice } from '../../../classes/devices/refractometerBluetoothDevice';
import { TemperatureDevice } from '../../../classes/devices/temperatureBluetoothDevice';
import { ScaleType } from '../../../classes/devices/types';

function peripheral(id: string): PeripheralData {
  return {
    id,
    name: 'Fake ' + id,
    advertising: {},
    rssi: -50,
    characteristics: [],
  };
}

/** Sends weights through the emitters of a real scale. */
export class FakeScale extends BluetoothScale {
  public constructor(id = 'scale') {
    super(peripheral(id), ScaleType.DECENT);
    this.weight = {
      actual: 0,
      old: 0,
      smoothed: 0,
      oldSmoothed: 0,
      notMutatedWeight: 0,
    };
  }

  public send(weight: number, stable = false): void {
    this.setWeight(weight, stable);
  }
}

export class FakePressure extends PressureDevice {
  public constructor(id = 'pressure') {
    super(peripheral(id));
  }

  public send(bar: number): void {
    this.setPressure(bar, [], []);
  }

  public connect(): void {
    // Nothing to do without a radio.
  }
  public disconnect(): void {
    // Nothing to do without a radio.
  }
  public async updateZero(): Promise<void> {
    // Nothing to do without a radio.
  }
  public enableValueTransmission(): void {
    // Nothing to do without a radio.
  }
  public async disableValueTransmission(): Promise<void> {
    // Nothing to do without a radio.
  }
}

export class FakeThermometer extends TemperatureDevice {
  public constructor(id = 'temperature') {
    super(peripheral(id));
  }

  public send(celsius: number): void {
    this.setTemperature(celsius, []);
  }

  public connect(): void {
    // Nothing to do without a radio.
  }
  public disconnect(): void {
    // Nothing to do without a radio.
  }
}

export class FakeRefractometer extends RefractometerDevice {
  public constructor(id = 'refractometer') {
    super(peripheral(id));
  }

  /** Like the DiFluid R2: the values first, then an event without them. */
  public send(tds: number, temp: number): void {
    this.setTempReading(temp);
    this.setTdsReading(tds);
    this.resultEvent.emit(null);
  }

  public connect(): void {
    // Nothing to do without a radio.
  }
  public disconnect(): void {
    // Nothing to do without a radio.
  }
  public requestRead(): void {
    // Nothing to do without a radio.
  }
  public setTestType(): void {
    // Nothing to do without a radio.
  }
  public setAutoTest(): void {
    // Nothing to do without a radio.
  }
  public setTestNumber(): void {
    // Nothing to do without a radio.
  }
}

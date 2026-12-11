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

/** Real devices without a radio. */
export class FakeScale extends BluetoothScale {
  public constructor(id = 'scale') {
    super(peripheral(id), ScaleType.DECENT);
  }

  /** As a scale that reports its charge. */
  public reportBattery(percent: unknown): void {
    this.setBattery(percent);
  }
}

export class FakePressure extends PressureDevice {
  public constructor(id = 'pressure') {
    super(peripheral(id));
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

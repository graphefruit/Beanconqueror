import { LimitedPeripheralData, PeripheralData, Property } from './ble.types';
import { Logger } from './common/logger';
import {
  GeisingerThermometer,
  readGeisingerText,
} from './geisingerThermometer';
import { PressureDevice } from './pressureBluetoothDevice';

declare const ble: {
  startNotification(
    deviceId: string,
    service: string,
    characteristic: string,
    received: (data: ArrayBuffer) => void,
    failed: () => void,
  ): void;
  stopNotification(
    deviceId: string,
    service: string,
    characteristic: string,
    done: () => void,
    failed: () => void,
  ): void;
};

const PRESSURE_CHAR_UUID = 'ccb58b04-e9aa-48ed-9b13-5aae125ee3d8';
const MODEL_CHAR_UUID = 'ce2ee436-9f89-495a-9ee6-64d62fb9c7a1';
const MODEL_WITHOUT_PRESSURE = 1;
const READ_EVERY_MS = 200;

function pressureOf(data: PeripheralData) {
  return data.characteristics?.find(
    ({ characteristic }) => characteristic.toLowerCase() === PRESSURE_CHAR_UUID,
  );
}

/**
 * The pressure of the Geisinger brew thermometer. It comes in two models, with
 * and without a pressure sensor, and both advertise the same name: only a
 * connected one tells which it is, see hasSensor().
 */
export class GeisingerPressure extends PressureDevice {
  private readonly logger = new Logger('GeisingerPressure');
  private readonly notifies: boolean;
  private reading: ReturnType<typeof setTimeout> | undefined;
  private connected = false;

  constructor(data: PeripheralData) {
    super(data);
    const pressure = pressureOf(data);
    this.notifies = !pressure || pressure.properties.includes(Property.NOTIFY);
    this.connect();
  }

  public static test(device: LimitedPeripheralData): boolean {
    return GeisingerThermometer.test(device);
  }

  /**
   * Whether the connected model measures the pressure. One whose model cannot
   * be read counts as such, as it does have the characteristic.
   */
  public static async hasSensor(data: PeripheralData): Promise<boolean> {
    if (data.characteristics && !pressureOf(data)) {
      return false;
    }
    try {
      const model = await readGeisingerText(data.id, MODEL_CHAR_UUID);
      return parseInt(model, 10) !== MODEL_WITHOUT_PRESSURE;
    } catch {
      new Logger('GeisingerPressure').error('Model not read');
      return true;
    }
  }

  public connect(): void {
    this.connected = true;
    void this.readBattery();
    if (this.notifies) {
      ble.startNotification(
        this.device_id,
        GeisingerThermometer.SERVICE_UUID,
        PRESSURE_CHAR_UUID,
        (data: ArrayBuffer) => this.take(new TextDecoder().decode(data)),
        () => this.logger.error('Pressure not sent'),
      );
    } else {
      void this.readPressure();
    }
  }

  public disconnect(): void {
    this.connected = false;
    clearTimeout(this.reading);
    if (this.notifies) {
      ble.stopNotification(
        this.device_id,
        GeisingerThermometer.SERVICE_UUID,
        PRESSURE_CHAR_UUID,
        () => undefined,
        () => undefined,
      );
    }
  }

  public async updateZero(): Promise<void> {
    // Its protocol has no command for it.
  }

  public override async getBattery(): Promise<number> {
    return parseInt(
      await readGeisingerText(
        this.device_id,
        GeisingerThermometer.BATTERY_CHAR_UUID,
      ),
      10,
    );
  }

  /** Its protocol only promises that the pressure can be read. */
  private async readPressure(): Promise<void> {
    try {
      this.take(await readGeisingerText(this.device_id, PRESSURE_CHAR_UUID));
    } catch {
      this.logger.error('Pressure not read');
    }
    if (this.connected) {
      this.reading = setTimeout(() => void this.readPressure(), READ_EVERY_MS);
    }
  }

  private take(text: string): void {
    const bar = parseFloat(text);
    if (this.connected && !isNaN(bar)) {
      this.setPressure(bar, text, bar);
    }
  }
}

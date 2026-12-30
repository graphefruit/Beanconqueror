import { PeripheralData } from './ble.types';
import { Logger } from './common/logger';
import { TemperatureDevice } from './temperatureBluetoothDevice';

declare let ble: any;

/** A read the device never answers would otherwise hold up whoever waits for it. */
const READ_TIMEOUT_MS = 5000;

/** The device sends every value as the characters of a text, e.g. "20.76". */
export function readGeisingerText(
  deviceId: string,
  characteristic: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('No answer')),
      READ_TIMEOUT_MS,
    );
    ble.read(
      deviceId,
      GeisingerThermometer.SERVICE_UUID,
      characteristic,
      (data: ArrayBuffer) => {
        clearTimeout(timer);
        resolve(new TextDecoder().decode(data));
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(new Error(JSON.stringify(error)));
      },
    );
  });
}

export class GeisingerThermometer extends TemperatureDevice {
  public static DEVICE_NAME = 'Geisinger Bruehthermometer';
  public static SERVICE_UUID = 'b04f237a-b949-4e36-bf48-500017b198ee';
  public static TEMPERATURE_CHAR_UUID = 'd76a5cbf-5981-4ac1-b288-917872ec2449';
  public static RUNTIME_CHAR_UUID =
    'ae87a94d-ac58-4c03-ad80-6c9843facc9c'.toUpperCase();
  public static BATTERY_CHAR_UUID =
    '783de3d7-bdd3-4c77-85cb-dbd5dd0b3280'.toUpperCase();
  public static STATUS_CHAR_UUID =
    'c6b531b4-0f1d-46ff-a67c-cb0586928dc2'.toUpperCase();

  private logger: Logger;

  constructor(data: PeripheralData) {
    super(data);
    this.logger = new Logger('GeisingerThermometer');
    window['geisingerThermometer'] = this;
    this.connect();
  }

  public static test(device: any): boolean {
    return (
      device &&
      device.name &&
      device.name.startsWith(GeisingerThermometer.DEVICE_NAME)
    );
  }

  public connect() {
    this.attachNotification();
  }

  public disconnect() {
    this.deattachNotification();
  }

  public override async getBattery(): Promise<number> {
    const text = await readGeisingerText(
      this.device_id,
      GeisingerThermometer.BATTERY_CHAR_UUID,
    );
    return parseInt(text, 10) || 0;
  }

  private attachNotification() {
    ble.startNotification(
      this.device_id,
      GeisingerThermometer.SERVICE_UUID,
      GeisingerThermometer.TEMPERATURE_CHAR_UUID,

      async (_data: any) => {
        this.logger.info('Parsing temp: ' + _data);
        this.parseTemperatureUpdate(new Uint8Array(_data));
      },

      (_data: any) => {
        this.logger.error('Error parsing temp: ' + JSON.stringify(_data));
      },
    );
  }

  private async showAlert(_message: string) {
    const { UIAlert } = await import('../../services/uiAlert');
    UIAlert.getInstance()?.showMessage(_message, 'Info');
  }

  private parseTemperatureUpdate(data: Uint8Array) {
    try {
      const text = new TextDecoder('utf-8').decode(data);
      const temp = parseFloat(text);
      if (!isNaN(temp)) {
        this.setTemperature(temp, data);
      } else {
        // Fallback logic if needed
      }
    } catch (e) {
      this.logger.error('Error parsing temp: ' + e);
    }
  }

  private deattachNotification() {
    ble.stopNotification(
      this.device_id,
      GeisingerThermometer.SERVICE_UUID,
      GeisingerThermometer.TEMPERATURE_CHAR_UUID,
      (e: any) => {},
      (e: any) => {},
    );
  }
}

import { PeripheralData } from './ble.types';
import { BluetoothScale, SCALE_TIMER_COMMAND, Weight } from './bluetoothDevice';
import { sleep } from './common';
import { ScaleType } from './types';

declare var ble: any;
export class DecentScale extends BluetoothScale {
  // public static WRITE_SERVICE_UUID = '0000FFF0-0000-1000-8000-00805F9B34FB';
  //public static WRITE_CHAR_UUID = '000036F5-0000-1000-8000-00805F9B34FB';

  //  public static READ_SERVICE_UUID = '0000FFF0-0000-1000-8000-00805F9B34FB';
  //public static READ_CHAR_UUID = '0000FFF4-0000-1000-8000-00805F9B34FB';
  public static WRITE_SERVICE_UUID = 'fff0';
  public static WRITE_CHAR_UUID = '36f5';

  public static READ_SERVICE_UUID = 'fff0';
  public static READ_CHAR_UUID = 'fff4';
  public static HEADER = 0x03;
  protected override weight: Weight = {
    actual: 0,
    old: 0,
    smoothed: 0,
    oldSmoothed: 0,
    notMutatedWeight: 0,
  };
  private tareCounter: number = 0;
  private buffer: Uint8Array;

  private apiVersion: string = undefined;
  private heartbeatTimer: any = undefined;
  /** The Half Decent Scale and the first two firmwares of the Decent Scale send 7 bytes. */
  private shortWeights: boolean | undefined = undefined;

  constructor(data: PeripheralData, type: ScaleType) {
    super(data, type);
    this.buffer = new Uint8Array();
    this.connect();
  }

  public static notification_callback(event: any, scale: any) {}

  public static test(device: any) {
    return (
      device && device.name && device.name.toLowerCase().startsWith('decent')
    );
  }

  public override async connect() {
    await this.setLed(true, true);
    await this.attachNotification();

    this.startHeartbeatMonitor();
  }

  private startHeartbeatMonitor() {
    this.heartbeatTimer = setInterval(() => {
      this.sendKeepAlive();
    }, 2000);
  }

  public override async tare() {
    this.weight.smoothed = 0;
    this.weight.actual = 0;
    this.weight.oldSmoothed = 0;
    this.weight.old = 0;
    this.setWeight(0);

    await this.write(this.buildTareCommand());
    await sleep(200);
    await this.write(this.buildTareCommand());
  }

  public override async setLed(_weightOn: boolean, _timerOn: boolean) {
    await this.write(this.buildLedOnOffCommand(_weightOn, _timerOn));

    await sleep(200);
    await this.write(this.buildLedOnOffCommand(_weightOn, _timerOn));
  }

  public override async setTimer(_timer: SCALE_TIMER_COMMAND) {
    await this.write(this.buildTimerCommand(_timer));
    await sleep(200);
    await this.write(this.buildTimerCommand(_timer));
  }

  public override getWeight() {
    return this.weight.actual;
  }

  public override getSmoothedWeight() {
    return this.weight.smoothed;
  }

  public override getOldSmoothedWeight() {
    return this.weight.old;
  }

  private getXOR(_bytes: any) {
    return (
      _bytes[0] ^ _bytes[1] ^ _bytes[2] ^ _bytes[3] ^ _bytes[4] ^ _bytes[5]
    );
  }

  private buildTareCommand() {
    const buf = new ArrayBuffer(7);
    const bytes = new Uint8Array(buf);
    bytes[0] = DecentScale.HEADER;

    bytes[1] = 0x0f;
    bytes[2] = 0xfd;
    bytes[3] = this.tareCounter;
    bytes[4] = 0x00;
    bytes[5] = 0x01;
    bytes[6] = this.getXOR(bytes);

    this.tareCounter++;
    if (this.tareCounter > 255) {
      this.tareCounter = 0;
    }

    return bytes;
  }

  private sendKeepAlive() {
    const bytes = new Uint8Array([0x03, 0x0a, 0x03, 0xff, 0xff, 0x00, 0x0a]);
    this.write(bytes);
  }

  private buildLedOnOffCommand(_weightLedOn: boolean, _timerLedOn: boolean) {
    const buf = new ArrayBuffer(7);
    const bytes = new Uint8Array(buf);
    bytes[0] = DecentScale.HEADER;

    bytes[1] = 0x0a;

    if (_weightLedOn) {
      bytes[2] = 0x01;
    } else {
      bytes[2] = 0x00;
    }

    if (_timerLedOn) {
      bytes[3] = 0x01;
    } else {
      bytes[3] = 0x00;
    }
    bytes[4] = 0x00;
    bytes[5] = 0x00;
    bytes[6] = this.getXOR(bytes);

    return bytes;
  }

  private buildTimerCommand(
    _timer: SCALE_TIMER_COMMAND = SCALE_TIMER_COMMAND.START,
  ) {
    const buf = new ArrayBuffer(7);
    const bytes = new Uint8Array(buf);
    bytes[0] = DecentScale.HEADER;

    bytes[1] = 0x0b;

    if (_timer === SCALE_TIMER_COMMAND.START) {
      bytes[2] = 0x03;
    } else if (_timer === SCALE_TIMER_COMMAND.RESET) {
      bytes[2] = 0x02;
    } else {
      bytes[2] = 0x00;
    }

    bytes[3] = 0x00;
    bytes[4] = 0x00;
    bytes[5] = 0x00;
    bytes[6] = this.getXOR(bytes);

    return bytes;
  }

  private write(_bytes: Uint8Array) {
    return new Promise((resolve, reject) => {
      ble.write(
        this.device_id,
        DecentScale.WRITE_SERVICE_UUID,
        DecentScale.WRITE_CHAR_UUID,
        _bytes.buffer,
        (e: any) => {
          resolve(true);
        },
        (e: any) => {
          resolve(false);
        },
      );
    });
  }

  private async attachNotification() {
    ble.startNotification(
      this.device_id,
      DecentScale.READ_SERVICE_UUID,
      DecentScale.READ_CHAR_UUID,
      async (_data: any) => {
        if (this.apiVersion === undefined) {
          this.blueToothParentlogger.log('Determinate decent api version');
          try {
            if (_data.byteLength === 10) {
              this.blueToothParentlogger.log(
                'Determinating decent scale api version - byte length 10',
              );
              this.apiVersion = '>1.3';
              // API Version > 1.3
            } else if (_data.byteLength === 7) {
              // API version < 1.3
              this.blueToothParentlogger.log(
                'Determinating decent scale api version - byte length 7',
              );
              this.apiVersion = '<1.3';
            }
          } catch (ex) {
            this.blueToothParentlogger.log(
              'Error determinating decent scale api version',
            );
            this.apiVersion = '<1.3';
          }
        }
        const uScaleData = new Uint8Array(_data);
        // console.log("Received: " + scaleData[1] + " - " + scaleData[2] + " - "+ scaleData[3]);
        if (uScaleData[1] === 0xce || uScaleData[1] === 0xca) {
          // Weight notification
          const dataview = new DataView(uScaleData.buffer);
          const newWeight = dataview.getInt16(2, false) ?? 0;
          const weightIsStable = uScaleData[1] === 0xce;
          this.setWeight(newWeight / 10.0, weightIsStable);
          this.requestBatteryOnce(uScaleData.length);
        } else if (uScaleData[1] === 0x0a) {
          this.readBattery(uScaleData);
        } else if (uScaleData[1] === 0xaa && uScaleData[2] === 0x01) {
          // Tare button pressed.
          //this.tareEvent.emit();
          //await this.tare();
        } else if (uScaleData[1] === 0xaa && uScaleData[2] === 0x02) {
          // Timer button pressed
          this.timerEvent.emit(null);
        }
      },
      (_data: any) => {},
    );
  }

  /**
   * The scale tells its battery only in the answer to the LED command. The one of connect() is
   * sent before the app listens, so it is sent again once, with the first weight; not
   * repeatedly, because it also turns on a display that was turned off.
   */
  private requestBatteryOnce(weightLength: number) {
    if (this.shortWeights !== undefined) {
      return;
    }
    this.shortWeights = weightLength === 7;
    if (this.shortWeights) {
      void this.write(this.buildLedOnOffCommand(true, true));
    }
  }

  /**
   * Only the Half Decent Scale measures its battery; the Decent Scale always answers 100 %. Both
   * have the same name: the Decent Scale sends longer weights since firmware 1.2 and gives the
   * firmware 0xFE, 0x02 or 0x0A.
   */
  private readBattery(answer: Uint8Array) {
    const [, , , , battery, firmware] = answer;
    const measured =
      this.shortWeights === true && ![0xfe, 0x02, 0x0a].includes(firmware);
    // 0xFF: runs on USB, the charge is unknown.
    if (measured && battery <= 100) {
      this.setBattery(battery);
    }
  }

  private async deattachNotification() {
    ble.stopNotification(
      this.device_id,
      DecentScale.READ_SERVICE_UUID,
      DecentScale.READ_CHAR_UUID,
      (e: any) => {},
      (e: any) => {},
    );
  }
  private stopHeartbeatMonitor() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
  }
  public disconnectTriggered() {
    this.stopHeartbeatMonitor();
  }
}

import { AcaiaScale, EventType } from './acaia';
import { rulesForName } from './acaia/open-protocol';
import { PeripheralData } from './ble.types';
import { BluetoothScale, SCALE_TIMER_COMMAND, Weight } from './bluetoothDevice';
import { ScaleType } from './types';

/** The name prefixes the driver accepted before the Open Protocol rules, case-sensitive. */
const OLD_NAME_PREFIXES = [
  'ACAIA',
  'LUNAR',
  'PYXIS',
  'PROCH',
  'PEARL',
  'CINCO',
];
const OLD_PREFIX_LENGTH = 5;

export class LunarScale extends BluetoothScale {
  protected override weight: Weight = {
    actual: 0,
    old: 0,
    smoothed: 0,
    oldSmoothed: 0,
    notMutatedWeight: 0,
  };
  private scale: AcaiaScale;

  constructor(data: PeripheralData, type: ScaleType) {
    super(data, type);

    this.scale = new AcaiaScale(data.id, data.characteristics, data.name);
    this.scale.setStallHandler((receivedData) => {
      this.connectionStalled.emit({ receivedData });
    });
    this.scale.setFirstDataHandler(() => this.dataReceived.emit());
    this.scale.setBatteryHandler((percent) => {
      this.batteryLevel = percent;
    });

    this.connect();
  }

  /** Whether the advertised name is an Acaia scale's: known to the protocol, or by an old prefix. */
  public static test(device: { name?: unknown } | null | undefined): boolean {
    const name = device?.name;
    if (typeof name !== 'string') {
      return false;
    }
    return (
      rulesForName(name) !== null ||
      OLD_NAME_PREFIXES.includes(name.slice(0, OLD_PREFIX_LENGTH))
    );
  }

  public override disconnectTriggered(): void {
    this.scale.disconnectTriggered();
  }

  /** Stops the driver: its timers and writes end; it makes no Bluetooth call. */
  public override release(): void {
    this.scale.disconnectTriggered();
  }

  public override async connect() {
    await this.scale.connect((eventType: EventType, data?: unknown) => {
      this.onEvent(eventType, data);
    });
  }

  public override async tare() {
    this.scale.tare();

    this.weight.smoothed = 0;
    this.weight.actual = 0;
    this.weight.oldSmoothed = 0;
    this.weight.old = 0;

    this.setWeight(0);
  }

  public override async setLed(_weightOn: boolean, _timerOn: boolean) {}

  public override async setTimer(command: SCALE_TIMER_COMMAND) {
    if (this.scale.isConnected()) {
      if (command === SCALE_TIMER_COMMAND.START) {
        this.scale.startTimer();
      } else if (command === SCALE_TIMER_COMMAND.STOP) {
        this.scale.stopTimer();
      } else {
        this.scale.resetTimer();
      }
    }
  }

  public override getWeight(): number {
    return this.weight.actual;
  }

  public override getSmoothedWeight() {
    return this.weight.smoothed;
  }

  public override getOldSmoothedWeight() {
    return this.weight.oldSmoothed;
  }

  private onEvent(eventType: EventType, data: unknown) {
    this.blueToothParentlogger.debug(
      'OnEvent received' +
        JSON.stringify(eventType) +
        ' ' +
        JSON.stringify(data),
    );
    switch (eventType) {
      case EventType.WEIGHT:
        return this.setWeight(data as number);
      case EventType.TARE:
        return this.tareEvent.emit();
      case EventType.TIMER_START:
        return this.timerEvent.emit({
          command: SCALE_TIMER_COMMAND.START,
          data,
        });
      case EventType.TIMER_STOP:
        return this.timerEvent.emit({
          command: SCALE_TIMER_COMMAND.STOP,
          data,
        });
      case EventType.TIMER_RESET:
        return this.timerEvent.emit({
          command: SCALE_TIMER_COMMAND.RESET,
          data,
        });
    }
  }
}

import { AcaiaScale, acaiaValuesFor, EventType } from './acaia';
import {
  AcaiaOpenScale,
  acaiaOpenTraits,
  acaiaScaleName,
} from './acaia/acaia-open';
import { acaiaTraits } from './acaia/protocol';
import { PeripheralData } from './ble.types';
import { BluetoothScale, SCALE_TIMER_COMMAND, Weight } from './bluetoothDevice';
import { ScaleType } from './types';

export class LunarScale extends BluetoothScale {
  protected override weight: Weight = {
    actual: 0,
    old: 0,
    smoothed: 0,
    oldSmoothed: 0,
    notMutatedWeight: 0,
  };
  private scale: AcaiaScale | AcaiaOpenScale;

  constructor(data: PeripheralData, type: ScaleType) {
    super(data, type);

    const { mode, name } = acaiaValuesFor(data.id);
    // Android tells no name when it connects by the address alone, without a scan before.
    const named = { ...data, name: data.name || name };
    const openTraits = acaiaOpenTraits(named, mode);
    this.blueToothParentlogger.log(
      `Acaia ${acaiaScaleName(named)} (${mode}): ${openTraits ? `open protocol, model ${openTraits.model}` : 'legacy protocol'}`,
    );
    this.scale = openTraits
      ? new AcaiaOpenScale(data.id, data.characteristics, openTraits)
      : new AcaiaScale(data.id, data.characteristics);

    this.connect().catch((error: unknown) =>
      this.blueToothParentlogger.error('Acaia connect failed', error),
    );
  }

  public static test(device: any) {
    return (
      device &&
      device.name &&
      (['ACAIA', 'LUNAR', 'PYXIS', 'PROCH', 'PEARL', 'CINCO'].includes(
        device.name.slice(0, 5),
      ) ||
        ['umbra', 'cosmo'].includes(acaiaTraits(acaiaScaleName(device)).model))
    );
  }

  public override disconnectTriggered(): void {
    this.scale.disconnectTriggered();
  }

  public override async connect() {
    await this.scale.connect((_eventType: EventType, _data: any) => {
      this.onEvent(_eventType, _data);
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

  private onEvent(eventType: EventType, data: any) {
    this.blueToothParentlogger.debug(
      'OnEvent received' +
        JSON.stringify(eventType) +
        ' ' +
        JSON.stringify(data),
    );
    this.hasSentData ||= eventType !== EventType.CONNECTION_LOST;
    switch (eventType) {
      case EventType.WEIGHT:
        const weight = data as number;
        return this.setWeight(weight);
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
      case EventType.SETTINGS:
      case EventType.BATTERY:
        return this.setBattery(data);
      case EventType.CONNECTION_LOST:
        return this.connectionLost.emit();
    }
  }
}

import { PeripheralData } from './ble.types';
import { BluetoothScale, SCALE_TIMER_COMMAND, Weight } from './bluetoothDevice';
import { Logger } from './common/logger';
import { ScaleType } from './types';

declare var ble: any;

export const BOOKOO_PACKET_LENGTH = 20;

/**
 * Packet types which are sent on the weight characteristic (0xFF11).
 * @see {@link https://github.com/BooKooCode/OpenSource/blob/main/bookoo_ultra_scale/protocols.md | Bookoo Ultra Scale protocol}
 */
export enum BOOKOO_PACKET_TYPE {
  WEIGHT = 0x0b,
  FIRMWARE_VERSION = 0x0c,
  AUTO_MODE_EVENT = 0x0d,
  POWDER_WEIGHT = 0x0f,
}

/**
 * States reported in the automatic-mode event packet (0x0D).
 * Available on the BOOKOO ULTRA SCALE with firmware V4.0.0 and later (beta V3.2.4 and later).
 */
export enum BOOKOO_AUTO_MODE_STATE {
  STOPPED = 0x00,
  STARTED = 0x01,
  READY = 0x02,
  EXIT_READY = 0x03,
  EXIT_DONE = 0x04,
}

export interface BookooWeightPacket {
  weight: number;
  flowRate: number;
  timerMilliseconds: number;
  batteryLevel: number;
}

export interface BookooAutoModePacket {
  state: BOOKOO_AUTO_MODE_STATE;
  timerMilliseconds: number;
  weight: number;
  result: number;
}

function readUnsigned24(_bytes: Uint8Array, _offset: number): number {
  return (
    (_bytes[_offset] << 16) + (_bytes[_offset + 1] << 8) + _bytes[_offset + 2]
  );
}

function readUnsigned16(_bytes: Uint8Array, _offset: number): number {
  return (_bytes[_offset] << 8) + _bytes[_offset + 1];
}

/** The symbol is transmitted as ASCII '+', the negative sign as ASCII '-'. */
function applySign(
  _bytes: Uint8Array,
  _signOffset: number,
  _value: number,
): number {
  return _bytes[_signOffset] === 0x2d ? _value * -1 : _value;
}

function isBookooPacketOfType(_bytes: Uint8Array, _type: number): boolean {
  return (
    _bytes?.length === BOOKOO_PACKET_LENGTH &&
    _bytes[0] === 0x03 &&
    _bytes[1] === _type
  );
}

export function decodeBookooWeightPacket(
  _bytes: Uint8Array,
): BookooWeightPacket | undefined {
  if (!isBookooPacketOfType(_bytes, BOOKOO_PACKET_TYPE.WEIGHT)) {
    return undefined;
  }
  return {
    timerMilliseconds: readUnsigned24(_bytes, 2),
    weight: applySign(_bytes, 6, readUnsigned24(_bytes, 7) / 100),
    flowRate: applySign(_bytes, 10, readUnsigned16(_bytes, 11) / 100),
    batteryLevel: _bytes[13],
  };
}

export function decodeBookooAutoModePacket(
  _bytes: Uint8Array,
): BookooAutoModePacket | undefined {
  if (!isBookooPacketOfType(_bytes, BOOKOO_PACKET_TYPE.AUTO_MODE_EVENT)) {
    return undefined;
  }
  const state: BOOKOO_AUTO_MODE_STATE = _bytes[2];
  if (state > BOOKOO_AUTO_MODE_STATE.EXIT_DONE) {
    return undefined;
  }
  return {
    state: state,
    timerMilliseconds: readUnsigned24(_bytes, 3),
    weight: applySign(_bytes, 6, readUnsigned24(_bytes, 7) / 100),
    result: applySign(_bytes, 10, readUnsigned16(_bytes, 11) / 100),
  };
}

/**
 * Maps the automatic-mode state to the timer command the app understands.
 * Ready/done states are not relevant for the brew timer.
 */
export function getBookooTimerCommandForAutoModeState(
  _state: BOOKOO_AUTO_MODE_STATE,
): SCALE_TIMER_COMMAND | undefined {
  switch (_state) {
    case BOOKOO_AUTO_MODE_STATE.STARTED:
      return SCALE_TIMER_COMMAND.START;
    case BOOKOO_AUTO_MODE_STATE.STOPPED:
      return SCALE_TIMER_COMMAND.STOP;
    default:
      return undefined;
  }
}

export class BookooScale extends BluetoothScale {
  public static DEVICE_NAME = 'bookoo_sc';
  public static SERVICE_UUID = '0FFE';
  public static CHAR_UUID = 'FF11';
  public static CMD_UUID = 'FF12';

  protected override weight: Weight = {
    actual: 0,
    old: 0,
    smoothed: 0,
    oldSmoothed: 0,
    notMutatedWeight: 0,
  };

  private logger: Logger;
  private lastAutoModeState: BOOKOO_AUTO_MODE_STATE = undefined;
  private lastWeightTimerMilliseconds: number = 0;
  private weightTimerRunning: boolean = false;

  constructor(data: PeripheralData, type: ScaleType) {
    super(data, type);
    this.logger = new Logger('Bookoo Scale');
    this.connect();
  }

  public static test(device: any): boolean {
    return (
      device &&
      device.name &&
      device.name.toLowerCase().includes(this.DEVICE_NAME)
    );
  }

  public override async connect() {
    this.logger.log('connecting...');
    // Start fresh: a reconnected scale may still be running in automatic mode
    // and would otherwise be swallowed by the state deduplication.
    this.lastAutoModeState = undefined;
    this.lastWeightTimerMilliseconds = 0;
    this.weightTimerRunning = false;
    await this.attachNotification();
  }

  public override async tare() {
    this.weight.smoothed = 0;
    this.weight.actual = 0;
    this.weight.oldSmoothed = 0;
    this.weight.old = 0;
    this.setWeight(0);

    await this.write(new Uint8Array([0x03, 0x0a, 0x01, 0x00, 0x00, 0x08]));
  }

  public async tareAndStartTimerModeAuto() {
    this.weight.smoothed = 0;
    this.weight.actual = 0;
    this.weight.oldSmoothed = 0;
    this.weight.old = 0;
    this.setWeight(0);

    await this.write(new Uint8Array([0x03, 0x0a, 0x07, 0x00, 0x00, 0x00]));
  }

  public override disconnectTriggered(): void {
    this.logger.log('Disconnecting...');
    this.deattachNotification();
  }

  public override async setTimer(_timer: SCALE_TIMER_COMMAND) {
    this.logger.log('Setting Timer command ' + _timer + '...');

    if (_timer === SCALE_TIMER_COMMAND.START) {
      await this.write(new Uint8Array([0x03, 0x0a, 0x04, 0x00, 0x00, 0x0a]));
    } else if (_timer === SCALE_TIMER_COMMAND.STOP) {
      await this.write(new Uint8Array([0x03, 0x0a, 0x05, 0x00, 0x00, 0x0d]));
    } else if (_timer === SCALE_TIMER_COMMAND.RESET) {
      await this.write(new Uint8Array([0x03, 0x0a, 0x06, 0x00, 0x00, 0x0c]));
    }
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

  private write(_bytes: Uint8Array) {
    return new Promise((resolve, reject) => {
      ble.write(
        this.device_id,
        BookooScale.SERVICE_UUID,
        BookooScale.CMD_UUID,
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
    this.logger.logDirect('Attaching notification...');
    ble.startNotification(
      this.device_id,
      BookooScale.SERVICE_UUID,
      BookooScale.CHAR_UUID,
      async (_data: any) => {
        this.parseStatusUpdate(new Uint8Array(_data));
      },
      (_data: any) => {
        this.logger.logDirect('Attaching notification, error', _data);
      },
    );
  }

  private async parseStatusUpdate(bookooRawStatus: Uint8Array) {
    if (bookooRawStatus?.length !== BOOKOO_PACKET_LENGTH) {
      return;
    }

    const weightPacket = decodeBookooWeightPacket(bookooRawStatus);
    if (weightPacket) {
      this.batteryLevel = weightPacket.batteryLevel;
      this.setWeight(weightPacket.weight);
      // Some Bookoo Ultra modes/firmwares expose the running timer only in 0x0B
      // weight packets and never emit 0x0D auto-mode events.
      this.handleWeightTimerFallback(weightPacket.timerMilliseconds);
      return;
    }

    const autoModePacket = decodeBookooAutoModePacket(bookooRawStatus);
    if (autoModePacket) {
      this.handleAutoModeEvent(autoModePacket);
    }
    // Firmware version (0x0C), powder weight (0x0F) and unknown packets are
    // not needed for the brew flow and are ignored.
  }

  private handleAutoModeEvent(_packet: BookooAutoModePacket) {
    const stateChanged = this.lastAutoModeState !== _packet.state;
    this.lastAutoModeState = _packet.state;
    if (stateChanged === false) {
      return;
    }

    this.logger.log(
      'Automatic mode event, state',
      _packet.state,
      'weight',
      _packet.weight,
      'timer',
      _packet.timerMilliseconds,
      'result',
      _packet.result,
    );

    const timerCommand = getBookooTimerCommandForAutoModeState(_packet.state);
    if (timerCommand) {
      this.timerEvent.emit({ command: timerCommand, data: _packet });
    }
  }

  /**
   * Fallback for modes/firmwares that do not emit 0x0D auto-mode events but do
   * expose the scale timer in 0x0B weight packets (observed on Bookoo Ultra).
   * We infer START on 0 -> running and STOP on running -> 0.
   */
  private handleWeightTimerFallback(_timerMilliseconds: number) {
    // If we have seen real 0x0D auto-mode events, prefer them.
    if (this.lastAutoModeState !== undefined) {
      this.lastWeightTimerMilliseconds = _timerMilliseconds;
      this.weightTimerRunning = _timerMilliseconds > 0;
      return;
    }

    const previous = this.lastWeightTimerMilliseconds;
    this.lastWeightTimerMilliseconds = _timerMilliseconds;

    if (
      this.weightTimerRunning === false &&
      previous === 0 &&
      _timerMilliseconds > 0
    ) {
      this.weightTimerRunning = true;
      this.logger.log('Inferred timer START from 0x0B', _timerMilliseconds);
      this.timerEvent.emit({
        command: SCALE_TIMER_COMMAND.START,
        data: { timerMilliseconds: _timerMilliseconds },
      });
      return;
    }

    if (
      this.weightTimerRunning === true &&
      _timerMilliseconds === 0 &&
      previous > 0
    ) {
      this.weightTimerRunning = false;
      this.logger.log('Inferred timer STOP from 0x0B');
      this.timerEvent.emit({
        command: SCALE_TIMER_COMMAND.STOP,
        data: { timerMilliseconds: _timerMilliseconds },
      });
    }
  }

  private async deattachNotification() {
    ble.stopNotification(
      this.device_id,
      BookooScale.SERVICE_UUID,
      BookooScale.CHAR_UUID,
      (e: any) => {
        this.logger.logDirect('Deattaching notification, success', e);
      },
      (e: any) => {
        this.logger.logDirect('Deattaching notification, error', e);
      },
    );
  }
}

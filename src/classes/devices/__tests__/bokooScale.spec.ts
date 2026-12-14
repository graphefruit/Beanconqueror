import { SCALE_TIMER_COMMAND, TimerEvent } from '../bluetoothDevice';
import {
  BOOKOO_AUTO_MODE_STATE,
  BOOKOO_PACKET_LENGTH,
  BookooScale,
  decodeBookooAutoModePacket,
  decodeBookooWeightPacket,
  getBookooTimerCommandForAutoModeState,
} from '../bokooScale';
import { ScaleType } from '../types';

const WEIGHT_PACKET_TYPE = 0x0b;
const FIRMWARE_VERSION_PACKET_TYPE = 0x0c;
const AUTO_MODE_EVENT_PACKET_TYPE = 0x0d;
const POWDER_WEIGHT_PACKET_TYPE = 0x0f;

/** Builds a 20 byte Bookoo packet with the payload starting at byte 2. */
function buildPacket(_type: number, _payload: number[] = []): Uint8Array {
  const packet = new Uint8Array(BOOKOO_PACKET_LENGTH);
  packet[0] = 0x03;
  packet[1] = _type;
  _payload.forEach((_value, _index) => {
    packet[2 + _index] = _value;
  });
  return packet;
}

function buildWeightPacket(
  _weightInGram: number,
  _batteryLevel = 80,
  _timerMilliseconds = 0,
): Uint8Array {
  const weightValue = Math.abs(Math.round(_weightInGram * 100));
  return buildPacket(WEIGHT_PACKET_TYPE, [
    (_timerMilliseconds >> 16) & 0xff,
    (_timerMilliseconds >> 8) & 0xff,
    _timerMilliseconds & 0xff,
    0x01, // gram
    _weightInGram < 0 ? 0x2d : 0x2b,
    (weightValue >> 16) & 0xff,
    (weightValue >> 8) & 0xff,
    weightValue & 0xff,
    0x2b, // positive flow
    0x00,
    0x00,
    _batteryLevel,
  ]);
}

function buildAutoModePacket(
  _state: number,
  _weightInGram = 0,
  _timerMilliseconds = 0,
): Uint8Array {
  const weightValue = Math.abs(Math.round(_weightInGram * 100));
  return buildPacket(AUTO_MODE_EVENT_PACKET_TYPE, [
    _state,
    (_timerMilliseconds >> 16) & 0xff,
    (_timerMilliseconds >> 8) & 0xff,
    _timerMilliseconds & 0xff,
    _weightInGram < 0 ? 0x2d : 0x2b,
    (weightValue >> 16) & 0xff,
    (weightValue >> 8) & 0xff,
    weightValue & 0xff,
    0x2b,
    0x00,
    0x00,
  ]);
}

describe('Bookoo scale packet decoder', () => {
  it('decodes a weight packet', () => {
    const packet = decodeBookooWeightPacket(
      buildWeightPacket(18.27, 65, 12345),
    );

    expect(packet).toEqual({
      weight: 18.27,
      flowRate: 0,
      timerMilliseconds: 12345,
      batteryLevel: 65,
    });
  });

  it('decodes a negative weight packet', () => {
    const packet = decodeBookooWeightPacket(buildWeightPacket(-12.5));

    expect(packet.weight).toBe(-12.5);
  });

  it('decodes an automatic mode start event', () => {
    const packet = decodeBookooAutoModePacket(
      buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED, 3.5, 500),
    );

    expect(packet).toEqual({
      state: BOOKOO_AUTO_MODE_STATE.STARTED,
      timerMilliseconds: 500,
      weight: 3.5,
      result: 0,
    });
  });

  it('decodes an automatic mode stop event', () => {
    const packet = decodeBookooAutoModePacket(
      buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STOPPED, 36, 25000),
    );

    expect(packet.state).toBe(BOOKOO_AUTO_MODE_STATE.STOPPED);
    expect(packet.weight).toBe(36);
    expect(packet.timerMilliseconds).toBe(25000);
  });

  it('ignores packets of another type or of the wrong length', () => {
    const autoModePacket = buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED);
    const wrongHeaderPacket = autoModePacket.slice();
    wrongHeaderPacket[0] = 0x02;

    expect(decodeBookooWeightPacket(autoModePacket)).toBeUndefined();
    expect(decodeBookooAutoModePacket(buildWeightPacket(10))).toBeUndefined();
    expect(
      decodeBookooAutoModePacket(new Uint8Array([0x03, 0x0d, 0x01])),
    ).toBeUndefined();
    expect(decodeBookooAutoModePacket(wrongHeaderPacket)).toBeUndefined();
    expect(decodeBookooWeightPacket(undefined)).toBeUndefined();
  });

  it('ignores unknown automatic mode states', () => {
    const packet = buildAutoModePacket(0x05);

    expect(decodeBookooAutoModePacket(packet)).toBeUndefined();
  });

  it('only maps started and stopped automatic mode states to timer commands', () => {
    expect(
      getBookooTimerCommandForAutoModeState(BOOKOO_AUTO_MODE_STATE.STARTED),
    ).toBe(SCALE_TIMER_COMMAND.START);
    expect(
      getBookooTimerCommandForAutoModeState(BOOKOO_AUTO_MODE_STATE.STOPPED),
    ).toBe(SCALE_TIMER_COMMAND.STOP);
    expect(
      getBookooTimerCommandForAutoModeState(BOOKOO_AUTO_MODE_STATE.READY),
    ).toBeUndefined();
    expect(
      getBookooTimerCommandForAutoModeState(BOOKOO_AUTO_MODE_STATE.EXIT_READY),
    ).toBeUndefined();
    expect(
      getBookooTimerCommandForAutoModeState(BOOKOO_AUTO_MODE_STATE.EXIT_DONE),
    ).toBeUndefined();
  });
});

describe('BookooScale', () => {
  let notificationCallback: (_data: ArrayBuffer) => void;
  let scale: BookooScale;
  let timerEvents: TimerEvent[];

  const device = {
    id: 'bookoo-ultra',
    name: 'BOOKOO_SC',
    advertising: {},
    rssi: -60,
    characteristics: [],
  };

  beforeEach(() => {
    (globalThis as any).ble = {
      startNotification: (
        _deviceId,
        _service,
        _characteristic,
        _success: (_data: ArrayBuffer) => void,
      ) => {
        notificationCallback = _success;
      },
      stopNotification: (
        _deviceId,
        _service,
        _characteristic,
        _success: () => void,
      ) => {
        _success?.();
      },
      write: (
        _deviceId,
        _service,
        _characteristic,
        _buffer,
        _success: () => void,
      ) => {
        _success?.();
      },
    };
    scale = new BookooScale(device, ScaleType.BOKOOSCALE);
    timerEvents = [];
    scale.timerEvent.subscribe((_event) => timerEvents.push(_event));
  });

  function notify(_packet: Uint8Array) {
    notificationCallback(_packet.buffer as ArrayBuffer);
  }

  it('sets the weight and battery from a weight packet', () => {
    notify(buildWeightPacket(20.5, 42));

    expect(scale.getWeight()).toBe(20.5);
    expect(scale.batteryLevel).toBe(42);
  });

  it('emits START when the automatic mode reports a started timer', () => {
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED, 4, 100));

    expect(timerEvents.length).toBe(1);
    expect(timerEvents[0].command).toBe(SCALE_TIMER_COMMAND.START);
  });

  it('emits STOP when the automatic mode reports a stopped timer', () => {
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED, 4, 100));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STOPPED, 36, 25000));

    expect(timerEvents.map((_event) => _event.command)).toEqual([
      SCALE_TIMER_COMMAND.START,
      SCALE_TIMER_COMMAND.STOP,
    ]);
  });

  it('only emits a timer command once per state change', () => {
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED, 4, 100));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STARTED, 5, 200));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STOPPED, 36, 25000));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STOPPED, 36, 25100));

    expect(timerEvents.map((_event) => _event.command)).toEqual([
      SCALE_TIMER_COMMAND.START,
      SCALE_TIMER_COMMAND.STOP,
    ]);
  });

  it('does not emit timer commands for ready and done states', () => {
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.READY));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.EXIT_READY));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.EXIT_DONE));

    expect(timerEvents.length).toBe(0);
  });

  it('does not corrupt weight or battery with non weight packets', () => {
    notify(buildWeightPacket(20.5, 42));
    notify(buildAutoModePacket(BOOKOO_AUTO_MODE_STATE.STOPPED, 36, 25000));
    notify(buildPacket(FIRMWARE_VERSION_PACKET_TYPE, [0x04, 0x00]));
    notify(buildPacket(POWDER_WEIGHT_PACKET_TYPE, [0x2b, 0x00, 0x00, 0x64]));

    expect(scale.getWeight()).toBe(20.5);
    expect(scale.batteryLevel).toBe(42);
  });
});

/**
 * Commands, connection helpers and model rules that the official vectors do not reach.
 */
import {
  HEARTBEAT_INTERVAL_MS,
  intervalByte,
  modelForName,
  NOTIFICATION_REQUEST_DELAY_MS,
  REQUESTED_MTU,
  rulesForName,
  sameUuid,
  ScaleModel,
  TIMER_COMMAND_GAP_MS,
  TimerAction,
  timerCommand,
  timerCommandDelay,
  TimerCounter,
  timerSeconds,
} from '../index';
import { toHex } from './hex';

describe('Acaia Open Protocol commands', () => {
  it('counts timer commands from 0 and wraps to 0 after 255', () => {
    const counter = new TimerCounter();

    const values = Array.from({ length: 258 }, () => counter.take());

    expect(values.slice(0, 2)).toEqual([0, 1]);
    expect(values.slice(254)).toEqual([254, 255, 0, 1]);
  });

  it('refuses a timer counter outside 0 to 255', () => {
    expect(() => timerCommand(TimerAction.START, 256)).toThrowError(RangeError);
    expect(() => timerCommand(TimerAction.START, -1)).toThrowError(RangeError);
    expect(() => timerCommand(TimerAction.START, 1.5)).toThrowError(RangeError);
  });

  it('refuses a timer action the spec does not list', () => {
    expect(() => timerCommand(3 as TimerAction, 0)).toThrowError(RangeError);
  });

  it('rounds intervals half up and keeps them between 1 and 255', () => {
    expect(intervalByte(25, 10)).toBe(3);
    expect(intervalByte(0.5, 0.1)).toBe(5);
    expect(intervalByte(0.01, 0.1)).toBe(1);
    expect(intervalByte(1000, 0.1)).toBe(255);
    expect(intervalByte(NaN, 0.1)).toBe(1);
  });

  it('encodes a timer start with the counter value', () => {
    expect(toHex(timerCommand(TimerAction.START, 7))).toBe(
      'EF DD 0D 07 00 07 00',
    );
  });
});

describe('Acaia Open Protocol connection helpers', () => {
  it('uses the spec timings', () => {
    expect(HEARTBEAT_INTERVAL_MS).toBe(2000);
    expect(NOTIFICATION_REQUEST_DELAY_MS).toBe(150);
    expect(TIMER_COMMAND_GAP_MS).toBe(250);
    expect(REQUESTED_MTU).toBe(247);
  });

  it('waits 250 ms between timer commands', () => {
    expect(timerCommandDelay(null, 1000)).toBe(0);
    expect(timerCommandDelay(1000, 1100)).toBe(150);
    expect(timerCommandDelay(1000, 1250)).toBe(0);
    expect(timerCommandDelay(1000, 2000)).toBe(0);
  });

  it('gives the elapsed seconds of a timer item', () => {
    expect(
      timerSeconds({
        kind: 'timer',
        minutes: 1,
        seconds: 2,
        tenths: 3,
        state: null,
      }),
    ).toBeCloseTo(62.3, 10);
  });
});

describe('Acaia Open Protocol model rules', () => {
  it('identifies the model from the name', () => {
    expect(modelForName('ACAIAS-P1A2B')).toBe(ScaleModel.PYXIS_2);
    expect(modelForName('acaiam-o123')).toBe(ScaleModel.ONYX);
    expect(modelForName('Kettle')).toBeNull();
  });

  it('treats a missing name as not supported', () => {
    expect(rulesForName(undefined as unknown as string)).toBeNull();
    expect(modelForName(null)).toBeNull();
  });

  it('uses a 4-byte timer item on Onyx only', () => {
    expect(rulesForName('ACAIAM-O1')?.timerItemLength).toBe(4);
    expect(rulesForName('ACAIAS-P1')?.timerItemLength).toBe(3);
    expect(rulesForName('LUNAR-1')?.timerItemLength).toBe(3);
  });

  it('expects timer messages from Pyxis2 only', () => {
    expect(rulesForName('ACAIAS-P1')?.sendsTimerMessages).toBe(true);
    expect(rulesForName('ACAIAM-O1')?.sendsTimerMessages).toBe(false);
    expect(rulesForName('PYXIS-1')?.sendsTimerMessages).toBe(false);
  });

  it('compares UUIDs whatever their case or form', () => {
    expect(sameUuid('1820', '00001820-0000-1000-8000-00805f9b34fb')).toBe(true);
    expect(sameUuid('00002A80', '2a80')).toBe(true);
    expect(
      sameUuid(
        '0000fe40-cc7a-482a-984a-7f2ed5b3e58f',
        '0000FE40-CC7A-482A-984A-7F2ED5B3E58F',
      ),
    ).toBe(true);
    expect(sameUuid('1820', '2A80')).toBe(false);
    expect(sameUuid(undefined, '1820')).toBe(false);
    expect(sameUuid('1820', null)).toBe(false);
    expect(sameUuid('FE40', '0000FE40-CC7A-482A-984A-7F2ED5B3E58F')).toBe(
      false,
    );
  });
});

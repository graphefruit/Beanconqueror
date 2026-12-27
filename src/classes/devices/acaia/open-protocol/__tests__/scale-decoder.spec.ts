/**
 * The model rules the decoder applies on top of the frame reader: decimals from the status
 * unit (section 6.7), the timer after a reset (section 6.3) and timer messages (6.8).
 */
import {
  encodeFrame,
  formatWeight,
  MessageType,
  rulesForName,
  ScaleDecoder,
  ScaleReading,
  TimerAction,
  TimerReading,
  WeightReading,
} from '../index';

function decoderFor(name: string): ScaleDecoder {
  const rules = rulesForName(name);
  if (rules === null) {
    throw new Error(`${name} not recognized`);
  }
  return new ScaleDecoder(rules);
}

/** An event message holding the given items; the length byte counts itself. */
function eventFrame(...items: number[][]): Uint8Array {
  const body = items.flat();
  return encodeFrame({
    type: MessageType.EVENT,
    payload: Uint8Array.from([body.length + 1, ...body]),
  });
}

/** A 13-byte status message with `unit` at offset 2. */
function statusFrame(unit: number): Uint8Array {
  return encodeFrame({
    type: MessageType.STATUS,
    payload: Uint8Array.from([0x0d, 0x50, unit, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  });
}

function timerMessage(action: number): Uint8Array {
  return encodeFrame({
    type: MessageType.TIMER,
    payload: Uint8Array.from([0x00, action]),
  });
}

/** Spec section 6.7 example: D2 04 00 00 is 1234, with decimals 1 in the item. */
const WEIGHT_1234 = [0x05, 0xd2, 0x04, 0x00, 0x00, 0x01, 0x00];

function timerItem(minutes: number, seconds: number, tenths: number): number[] {
  return [0x07, minutes, seconds, tenths];
}

function feedAll(
  start: ScaleDecoder,
  frames: Uint8Array[],
): { decoder: ScaleDecoder; readings: ScaleReading[] } {
  let decoder = start;
  const readings: ScaleReading[] = [];
  for (const frame of frames) {
    const result = decoder.feed(frame);
    decoder = result.decoder;
    readings.push(...result.readings);
  }
  return { decoder, readings };
}

function weightTexts(readings: ScaleReading[]): string[] {
  return readings
    .filter((reading): reading is WeightReading => reading.kind === 'weight')
    .map(formatWeight);
}

function timers(readings: ScaleReading[]): TimerReading[] {
  return readings.filter(
    (reading): reading is TimerReading => reading.kind === 'timer',
  );
}

describe('ScaleDecoder', () => {
  describe('decimals from the status unit (section 6.7)', () => {
    it('reads Cinco weights in grams before the first status message', () => {
      const { readings } = feedAll(decoderFor('CINCO123'), [
        eventFrame(WEIGHT_1234),
      ]);

      expect(weightTexts(readings)).toEqual(['12.34']);
    });

    it('reads Pyxis weights with four decimals once the status says ounces', () => {
      const { decoder, readings } = feedAll(decoderFor('PYXIS-1'), [
        statusFrame(0x05),
        eventFrame(WEIGHT_1234),
      ]);

      expect(decoder.statusUnit).toBe('oz');
      expect(weightTexts(readings)).toEqual(['0.1234']);
    });

    it('keeps the weight item decimals on other models', () => {
      const { readings } = feedAll(decoderFor('LUNAR-1'), [
        statusFrame(0x05),
        eventFrame(WEIGHT_1234),
      ]);

      expect(weightTexts(readings)).toEqual(['123.4']);
    });
  });

  describe('timer after a reset (section 6.3)', () => {
    it('shows 0.2 s when no reset was sent', () => {
      const { readings } = feedAll(decoderFor('PEARLS-1'), [
        eventFrame(timerItem(0, 0, 2)),
      ]);

      expect(timers(readings)[0].tenths).toBe(2);
    });

    it('shows zero while the scale repeats 00 00 02 after a reset', () => {
      const reset = decoderFor('PEARLS-1').noteTimerCommand(TimerAction.RESET);

      const { readings } = feedAll(reset, [
        eventFrame(timerItem(0, 0, 2)),
        eventFrame(timerItem(0, 0, 2)),
        eventFrame(timerItem(0, 0, 3)),
        eventFrame(timerItem(0, 0, 2)),
      ]);

      expect(timers(readings).map((timer) => timer.tenths)).toEqual([
        0, 0, 3, 2,
      ]);
    });

    it('waits for the first zero item when the reset has not taken effect yet', () => {
      const reset = decoderFor('PEARLS-1').noteTimerCommand(TimerAction.RESET);

      const { readings } = feedAll(reset, [
        eventFrame(timerItem(0, 5, 0)),
        eventFrame(timerItem(0, 0, 2)),
        eventFrame(timerItem(0, 0, 2)),
      ]);

      expect(timers(readings).map((timer) => timer.tenths)).toEqual([0, 0, 0]);
    });

    it('stops zeroing on Onyx when the state byte changes', () => {
      const reset = decoderFor('ACAIAM-O1').noteTimerCommand(TimerAction.RESET);

      const { readings } = feedAll(reset, [
        eventFrame([...timerItem(0, 0, 2), 0x01]),
        eventFrame([...timerItem(0, 0, 2), 0x02]),
      ]);

      expect(
        timers(readings).map((timer) => [timer.tenths, timer.state]),
      ).toEqual([
        [0, 'running'],
        [2, 'stopped'],
      ]);
    });
  });

  describe('reset before start (section 5.5)', () => {
    it('takes the Onyx timer state from the timer item', () => {
      const { decoder } = feedAll(decoderFor('ACAIAM-O1'), [
        eventFrame([...timerItem(0, 3, 0), 0x01]),
      ]);

      expect(decoder.timerState).toBe('running');
      expect(decoder.needsResetBeforeStart()).toBeFalse();
    });

    it('resets first when Onyx reports a stopped timer', () => {
      const { decoder } = feedAll(decoderFor('ACAIAM-O1'), [
        eventFrame([...timerItem(0, 3, 0), 0x02]),
      ]);

      expect(decoder.needsResetBeforeStart()).toBeTrue();
    });

    it('resets first when Pyxis2 reports a stopped timer', () => {
      const { decoder } = feedAll(decoderFor('ACAIAS-P1'), [
        timerMessage(0x02),
      ]);

      expect(decoder.needsResetBeforeStart()).toBeTrue();
    });

    it('uses the last command sent while the state is unknown', () => {
      const fresh = decoderFor('ACAIAS-P1');

      expect(fresh.needsResetBeforeStart()).toBeFalse();
      expect(
        fresh.noteTimerCommand(TimerAction.START).needsResetBeforeStart(),
      ).toBeFalse();
      expect(
        fresh.noteTimerCommand(TimerAction.RESET).needsResetBeforeStart(),
      ).toBeFalse();
      expect(
        fresh.noteTimerCommand(TimerAction.STOP).needsResetBeforeStart(),
      ).toBeTrue();
    });

    it('treats an unlisted Onyx state byte as an unknown state', () => {
      const { decoder } = feedAll(decoderFor('ACAIAM-O1'), [
        eventFrame([...timerItem(0, 3, 0), 0x02]),
        eventFrame([...timerItem(0, 3, 1), 0x09]),
      ]);

      expect(decoder.timerState).toBeNull();
      expect(decoder.needsResetBeforeStart()).toBeFalse();
    });

    it('forgets the Onyx item state after a timer command', () => {
      const { decoder } = feedAll(decoderFor('ACAIAM-O1'), [
        eventFrame([...timerItem(0, 3, 0), 0x02]),
      ]);

      const started = decoder.noteTimerCommand(TimerAction.START);

      expect(started.timerState).toBeNull();
      expect(started.needsResetBeforeStart()).toBeFalse();
    });

    it('never asks for a reset on models without the rule', () => {
      const stopped = decoderFor('PEARLS-1').noteTimerCommand(TimerAction.STOP);

      expect(stopped.needsResetBeforeStart()).toBeFalse();
    });
  });

  describe('timer messages (section 6.8)', () => {
    it('reports the Pyxis2 timer state and stamps it on timer items', () => {
      const { decoder, readings } = feedAll(decoderFor('ACAIAS-P1'), [
        timerMessage(0x02),
        eventFrame(timerItem(0, 12, 3)),
      ]);

      expect(decoder.timerState).toBe('stopped');
      expect(readings).toEqual([
        { kind: 'timer-state', state: 'stopped' },
        {
          kind: 'timer',
          minutes: 0,
          seconds: 12,
          tenths: 3,
          state: 'stopped',
        },
      ]);
    });

    it('maps 00 to running and 01 to ready', () => {
      const { readings } = feedAll(decoderFor('ACAIAS-P1'), [
        timerMessage(0x00),
        timerMessage(0x01),
      ]);

      expect(readings).toEqual([
        { kind: 'timer-state', state: 'running' },
        { kind: 'timer-state', state: 'ready' },
      ]);
    });

    it('forgets the state after a timer command, until the next message', () => {
      const stopped = feedAll(decoderFor('ACAIAS-P1'), [timerMessage(0x02)]);

      const started = stopped.decoder.noteTimerCommand(TimerAction.START);
      const { readings } = feedAll(started, [eventFrame(timerItem(0, 1, 0))]);

      expect(started.timerState).toBeNull();
      expect(timers(readings)[0].state).toBeNull();
    });

    it('ignores a timer message with a value the spec does not list', () => {
      const { decoder, readings } = feedAll(decoderFor('ACAIAS-P1'), [
        timerMessage(0x03),
      ]);

      expect(readings).toEqual([]);
      expect(decoder.timerState).toBeNull();
    });

    it('ignores timer messages from any other model', () => {
      const { decoder, readings } = feedAll(decoderFor('LUNAR-1'), [
        timerMessage(0x02),
      ]);

      expect(readings).toEqual([]);
      expect(decoder.timerState).toBeNull();
    });
  });
});

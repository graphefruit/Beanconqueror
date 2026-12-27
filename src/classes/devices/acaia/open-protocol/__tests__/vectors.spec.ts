/**
 * Runs every case of the official Acaia Open Protocol test vectors.
 * The vector files in ./vectors are copied unchanged from
 * https://github.com/acaia/AcaiaSDK/tree/0078229745e62d36adbc32174f65abb1811af2a3/protocol/vectors
 * (Apache License 2.0).
 */
import {
  checksum,
  encodeFrame,
  EventItem,
  formatWeight,
  FrameReader,
  FrameResult,
  heartbeatCommand,
  identifyCommand,
  notificationRequestCommand,
  readEventItems,
  readStatus,
  rulesForName,
  statusRequestCommand,
  tareCommand,
  TimerAction,
  timerCommand,
  weightUnit,
} from '../index';
import { hex, toHex } from './hex';
import checksumVectors from './vectors/checksum.json';
import commandVectors from './vectors/commands.json';
import eventVectors from './vectors/events.json';
import frameVectors from './vectors/frames.json';
import modelVectors from './vectors/models.json';
import statusVectors from './vectors/status.json';

describe('Acaia Open Protocol vectors', () => {
  describe('checksum.json', () => {
    for (const testCase of checksumVectors.cases) {
      it(testCase.name, () => {
        expect(toHex(checksum(hex(testCase.payload)))).toBe(testCase.checksum);
      });
    }
  });

  describe('commands.json', () => {
    // Each vector maps to the one builder call that must produce it.
    const builders: Record<string, () => Uint8Array> = {
      heartbeat: heartbeatCommand,
      identify: identifyCommand,
      notification_request: () => notificationRequestCommand(),
      notification_request_weight_0_5_s: () =>
        notificationRequestCommand({ weight: 0.5, battery: 20, timer: 0.5 }),
      notification_request_timer_0_2_s: () =>
        notificationRequestCommand({ weight: 0.1, battery: 20, timer: 0.2 }),
      notification_request_battery_60_s: () =>
        notificationRequestCommand({ weight: 0.1, battery: 60, timer: 0.5 }),
      tare: tareCommand,
      timer_start: () => timerCommand(TimerAction.START, 0),
      timer_reset: () => timerCommand(TimerAction.RESET, 0),
      timer_stop: () => timerCommand(TimerAction.STOP, 0),
      timer_stop_counter_05: () => timerCommand(TimerAction.STOP, 0x05),
      timer_reset_counter_06: () => timerCommand(TimerAction.RESET, 0x06),
      timer_start_counter_ff: () => timerCommand(TimerAction.START, 0xff),
      status_request: statusRequestCommand,
    };

    it('has a builder for every vector', () => {
      expect(
        commandVectors.cases.map((testCase) => testCase.name).sort(),
      ).toEqual(Object.keys(builders).sort());
    });

    for (const testCase of commandVectors.cases) {
      it(testCase.name, () => {
        expect(toHex(builders[testCase.name]())).toBe(testCase.frame);
      });

      it(`${testCase.name}: frame encodes its type and payload`, () => {
        const frame = encodeFrame({
          type: parseInt(testCase.type, 16),
          payload: hex(testCase.payload),
        });

        expect(toHex(frame)).toBe(testCase.frame);
      });
    }
  });

  describe('frames.json', () => {
    for (const testCase of frameVectors.cases) {
      it(testCase.name, () => {
        let reader = new FrameReader();
        const results: FrameResult[] = [];
        for (const chunk of testCase.chunks) {
          const fed = reader.feed(hex(chunk));
          reader = fed.reader;
          results.push(...fed.results);
        }
        expect(results.map(describeResult)).toEqual(
          testCase.results as object[],
        );
      });
    }
  });

  describe('events.json', () => {
    for (const testCase of eventVectors.cases) {
      it(testCase.name, () => {
        const items = readEventItems(
          hex(testCase.payload),
          testCase.timer_length as 3 | 4,
        );
        expect(items.map(describeItem)).toEqual(
          testCase.items.map((item) => normalizeExpectedItem(item)),
        );
      });
    }
  });

  describe('status.json', () => {
    for (const testCase of statusVectors.cases) {
      it(testCase.name, () => {
        const offset = 'unit_offset' in testCase ? testCase.unit_offset : null;
        const status = readStatus(hex(testCase.payload), offset ?? null);
        expect(status?.batteryPercent ?? null).toBe(testCase.battery);
        if ('unit' in testCase) {
          expect(status?.unit ?? null).toBe(testCase.unit);
        } else if (!('unit_offset' in testCase)) {
          expect(status?.unit ?? null).toBeNull();
        }
      });
    }
  });

  describe('models.json', () => {
    for (const testCase of modelVectors.cases) {
      it(JSON.stringify(testCase.name), () => {
        const rules = rulesForName(testCase.name);
        expect(rules?.model ?? null).toBe(testCase.model);
        expect(rules?.needsHeartbeat ?? false).toBe(testCase.heartbeat);
        expect(rules?.hasTimer ?? false).toBe(testCase.timer);
      });
    }
  });
});

function describeResult(result: FrameResult): object {
  if (result.kind === 'error') {
    return { error: result.error };
  }
  return {
    type: result.frame.type.toString(16).toUpperCase().padStart(2, '0'),
    payload: toHex(result.frame.payload),
  };
}

function describeItem(item: EventItem): object {
  switch (item.kind) {
    case 'weight':
      return {
        kind: 'weight',
        value: formatWeight(item),
        raw: item.raw,
        decimals: item.decimals,
        unit: weightUnit(item),
        stable: item.stable,
        negative: item.negative,
      };
    case 'timer':
      return {
        kind: 'timer',
        minutes: item.minutes,
        seconds: item.seconds,
        tenths: item.tenths,
        state: item.state,
      };
    case 'battery':
      return { kind: 'battery', percent: item.percent };
  }
}

/** A timer item without a state byte has no `state` field in the vectors. */
function normalizeExpectedItem(item: object): object {
  return 'minutes' in item && !('state' in item)
    ? { ...item, state: null }
    : { ...item };
}

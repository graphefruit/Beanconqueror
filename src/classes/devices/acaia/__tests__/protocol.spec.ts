import {
  acaiaTraits,
  AssemblerResult,
  checksum,
  FrameAssembler,
  heartbeatCommand,
  identifyCommand,
  isAlwaysOpenAcaia,
  notificationRequestCommand,
  parseEvent,
  parseStatus,
  statusRequestCommand,
  tareCommand,
  TimerAction,
  timerCommand,
  toGrams,
  WeightItem,
} from '../protocol';
import pour from './pyxis2-pour.json';
import checksumVectors from './vectors/checksum.json';
import commandVectors from './vectors/commands.json';
import eventVectors from './vectors/events.json';
import frameVectors from './vectors/frames.json';
import modelVectors from './vectors/models.json';
import statusVectors from './vectors/status.json';

const bytes = (hex: string) =>
  new Uint8Array(hex ? hex.split(' ').map((b) => parseInt(b, 16)) : []);
const hex = (data: ArrayLike<number>) =>
  Array.from(data, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(
    ' ',
  );

describe('Acaia Open Protocol', () => {
  it('reads every weight, status and timer message a Pyxis2 sent during a pour', () => {
    const traits = acaiaTraits('ACAIAS-P1A2B');
    const assembler = new FrameAssembler();
    const results = pour.chunks.flatMap((chunk) =>
      assembler.push(bytes(chunk)),
    );
    const frames = results.flatMap((r) => ('frame' in r ? [r.frame] : []));
    const payloadsOf = (type: number) =>
      frames.filter((f) => f.type === type).map((f) => f.payload);
    const weights = payloadsOf(0x0c)
      .flatMap((payload) => parseEvent(payload, traits))
      .filter((item): item is WeightItem => item.kind === 'weight')
      .map((item) => item.value.toFixed(item.decimals));

    expect(weights).toEqual(pour.expected.weights);
    expect(frames.length).toBe(pour.expected.validFrames);
    expect(results.length - frames.length).toBe(pour.expected.errors);
    expect(parseStatus(payloadsOf(0x08)[0], traits.unitOffset)).toEqual({
      battery: 79,
      unit: 'g',
    });
    expect(payloadsOf(0x0d).map((payload) => payload[1])).toEqual([
      TimerAction.START,
      TimerAction.STOP,
    ]);
  });

  describe('checksum', () => {
    for (const vector of checksumVectors.cases) {
      it(vector.name, () => {
        expect(hex(checksum(bytes(vector.payload)))).toBe(vector.checksum);
      });
    }
  });

  describe('commands', () => {
    const encoders: Record<string, () => Uint8Array> = {
      heartbeat: heartbeatCommand,
      identify: identifyCommand,
      notification_request: notificationRequestCommand,
      status_request: statusRequestCommand,
      tare: tareCommand,
    };

    for (const vector of commandVectors.cases) {
      it(vector.name, () => {
        const payload = bytes(vector.payload);
        const frame =
          vector.type === '0D'
            ? timerCommand(payload[0], payload[1])
            : encoders[vector.name]?.();
        if (frame) {
          expect(hex(frame)).toBe(vector.frame);
        } else {
          // Other intervals are not sent by the app; the frame still
          // follows the format the encoders use.
          expect(vector.frame).toBe(
            hex([
              0xef,
              0xdd,
              parseInt(vector.type, 16),
              ...payload,
              ...checksum(payload),
            ]),
          );
        }
      });
    }

    it('wraps the timer counter after FF', () => {
      expect(hex(timerCommand(0x100, TimerAction.STOP))).toBe(
        'EF DD 0D 00 02 00 02',
      );
    });
  });

  describe('frames', () => {
    const asVector = (result: AssemblerResult) =>
      'error' in result
        ? { error: result.error }
        : {
            type: hex([result.frame.type]),
            payload: hex(result.frame.payload),
          };

    for (const vector of frameVectors.cases) {
      it(vector.name, () => {
        const assembler = new FrameAssembler();
        const results = vector.chunks.flatMap((chunk) =>
          assembler.push(bytes(chunk)).map(asVector),
        );

        expect(results as unknown[]).toEqual(vector.results);
      });
    }
  });

  describe('events', () => {
    for (const vector of eventVectors.cases) {
      it(vector.name, () => {
        const items = parseEvent(bytes(vector.payload), {
          timerItemLength: vector.timer_length as 3 | 4,
          decimalsFromStatus: false,
        })
          // Key items are not part of the vectors.
          .filter((item) => item.kind !== 'key');

        const expected = (
          vector.items as { kind: string; value?: string }[]
        ).map((item): object => {
          if (item.kind === 'weight') {
            return { ...item, value: Number(item.value) };
          }
          // Two vectors leave out the state of a 3-byte timer item.
          return item.kind === 'timer' ? { state: null, ...item } : item;
        });

        expect(items as unknown[]).toEqual(expected);
      });
    }

    it('keeps the byte of a key item', () => {
      expect(parseEvent(bytes('03 08 0A'), acaiaTraits('LUNAR-1'))).toEqual([
        { kind: 'key', key: 0x0a },
      ]);
    });

    it('reads nothing from an empty payload', () => {
      expect(parseEvent(bytes(''), acaiaTraits('LUNAR-1'))).toEqual([]);
    });

    it('takes the decimals of a Cinco or Pyxis from the unit of the status (section 6.7)', () => {
      const item = bytes('08 05 D2 04 00 00 01 00');
      const pyxis = acaiaTraits('PYXIS-1A2B');

      expect(parseEvent(item, pyxis, 'g')).toEqual([
        jasmine.objectContaining({ value: 12.34, unit: 'g' }),
      ]);
      expect(parseEvent(item, pyxis, 'oz')).toEqual([
        jasmine.objectContaining({ value: 0.1234, unit: 'oz' }),
      ]);
      expect(parseEvent(item, acaiaTraits('CINCO1A2B'))).toEqual([
        jasmine.objectContaining({ value: 12.34, unit: 'g' }),
      ]);
    });

    it('reports an unknown timer state as null', () => {
      expect(
        parseEvent(bytes('06 07 00 01 00 09'), acaiaTraits('ACAIAM-O1')),
      ).toEqual([
        { kind: 'timer', minutes: 0, seconds: 1, tenths: 0, state: null },
      ]);
    });
  });

  describe('status', () => {
    for (const vector of statusVectors.cases) {
      it(vector.name, () => {
        const unitOffset =
          'unit_offset' in vector ? (vector.unit_offset as 2 | 4) : null;
        const status = parseStatus(bytes(vector.payload), unitOffset);

        expect(status.battery).toBe(vector.battery);
        if ('unit' in vector) {
          expect(status.unit).toBe(vector.unit);
        } else {
          expect(status.unit).toBeNull();
        }
      });
    }
  });

  it('reads the unit of a Cosmo at offset 4', () => {
    expect(
      parseStatus(bytes('05 5A 02 01 05'), acaiaTraits('COSMO-1').unitOffset),
    ).toEqual({ battery: 90, unit: 'oz' });
  });

  describe('models', () => {
    for (const vector of modelVectors.cases) {
      it(JSON.stringify(vector.name), () => {
        const traits = acaiaTraits(vector.name);

        expect(traits.model).toBe(vector.model);
        expect(traits.heartbeat).toBe(vector.heartbeat);
        expect(traits.hasTimer).toBe(vector.timer);
      });
    }

    it('gives a name accepted before the protocol the defaults without a timer', () => {
      expect(acaiaTraits('LUNAR1234')).toEqual({
        model: null,
        heartbeat: false,
        hasTimer: false,
        timerItemLength: 3,
        unitOffset: 2,
        decimalsFromStatus: false,
      });
    });

    it('tells by the name which scales use the open protocol in every connection mode', () => {
      for (const name of [
        'ACAIAS-P1A2B',
        'ACAIAS1A2B',
        'UMBRA-1A2B',
        'cosmo1A2B',
        'ACAIAM-O1A2B',
      ]) {
        expect(isAlwaysOpenAcaia(name)).withContext(name).toBeTrue();
      }
      for (const name of [
        'PYXIS89A81F',
        'LUNAR-1A2B',
        'ACAIAL1279B',
        'PEARLS1A2B',
        'PROCHBT001',
        'CINCO',
        'LUNAR1234',
        '',
      ]) {
        expect(isAlwaysOpenAcaia(name)).withContext(name).toBeFalse();
      }
    });

    it('knows the timer item length, unit offset and decimals source of each model (section 7)', () => {
      const traits = (name: string) => {
        const { timerItemLength, unitOffset, decimalsFromStatus } =
          acaiaTraits(name);
        return [timerItemLength, unitOffset, decimalsFromStatus];
      };

      expect(traits('ACAIAM-O1')).toEqual([4, null, false]);
      expect(traits('CINCO1')).toEqual([3, 2, true]);
      expect(traits('PYXIS-1')).toEqual([3, 2, true]);
      expect(traits('LUNAR-1')).toEqual([3, 2, false]);
      expect(traits('PEARLS1')).toEqual([3, 2, false]);
      expect(traits('INFOS1')).toEqual([3, 2, false]);
      expect(traits('COSMO-1')).toEqual([3, 4, false]);
      expect(traits('ACAIAS-P1')).toEqual([3, 4, false]);
      expect(traits('UMBRA-1')).toEqual([3, 4, false]);
      expect(traits('ACAIAS-1')).toEqual([3, 4, false]);
    });
  });

  describe('toGrams', () => {
    const weight = (value: number, unit: 'g' | 'oz'): WeightItem => ({
      kind: 'weight',
      value,
      raw: 0,
      decimals: unit === 'oz' ? 3 : 1,
      unit,
      stable: true,
      negative: value < 0,
    });

    it('converts ounces to grams', () => {
      expect(toGrams(weight(1, 'oz'))).toBeCloseTo(28.349523125, 9);
      expect(toGrams(weight(-0.5, 'oz'))).toBeCloseTo(-14.1747615625, 9);
    });

    it('keeps grams', () => {
      expect(toGrams(weight(12.3, 'g'))).toBe(12.3);
    });
  });
});

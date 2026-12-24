import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { Button, DecoderResultType, Message } from '../acaia/common';
import { Decoder } from '../acaia/decoder';
import { WeightChangeEvent } from '../bluetoothDevice';
import { DecentScale } from '../decentScale';
import { ScaleType } from '../types';

describe('Scale weights', () => {
  describe('of a Decent scale', () => {
    let ble: FakeBle;
    let scale: DecentScale;
    let weights: WeightChangeEvent[];

    beforeEach(async () => {
      jasmine.clock().install();
      ble = new FakeBle();
      ble.install();
      weights = [];
      scale = new DecentScale(
        { id: 'AA:BB', name: 'Decent Scale', rssi: -50 } as never,
        ScaleType.DECENT,
      );
      scale.weightChange.subscribe((event) => weights.push(event));
      await settle();
    });

    afterEach(() => {
      scale.disconnectTriggered();
      ble.uninstall();
      jasmine.clock().uninstall();
    });

    /** A weight notification in tenths of a gram, high byte first. */
    function weigh(tenths: number, stable = true) {
      const value = tenths & 0xffff;
      ble.notify([
        0x03,
        stable ? 0xce : 0xca,
        value >> 8,
        value & 0xff,
        0,
        0,
        0,
      ]);
    }

    it('reads the weight in tenths of a gram', () => {
      weigh(362);

      expect(weights.map((event) => event.actual)).toEqual([36.2]);
      expect(scale.getWeight()).toBe(36.2);
    });

    it('reads a weight below zero', () => {
      weigh(-25);

      expect(weights[0].actual).toBe(-2.5);
    });

    it('tells whether the weight is stable', () => {
      weigh(100, true);
      weigh(101, false);

      expect(weights.map((event) => event.stable)).toEqual([true, false]);
    });

    it('smooths each weight with 30 % of the new and 70 % of the smoothed weight', () => {
      weigh(100);
      weigh(200);

      expect(weights[0].smoothed).toBeCloseTo(3, 5);
      // 20 × 0.3 + 3 × 0.7
      expect(weights[1].smoothed).toBeCloseTo(8.1, 5);
      expect(weights[1].oldSmoothed).toBeCloseTo(3, 5);
    });

    it('starts smoothing from 0 again once the smoothing is reset', () => {
      weigh(100);
      scale.resetSmoothedValue();
      weigh(100);

      expect(weights[1].smoothed).toBeCloseTo(3, 5);
    });

    it('smooths from the next weight on once it has connected again, as what lies on it has not just come', () => {
      scale.smoothFromNextWeight();
      weigh(100);
      weigh(200);

      expect(weights[0].smoothed).toBeCloseTo(10, 5);
      expect([weights[0].old, weights[0].oldSmoothed]).toEqual([10, 10]);
      // 20 × 0.3 + 10 × 0.7
      expect(weights[1].smoothed).toBeCloseTo(13, 5);
    });

    it('keeps the weight of the scale as unchanged weight and doubles it for one cup of two', () => {
      scale.setDoubleWeight(true);
      weigh(181);

      expect(weights[0].actual).toBe(36.2);
      expect(weights[0].notMutatedWeight).toBe(18.1);
    });

    it('reports the weight before as old weight', () => {
      weigh(100);
      weigh(120);

      expect(weights.map((event) => event.old)).toEqual([0, 10]);
    });

    it('reports the timer button but no weight for a button notification', () => {
      const timer = jasmine.createSpy('timer');
      scale.timerEvent.subscribe(timer);

      ble.notify([0x03, 0xaa, 0x02, 0, 0, 0, 0]);

      expect(timer).toHaveBeenCalledTimes(1);
      expect(weights).toEqual([]);
    });
  });

  describe('of an Acaia scale', () => {
    let decoder: Decoder;

    beforeEach(() => (decoder = new Decoder()));

    /** A weight message: value low byte first, unit = decimals, sign flag. */
    function weightMessage(value: number, unit: number, negative = false) {
      return [
        0xef,
        0xdd,
        12,
        6,
        5,
        value & 0xff,
        value >> 8,
        0,
        0,
        unit,
        negative ? 2 : 0,
      ];
    }
    const weightsOf = (...packets: number[][]) =>
      packets.flatMap((packet) => {
        const result = decoder.process(new Uint8Array(packet).buffer);
        return result?.type === DecoderResultType.DECODE_RESULT
          ? result.data.map((message) => (message as Message).weight)
          : [];
      });

    it('reads the weight with as many decimals as the scale reports', () => {
      expect(
        weightsOf(
          weightMessage(362, 1),
          weightMessage(3625, 2),
          weightMessage(36250, 3),
          weightMessage(5, 4),
        ),
      ).toEqual([36.2, 36.25, 36.25, 0.0005]);
    });

    it('reads a weight below zero', () => {
      expect(weightsOf(weightMessage(25, 1, true))).toEqual([-2.5]);
    });

    it('reads a message split over two notifications', () => {
      const message = weightMessage(362, 1);

      expect(weightsOf(message.slice(0, 4), message.slice(4))).toEqual([36.2]);
    });

    it('reads a message split after its header, before the whole weight came', () => {
      const message = weightMessage(362, 1);

      expect(weightsOf(message.slice(0, 8), message.slice(8))).toEqual([36.2]);
    });

    it('skips bytes before the start of a message', () => {
      expect(weightsOf([0x01, 0x02, ...weightMessage(100, 1)])).toEqual([10]);
    });

    it('reads the weight of the tare button', () => {
      const result = decoder.process(
        new Uint8Array([0xef, 0xdd, 12, 8, 8, 0, 5, 0x64, 0, 0, 0, 1, 0])
          .buffer,
      );

      expect(result.data[0]).toEqual(
        jasmine.objectContaining({ button: Button.TARE, weight: 10 }),
      );
    });
  });
});

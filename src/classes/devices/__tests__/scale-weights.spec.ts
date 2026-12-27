import { FakeBle, settle } from '../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils/fake-clock';
import {
  characteristicsOf,
  eventFrame,
  KEY,
  keyItem,
  LEGACY_SERVICE,
  NAMES,
  peripheral,
  weightFrame,
  weightItem,
} from '../acaia/__tests__/acaia-test-kit';
import { WeightChangeEvent } from '../bluetoothDevice';
import { DecentScale } from '../decentScale';
import { LunarScale } from '../lunarScale';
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
    let ble: FakeBle;
    let scale: LunarScale;
    let weights: WeightChangeEvent[];
    let reports: string[];

    beforeEach(async () => {
      installFakeClock();
      ble = new FakeBle();
      ble.install();
      weights = [];
      reports = [];
      scale = new LunarScale(
        peripheral(NAMES.LUNAR, characteristicsOf(LEGACY_SERVICE)),
        ScaleType.LUNAR,
      );
      scale.weightChange.subscribe((event) => {
        weights.push(event);
        reports.push(`weight ${event.actual}`);
      });
      scale.tareEvent.subscribe(() => reports.push('tare'));
      await advance(0);
    });

    afterEach(() => {
      scale.disconnectTriggered();
      discardPendingTimers();
      uninstallFakeClock();
      ble.uninstall();
    });

    /** Sends notifications and returns the weights they report. */
    async function weightsOf(...notifications: number[][]): Promise<number[]> {
      for (const notification of notifications) {
        ble.notify(notification);
        await advance(0);
      }
      return weights.map((event) => event.actual);
    }

    /** A weight message: the raw value, its decimals, and the sign flag. */
    const weightMessage = (raw: number, decimals: number, negative = false) =>
      Array.from(weightFrame(raw, decimals, { negative }));

    it('reads the weight with as many decimals as the scale reports, ounces in grams', async () => {
      const gramsPerOunce = 28.349523125;
      expect(
        await weightsOf(
          weightMessage(362, 1),
          weightMessage(3625, 2),
          weightMessage(36250, 3),
          weightMessage(5, 4),
        ),
      ).toEqual([36.2, 36.25, 36.25 * gramsPerOunce, 0.0005 * gramsPerOunce]);
    });

    it('reads a weight below zero', async () => {
      expect(await weightsOf(weightMessage(25, 1, true))).toEqual([-2.5]);
    });

    it('reads a message split over two notifications', async () => {
      const message = weightMessage(362, 1);

      expect(await weightsOf(message.slice(0, 4), message.slice(4))).toEqual([
        36.2,
      ]);
    });

    it('reads a message split after its header, before the whole weight came', async () => {
      const message = weightMessage(362, 1);

      expect(await weightsOf(message.slice(0, 8), message.slice(8))).toEqual([
        36.2,
      ]);
    });

    it('skips bytes before the start of a message', async () => {
      expect(await weightsOf([0x01, 0x02, ...weightMessage(100, 1)])).toEqual([
        10,
      ]);
    });

    it('reads the weight of the tare button', async () => {
      const tareButton = Array.from(
        eventFrame(keyItem(KEY.TARE), weightItem(100, 1)),
      );

      expect(await weightsOf(tareButton)).toEqual([10]);
      expect(reports).toEqual(['tare', 'weight 10']);
    });
  });
});

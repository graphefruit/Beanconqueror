/**
 * What the Acaia driver reports (spec "Reading" and the API contract's event data):
 * weights, settings, scale buttons with their order within a notification, and Pyxis2
 * timer messages with the 1 s echo rule.
 */
import {
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { EventType } from '../acaia';
import {
  AcaiaHarness,
  corrupted,
  eventFrame,
  GRAMS_UNIT,
  KEY,
  keyItem,
  NAMES,
  OUNCES_UNIT,
  shortStatusFrame,
  statusFrame,
  TIMER_EVENTS,
  timerItem,
  timerMessage,
  weightFrame,
  weightItem,
} from './acaia-test-kit';

const { WEIGHT, TARE, TIMER_START, TIMER_STOP, TIMER_RESET, SETTINGS } =
  EventType;

const GRAMS_PER_OUNCE = 28.349523125;

describe('AcaiaScale events', () => {
  let h: AcaiaHarness;

  beforeEach(() => installFakeClock());

  afterEach(() => {
    h?.dispose();
    discardPendingTimers();
    uninstallFakeClock();
  });

  /** A connected scale that sent its first frame at t0 + 50; its events are cleared. */
  async function live(name: string): Promise<AcaiaHarness> {
    h = new AcaiaHarness({ name });
    await h.connect();
    await h.at(50);
    await h.send(weightFrame(0));
    h.events.length = 0;
    return h;
  }

  describe('weight', () => {
    it('reports a number with as many decimals as the weight item, ounces in grams', async () => {
      const scale = await live(NAMES.LUNAR);

      await scale.send(weightFrame(362, 1));
      await scale.send(weightFrame(3625, 2));
      await scale.send(weightFrame(36250, 3));
      await scale.send(weightFrame(5, 4));

      expect(scale.eventsOf()).toEqual([
        [WEIGHT, 36.2],
        [WEIGHT, 36.25],
        [WEIGHT, 36.25 * GRAMS_PER_OUNCE],
        [WEIGHT, 0.0005 * GRAMS_PER_OUNCE],
      ]);
    });

    it('reports a weight in ounces (3 or more decimals) in grams, 1 oz = 28.349523125 g', async () => {
      const scale = await live(NAMES.LUNAR);

      await scale.send(weightFrame(1234, 3));
      await scale.send(weightFrame(10000, 4, { negative: true }));

      const [ounces, negative] = scale.weights();
      expect(ounces).toBeCloseTo(34.9833, 4);
      expect(negative).toBeCloseTo(-28.3495, 4);
    });

    it('reports a weight below zero', async () => {
      const scale = await live(NAMES.PYXIS2);

      await scale.send(weightFrame(25, 1, { negative: true }));

      expect(scale.weights()).toEqual([-2.5]);
    });

    for (const name of [NAMES.CINCO, NAMES.PYXIS]) {
      it(`${name}: reports no weight before the first status, then takes the decimals from the status unit`, async () => {
        // Arrange: the scale shows ounces, as after a reconnect mid-shot.
        const scale = await live(name);

        // Act
        await scale.send(weightFrame(3625, 1));
        await scale.send(statusFrame(80, 2, OUNCES_UNIT));
        await scale.send(weightFrame(3625, 1));
        await scale.send(statusFrame(80, 2, GRAMS_UNIT));
        await scale.send(weightFrame(3625, 1));

        // Assert: the weight before the status is not read as 36.25 g.
        expect(scale.weights()).toEqual([0.3625 * GRAMS_PER_OUNCE, 36.25]);
      });

      it(`${name}: reports weights without a status from 3 s after the first frame, so a scale that sends none still reports`, async () => {
        // Arrange: the first frame came at t0 + 50, and no status follows.
        const scale = await live(name);

        // Act
        await scale.at(3049);
        await scale.send(weightFrame(3625, 1));
        await scale.at(3050);
        await scale.send(weightFrame(3625, 1));

        // Assert: grams, as the item's decimals give no unit.
        expect(scale.weights()).toEqual([36.25]);
      });

      it(`${name}: takes the unit from a status that comes after the 3 s`, async () => {
        // Arrange: no status for the first 3 s, so the weights are read as grams.
        const scale = await live(name);
        await scale.at(3050);
        await scale.send(weightFrame(3625, 1));

        // Act: the scale sends a status of its own, in ounces.
        await scale.at(5000);
        await scale.send(statusFrame(80, 2, OUNCES_UNIT));
        await scale.send(weightFrame(3625, 1));

        // Assert
        expect(scale.weights()).toEqual([36.25, 0.3625 * GRAMS_PER_OUNCE]);
      });

      it(`${name}: reads no ounce weight as grams while a late status is on its way`, async () => {
        // Arrange: the scale shows ounces (0.3625 oz) and its status comes 1.2 s after
        // the first frame, as when the first status request or its answer is lost.
        const scale = await live(name);

        // Act
        for (let at = 150; at <= 1250; at += 100) {
          await scale.at(at);
          await scale.send(weightFrame(3625, 1));
        }
        await scale.send(statusFrame(80, 2, OUNCES_UNIT));
        await scale.at(1350);
        await scale.send(weightFrame(3625, 1));

        // Assert: none of the weights before the status is reported as 36.25 g.
        expect(scale.weights()).toEqual([0.3625 * GRAMS_PER_OUNCE]);
      });

      it(`${name}: still holds the weights after a status too short to hold the unit, until a full status`, async () => {
        // Arrange: the scale shows ounces (0.3625 oz).
        const scale = await live(name);

        // Act
        await scale.at(100);
        await scale.send(shortStatusFrame(80));
        await scale.send(weightFrame(3625, 1));
        await scale.at(600);
        await scale.send(statusFrame(80, 2, OUNCES_UNIT));
        await scale.send(weightFrame(3625, 1));

        // Assert: the weight after the short status is not read as 36.25 g.
        expect(scale.weights()).toEqual([0.3625 * GRAMS_PER_OUNCE]);
      });

      it(`${name}: after a status too short to hold the unit, reports weights only from 3 s after the first frame`, async () => {
        // Arrange
        const scale = await live(name);
        await scale.at(100);
        await scale.send(shortStatusFrame(80));

        // Act
        for (const at of [1000, 2000, 3049, 3050]) {
          await scale.at(at);
          await scale.send(weightFrame(3625, 1));
        }

        // Assert: only the weight at the 3 s, in grams for want of a unit.
        expect(scale.weights()).toEqual([36.25]);
      });
    }

    it('reports every frame of one notification, in order', async () => {
      const scale = await live(NAMES.LUNAR);

      await scale.send([...weightFrame(100), ...weightFrame(200)]);

      expect(scale.weights()).toEqual([10, 20]);
    });

    it('reports a frame split over two notifications once it is whole', async () => {
      const scale = await live(NAMES.LUNAR);
      const frame = Array.from(weightFrame(362));

      await scale.send(frame.slice(0, 6));
      expect(scale.weights()).toEqual([]);
      await scale.send(frame.slice(6));

      expect(scale.weights()).toEqual([36.2]);
    });

    it('reports nothing for a frame with a bad checksum', async () => {
      const scale = await live(NAMES.LUNAR);

      await scale.send(corrupted(weightFrame(362)));

      expect(scale.events).toEqual([]);
    });
  });

  describe('settings', () => {
    for (const [name, unitOffset] of [
      [NAMES.PYXIS2, 4],
      [NAMES.UMBRA, 4],
      [NAMES.LUNAR, 2],
      [NAMES.PEARL, 2],
    ] as const) {
      it(`${name}: reports battery and unit from the status, unit at offset ${unitOffset}`, async () => {
        const scale = await live(name);

        await scale.send(statusFrame(79, unitOffset, GRAMS_UNIT));
        await scale.send(statusFrame(78, unitOffset, OUNCES_UNIT));

        expect(scale.eventsOf()).toEqual([
          [SETTINGS, { battery: 79, units: 'grams' }],
          [SETTINGS, { battery: 78, units: 'ounces' }],
        ]);
      });
    }

    it('Onyx: passes the battery of a status on to the battery handler', async () => {
      const scale = await live(NAMES.ONYX);
      const batteries: number[] = [];
      scale.scale.setBatteryHandler((percent) => batteries.push(percent));

      await scale.send(statusFrame(55, 2, GRAMS_UNIT));

      expect(batteries).toEqual([55]);
    });

    it('Onyx: reports the battery with no unit, as its status has none', async () => {
      const scale = await live(NAMES.ONYX);

      await scale.send(statusFrame(55, 2, OUNCES_UNIT));

      expect(scale.eventsOf()).toEqual([
        [SETTINGS, { battery: 55, units: null }],
      ]);
    });
  });

  describe('scale buttons', () => {
    // Weight 10.0 g follows every key item; stop and reset carry the timer 0:05.3 first.
    const WEIGHT_10 = weightItem(100, 1);

    /** The four buttons for a model whose timer items have `timerLength` bytes. */
    function buttons(timerLength: 3 | 4) {
      const timer =
        timerLength === 4 ? timerItem(0, 5, 3, 2) : timerItem(0, 5, 3);
      return {
        tare: eventFrame(keyItem(KEY.TARE), WEIGHT_10),
        start: eventFrame(keyItem(KEY.START), WEIGHT_10),
        stop: eventFrame(keyItem(KEY.STOP), timer, WEIGHT_10),
        reset: eventFrame(keyItem(KEY.RESET), timer, WEIGHT_10),
        unknown: eventFrame(keyItem(0x0b), WEIGHT_10),
      };
    }

    for (const [name, timerLength] of [
      [NAMES.LUNAR, 3],
      [NAMES.PEARL_PROCHBT, 3],
      [NAMES.ONYX, 4],
      [NAMES.UNKNOWN, 3],
    ] as const) {
      describe(name, () => {
        const frames = buttons(timerLength);

        it('tare: reports TARE with 0, then the weight', async () => {
          const scale = await live(name);

          await scale.send(frames.tare);

          expect(scale.eventsOf()).toEqual([
            [TARE, 0],
            [WEIGHT, 10],
          ]);
        });

        it('start: reports TIMER_START with the start timestamp, then the weight', async () => {
          const scale = await live(name);

          await scale.send(frames.start);

          expect(scale.eventsOf()).toEqual([
            [TIMER_START, jasmine.any(Number)],
            [WEIGHT, 10],
          ]);
        });

        it('stop: reports TIMER_STOP with the paused time in ms, then the weight', async () => {
          const scale = await live(name);
          await scale.send(frames.start);
          scale.events.length = 0;

          await scale.send(frames.stop);

          // As decoder.ts does today: the paused time is the timer item, 0:05.3.
          expect(scale.eventsOf()).toEqual([
            [TIMER_STOP, 5300],
            [WEIGHT, 10],
          ]);
        });

        it('reset: reports TIMER_RESET with 0, then the weight', async () => {
          const scale = await live(name);

          await scale.send(frames.reset);

          expect(scale.eventsOf()).toEqual([
            [TIMER_RESET, 0],
            [WEIGHT, 10],
          ]);
        });
      });
    }

    describe('another key, by the "unknown" rule (Lunar)', () => {
      const frames = buttons(3);

      it('reports no button when the timer is neither running nor paused', async () => {
        const scale = await live(NAMES.LUNAR);

        await scale.send(frames.unknown);

        expect(scale.eventsOf()).toEqual([[WEIGHT, 10]]);
      });

      it('reports TIMER_STOP with 0 while the app runs the timer', async () => {
        const scale = await live(NAMES.LUNAR);
        scale.scale.startTimer();
        await scale.at(1000);

        await scale.send(frames.unknown);

        expect(scale.eventsOf()).toEqual([
          [TIMER_STOP, 0],
          [WEIGHT, 10],
        ]);
      });

      it('reports TIMER_RESET with 0 when the timer is paused after some time', async () => {
        const scale = await live(NAMES.LUNAR);
        scale.scale.startTimer();
        await scale.at(2000);
        scale.scale.stopTimer();
        await scale.at(3000);

        await scale.send(frames.unknown);

        expect(scale.eventsOf()).toEqual([
          [TIMER_RESET, 0],
          [WEIGHT, 10],
        ]);
      });

      it('start after a pause: counts on from the paused time, 200 ms ahead for the transit', async () => {
        const scale = await live(NAMES.LUNAR);
        scale.scale.startTimer();
        await scale.at(scale.now + 2000);
        scale.scale.stopTimer();
        await scale.at(scale.now + 500);
        const pressedAt = Date.now();

        await scale.send(frames.start);
        await scale.at(scale.now + 1000);

        expect(scale.eventsOf(TIMER_START)).toEqual([
          [TIMER_START, pressedAt - 2000 + 200],
        ]);
        expect(scale.scale.getElapsedTime()).toBe(3000);
      });

      it('follows the timer state that button events set', async () => {
        const scale = await live(NAMES.LUNAR);
        await scale.send(frames.start);
        scale.events.length = 0;

        await scale.send(frames.unknown);
        await scale.send(frames.unknown);

        // Running after the start button: stop. Then paused at 0 ms: nothing.
        expect(scale.eventsOf()).toEqual([
          [TIMER_STOP, 0],
          [WEIGHT, 10],
          [WEIGHT, 10],
        ]);
      });
    });

    it('reports the buttons of a notification before its weights', async () => {
      const scale = await live(NAMES.LUNAR);

      await scale.send([...weightFrame(50), ...buttons(3).tare]);

      expect(scale.eventsOf()).toEqual([
        [TARE, 0],
        [WEIGHT, 5],
        [WEIGHT, 10],
      ]);
    });

    describe('Umbra, which has no timer', () => {
      const frames = buttons(3);

      for (const key of ['start', 'stop', 'reset', 'unknown'] as const) {
        it(`${key} key item, also while the app was asked to start a timer: reports only the weight`, async () => {
          const scale = await live(NAMES.UMBRA);
          scale.scale.startTimer();
          await scale.at(1000);

          await scale.send(frames[key]);

          expect(scale.eventsOf()).toEqual([[WEIGHT, 10]]);
        });
      }

      it('tare: reports TARE, then the weight', async () => {
        const scale = await live(NAMES.UMBRA);

        await scale.send(frames.tare);

        expect(scale.eventsOf()).toEqual([
          [TARE, 0],
          [WEIGHT, 10],
        ]);
      });
    });

    describe('Pyxis2, which reports its timer in timer messages', () => {
      const frames = buttons(3);

      it('tare: reports TARE, then the weight', async () => {
        const scale = await live(NAMES.PYXIS2);

        await scale.send(frames.tare);

        expect(scale.eventsOf()).toEqual([
          [TARE, 0],
          [WEIGHT, 10],
        ]);
      });

      for (const key of ['start', 'stop', 'reset', 'unknown'] as const) {
        it(`${key} key item: reports only the weight`, async () => {
          const scale = await live(NAMES.PYXIS2);
          scale.scale.startTimer();
          await scale.at(1500);

          await scale.send(frames[key]);

          expect(scale.eventsOf()).toEqual([[WEIGHT, 10]]);
        });
      }
    });
  });

  describe('Pyxis2 timer messages', () => {
    it('report TIMER_START, TIMER_STOP and TIMER_RESET when the app sent no timer command', async () => {
      const scale = await live(NAMES.PYXIS2);

      await scale.send(timerMessage('running'));
      await scale.at(2000);
      await scale.send(timerMessage('stopped'));
      await scale.send(timerMessage('ready'));

      expect(scale.eventsOf()).toEqual([
        [TIMER_START, jasmine.any(Number)],
        [TIMER_STOP, jasmine.any(Number)],
        [TIMER_RESET, 0],
      ]);
    });

    it('ignore the echo of a start written less than 1 s before', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      scale.scale.startTimer();

      await scale.at(600);
      await scale.send(timerMessage('running'));

      expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([]);
    });

    it('ignore the echoes of a stop and a reset written 250 ms apart', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.at(200);
      scale.scale.stopTimer();
      scale.scale.resetTimer();

      await scale.at(300);
      await scale.send(timerMessage('stopped'));
      await scale.at(550);
      await scale.send(timerMessage('ready'));

      expect(scale.timerWrites().map(([at]) => at)).toEqual([200, 450]);
      expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([]);
    });

    it('ignore one echo per command: the same state again within 1 s is a change on the scale', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.at(200);
      scale.scale.startTimer();

      await scale.at(300);
      await scale.send(timerMessage('running'));
      await scale.at(500);
      await scale.send(timerMessage('stopped'));
      await scale.at(700);
      await scale.send(timerMessage('running'));

      expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([
        [TIMER_STOP, jasmine.any(Number)],
        [TIMER_START, jasmine.any(Number)],
      ]);
    });

    it('report a state that does not match the command just written', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      scale.scale.startTimer();

      await scale.at(300);
      await scale.send(timerMessage('stopped'));

      expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([
        [TIMER_STOP, jasmine.any(Number)],
      ]);
    });

    it('report the state again once the command is more than 1 s old', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.at(100);
      scale.scale.startTimer();

      await scale.at(1500);
      await scale.send(timerMessage('running'));

      expect(scale.eventsOf(...TIMER_EVENTS)).toEqual([
        [TIMER_START, jasmine.any(Number)],
      ]);
    });

    it('report the elapsed time of the running timer with TIMER_STOP', async () => {
      const scale = await live(NAMES.PYXIS2);
      await scale.send(timerMessage('running'));
      await scale.at(scale.now + 3000);

      await scale.send(timerMessage('stopped'));

      expect(scale.eventsOf(TIMER_STOP)).toEqual([[TIMER_STOP, 3000]]);
    });

    it('update the elapsed time: running counts, stopped holds, ready is zero', async () => {
      const scale = await live(NAMES.PYXIS2);

      await scale.send(timerMessage('running'));
      const started = scale.scale.getElapsedTime();
      await scale.at(scale.now + 2000);
      expect(scale.scale.getElapsedTime() - started).toBe(2000);

      await scale.send(timerMessage('stopped'));
      const stopped = scale.scale.getElapsedTime();
      await scale.at(scale.now + 1000);
      expect(scale.scale.getElapsedTime()).toBe(stopped);

      await scale.send(timerMessage('ready'));
      expect(scale.scale.getElapsedTime()).toBe(0);
    });
  });
});

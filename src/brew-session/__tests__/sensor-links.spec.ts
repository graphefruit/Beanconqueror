import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { DEVICE_SILENCE_MS } from '../rules/deviceSilenceHint';
import type { SensorReading } from '../rules/sensor-reading';
import type { StartCause } from '../rules/start-rules';
import type { Sensor } from '../sensor-links';
import { BrewWithSensors, RESTART_MS } from './brew-with-sensors';

/** What a brew hears of its sensors; the commands to them are in sensor-links-commands.spec.ts. */
describe('SensorLinks', () => {
  const SENSORS: readonly Sensor[] = ['pressure', 'temperature'];

  let brew: BrewWithSensors;

  useFakeClock();

  beforeEach(() => (brew = new BrewWithSensors()));

  // The fake clock fails a test that leaves a timer behind.
  afterEach(() => brew.links.dispose());

  it('hands on the readings of both sensors while the clock runs, and only then', () => {
    const both = () => {
      brew.report('pressure', 8.42, 8.4);
      brew.report('temperature', 93.5, 93);
      return brew.news();
    };
    const recorded = [
      ['pressure', { actual: 8.42, old: 8.4 }],
      ['temperature', { actual: 93.5, old: 93 }],
    ];
    brew.links.open();
    expect(both()).toEqual([]);
    brew.start();
    expect(both()).toEqual(recorded);
    brew.pause();
    expect(both()).toEqual([]);
    brew.resume();
    expect(both()).toEqual(recorded);
    brew.reset();
    expect(both()).toEqual([]);
  });

  it('listens to each sensor once, and not at all while nothing comes of it', async () => {
    brew.links.open();
    expect(brew.listeners()).toEqual([0, 0]);

    brew.start();
    brew.resume();
    void brew.links.connected('pressure');
    void brew.links.connected('temperature');
    await advance(RESTART_MS);
    expect(brew.listeners()).toEqual([1, 1]);

    brew.pause();
    expect(brew.listeners()).toEqual([0, 0]);
    brew.resume();
    brew.reset();
    expect(brew.listeners()).toEqual([0, 0]);
  });

  it('takes the temperature of every brew, but the pressure of an espresso only', () => {
    brew.espresso = false;
    brew.links.open();
    brew.start();
    brew.report('pressure', 9);
    brew.report('temperature', 93);
    expect(brew.news()).toEqual([['temperature', { actual: 93, old: 0 }]]);
  });

  it('takes a pressure above 15 bar as none, and leaves the reading of the driver as it is', () => {
    const others: number[] = [];
    brew.links.open();
    brew.start();
    // It hears each reading after the brew did.
    brew.sensor.pressureChange.subscribe(({ actual }) => others.push(actual));

    brew.report('pressure', 451, 9);
    brew.report('pressure', 9, 451);

    expect(brew.news()).toEqual([
      ['pressure', { actual: 0, old: 9 }],
      ['pressure', { actual: 9, old: 451 }],
    ]);
    expect(others).toEqual([451, 9]);
  });

  it('hands on readings of its own, not those of the drivers', () => {
    const reported: SensorReading[] = [];
    brew.links.open();
    brew.start();
    brew.sensor.pressureChange.subscribe((reading) => reported.push(reading));
    brew.thermometer.temperatureChange.subscribe((reading) =>
      reported.push(reading),
    );

    SENSORS.forEach((sensor) => brew.report(sensor, 9));

    const taken = brew.news() as [Sensor, SensorReading][];
    taken.forEach(([, reading], i) => expect(reading).not.toBe(reported[i]));
  });

  describe('before the start', () => {
    for (const sensor of SENSORS) {
      it(`says once that the ${sensor} reached what starts the brew`, () => {
        brew.startsAt = { [sensor]: 3 };
        brew.links.open();
        brew.report(sensor, 2.99);
        expect(brew.news()).toEqual([]);

        [3, 4, 2, 5].forEach((value) => brew.report(sensor, value));
        expect(brew.news()).toEqual([[sensor, 'reached']]);
      });

      it(`goes on listening once the ${sensor} started the brew`, () => {
        brew.startsAt = { [sensor]: 3 };
        brew.links.open();
        const listener = () => [
          ...brew.sensor.pressureChange.observers,
          ...brew.thermometer.temperatureChange.observers,
        ];
        const [before] = listener();
        brew.report(sensor, 3);
        brew.start(sensor);
        brew.report(sensor, 4);

        expect(listener()).toContain(before);
        expect(brew.news()).toEqual([
          [sensor, 'reached'],
          [sensor, { actual: 4, old: 0 }],
        ]);
      });

      it(`waits for the ${sensor} again after a reset, but not in a pause`, () => {
        brew.startsAt = { [sensor]: 3 };
        brew.links.open();
        brew.start();
        brew.pause();
        brew.report(sensor, 9);
        expect(brew.news()).toEqual([]);

        brew.reset();
        [2, 9].forEach((value) => brew.report(sensor, value));
        expect(brew.news()).toEqual([[sensor, 'reached']]);
      });
    }

    describe('that the temperature starts anew', () => {
      const celsius = (...values: number[]) =>
        values.forEach((value) => brew.report('temperature', value));

      beforeEach(() => {
        brew.startsAt = { temperature: 90 };
        brew.links.open();
      });

      it('waits after a reset until it was lower again', () => {
        celsius(90);
        brew.start('temperature');
        celsius(80, 93);
        brew.pause();
        brew.reset();
        brew.news();

        celsius(93, NaN, 90);
        expect(brew.news()).toEqual([]);
        celsius(89.9, 90);
        expect(brew.news()).toEqual([['temperature', 'reached']]);
      });

      it('waits also while the reset of a brew that ran is not through', () => {
        brew.start();
        brew.reset(() => celsius(93));
        celsius(93);
        expect(brew.news()).toEqual([]);

        brew.start();
        brew.reset(() => celsius(80));
        celsius(93);
        expect(brew.news()).toEqual([]);
      });

      it('waits also with a thermometer that connects after the reset', () => {
        brew.reset();
        brew.links.disconnected('temperature');
        void brew.links.connected('temperature');
        celsius(93);
        expect(brew.news()).toEqual([]);
        celsius(80, 93);
        expect(brew.news()).toEqual([['temperature', 'reached']]);
      });
    });

    for (const sensor of SENSORS) {
      it(`hears the ${sensor} from the moment on in which it may start the brew, and as long as it may`, () => {
        brew.links.open();
        brew.startsAt = { [sensor]: 3 };
        void brew.links.sourcesChanged();
        brew.report(sensor, 2);
        void brew.links.sourcesChanged();
        brew.report(sensor, 3);
        void brew.links.sourcesChanged();
        brew.report(sensor, 4);
        expect(brew.news()).toEqual([[sensor, 'reached']]);

        brew.startsAt = {};
        void brew.links.sourcesChanged();
        expect(brew.listeners()).toEqual([0, 0]);
      });

      it(`does not hear the ${sensor} in a pause when it may start the next brew by then`, () => {
        brew.links.open();
        brew.start();
        brew.pause();
        brew.startsAt = { [sensor]: 3 };
        void brew.links.sourcesChanged();
        expect(brew.listeners()).toEqual([0, 0]);
      });
    }

    it('goes by the settings of the moment', () => {
      brew.startsAt = { pressure: 3 };
      brew.links.open();
      brew.startsAt = { pressure: 5 };
      brew.report('pressure', 4);
      brew.startsAt = {};
      brew.report('pressure', 6);
      expect(brew.news()).toEqual([]);
    });

    it('starts nothing by a pressure above 15 bar, nor a filter brew by any', () => {
      brew.startsAt = { pressure: 0.5 };
      brew.links.open();
      brew.report('pressure', 451);
      brew.espresso = false;
      brew.reset();
      brew.report('pressure', 9);
      expect(brew.news()).toEqual([]);
    });

    const zeroed: [StartCause, number | undefined, string[]][] = [
      ['button', undefined, ['ZERO']],
      ['scaleButton', undefined, ['ZERO']],
      ['temperature', undefined, ['ZERO']],
      ['machine', undefined, ['ZERO']],
      // The app did so when it began to wait for that weight.
      ['scaleWeight', undefined, []],
      ['startNow', undefined, []],
      // The pressure may be there already.
      ['button', 0.5, []],
      ['pressure', 0.5, []],
    ];
    for (const [cause, pressure, expected] of zeroed) {
      const where = pressure === undefined ? '' : ', where pressure starts one';
      it(`${expected.length > 0 ? 'sets' : 'does not set'} the pressure sensor to zero for a start by ${cause}${where}`, () => {
        brew.startsAt = { pressure };
        brew.links.open();
        brew.commands();
        brew.start(cause);
        expect(brew.commands()).toEqual(expected);
      });
    }
  });

  describe('whose readings a view shows before the brew', () => {
    beforeEach(
      () => (brew = new BrewWithSensors(undefined, { isShown: true })),
    );

    const both = () => {
      brew.report('pressure', 8.42);
      brew.report('temperature', 93.5);
      return brew.news();
    };
    const SHOWN = [
      ['pressure stands at', 8.42],
      ['temperature stands at', 93.5],
    ];
    const RECORDED = [
      ['pressure', { actual: 8.42, old: 0 }],
      ['temperature', { actual: 93.5, old: 0 }],
    ];

    it('hands those on from the opening to the start and from the reset on, apart from those of the brew', () => {
      expect(both()).withContext('before it opens').toEqual([]);
      brew.links.open();
      expect(both()).toEqual(SHOWN);
      brew.waitsForWeight = true;
      expect(both()).withContext('in the wait for a weight').toEqual(SHOWN);
      brew.start();
      expect(both()).toEqual(RECORDED);
      brew.pause();
      expect(both()).toEqual([]);
      brew.reset();
      expect(both()).toEqual(SHOWN);
      brew.links.dispose();
      expect(both()).toEqual([]);
    });

    it('hands on none between the start and the first second', () => {
      brew.links.open();
      brew.links.start('button');
      expect(both()).toEqual([]);
    });

    it('hands on only those of a sensor that will measure the brew', () => {
      brew.espresso = false;
      brew.links.open();
      expect(both()).toEqual(SHOWN.slice(1));

      brew.machine = true;
      void brew.links.sourcesChanged();
      expect(both()).toEqual([]);
      expect(brew.listeners()).toEqual([0, 0]);
    });

    it('hands on none of a sensor that only starts the brew', () => {
      brew.machine = true;
      brew.startsAt = { temperature: 90 };
      brew.links.open();
      expect(both()).toEqual([['temperature', 'reached']]);
    });

    it('takes a pressure above 15 bar as none', () => {
      brew.links.open();
      brew.report('pressure', 451);
      expect(brew.news()).toEqual([['pressure stands at', 0]]);
    });

    it('starts the brew by them as well, and goes on where it did not begin', () => {
      brew.startsAt = { pressure: 3 };
      brew.links.open();
      [2, 3, 4].forEach((bar) => brew.report('pressure', bar));
      expect(brew.news()).toEqual([
        ['pressure stands at', 2],
        ['pressure stands at', 3],
        ['pressure', 'reached'],
        ['pressure stands at', 4],
      ]);
    });

    it('hears a sensor that comes later, and no more of one that has gone', async () => {
      brew.links.open();
      const { sensor } = brew;
      brew.links.disconnected('pressure');
      expect(sensor.pressureChange.observed).toBeFalse();

      void brew.links.connected('pressure');
      await advance(RESTART_MS);
      expect(both()).toEqual(SHOWN);
    });

    it('tells of a pressure sensor that sends nothing, though its pressure starts no brew', async () => {
      const hint = 'DEVICE_SILENCE_HINT.PRESSURE';
      brew.links.open();
      await advance(DEVICE_SILENCE_MS);
      expect(brew.news()).toEqual([[hint, 'Fake pressure', hint]]);
      brew.report('pressure', 0);
      expect(brew.links.silenceHint()).toBeNull();
    });

    it('tells the pressure sensor no more than without a view', async () => {
      const told = async (isShown: boolean) => {
        const other = new BrewWithSensors(undefined, { isShown });
        other.links.open();
        void other.links.connected('pressure');
        await advance(2 * DEVICE_SILENCE_MS);
        other.start();
        other.pause();
        other.reset();
        other.links.dispose();
        return other.commands();
      };
      expect(await told(true)).toEqual(await told(false));
    });
  });

  describe('a reset', () => {
    it('leaves the next brew a sensor that connected during it', () => {
      brew.thermometer = null;
      brew.startsAt = { pressure: 1 };
      brew.links.open();
      brew.start();
      brew.reset(() => {
        brew.start('pressure');
        brew.thermometer = new FakeThermometer();
        void brew.links.connected('temperature');
      });
      brew.report('temperature', 93);
      expect(brew.news()).toEqual([['temperature', { actual: 93, old: 0 }]]);
    });

    it('leaves the next brew its sensors when that begins during it', () => {
      brew.links.open();
      brew.start();
      brew.reset(() => brew.start());
      brew.report('temperature', 93);
      expect(brew.news()).toEqual([['temperature', { actual: 93, old: 0 }]]);
    });

    it('hears no more of a sensor that went during it, and waits for none', () => {
      const { sensor, thermometer } = brew;
      brew.startsAt = { pressure: 1, temperature: 90 };
      brew.links.open();
      brew.reset(() => {
        brew.sensor = null;
        brew.thermometer = null;
      });
      expect(sensor.pressureChange.observed).toBeFalse();
      expect(thermometer.temperatureChange.observed).toBeFalse();
    });
  });

  describe('a pressure sensor that sends nothing', () => {
    const HINT = 'DEVICE_SILENCE_HINT.PRESSURE';

    beforeEach(() => {
      brew.startsAt = { pressure: 1 };
      brew.links.open();
    });

    it('is told of once, by its name, with a hint that stays until its first reading', async () => {
      await advance(DEVICE_SILENCE_MS - 1);
      expect(brew.links.silenceHint()).toBeNull();

      await advance(1);
      // The hint is there already when the brew hears of it.
      expect(brew.news()).toEqual([[HINT, 'Fake pressure', HINT]]);

      await advance(3 * DEVICE_SILENCE_MS);
      expect(brew.links.silenceHint()).toBe(HINT);
      brew.report('pressure', 0);
      expect(brew.links.silenceHint()).toBeNull();
      expect(brew.news()).toEqual([]);
    });

    it('is not told of when its first reading comes in time', async () => {
      await advance(DEVICE_SILENCE_MS - 1);
      brew.report('pressure', 0);
      await advance(1);
      expect(brew.links.silenceHint()).toBeNull();
      expect(brew.news()).toEqual([]);
    });

    itKnownWrong(
      'is told of as well when it falls silent later',
      'only its first reading is waited for, so the brew it should start never begins',
      async () => {
        brew.report('pressure', 0);
        await advance(12 * DEVICE_SILENCE_MS);
        expect(brew.links.silenceHint()).toBe(HINT);
      },
    );

    it('does not disturb a brew that runs', async () => {
      brew.start();
      await advance(3 * DEVICE_SILENCE_MS);
      expect(brew.links.silenceHint()).toBeNull();
      expect(brew.news()).toEqual([]);
    });

    it('is no matter to a filter brew, nor where the pressure starts no brew', async () => {
      brew.espresso = false;
      brew.reset();
      await advance(DEVICE_SILENCE_MS);
      brew.espresso = true;
      brew.startsAt = {};
      brew.reset();
      await advance(DEVICE_SILENCE_MS);
      expect(brew.news()).toEqual([]);
    });

    it('takes the hint along with the next start when it has gone without a word', async () => {
      await advance(DEVICE_SILENCE_MS);
      brew.sensor = null;
      expect(brew.links.silenceHint()).toBe(HINT);
      brew.start();
      expect(brew.links.silenceHint()).toBeNull();
    });

    it('takes the hint along when it goes, and is told of anew once it is back', async () => {
      await advance(DEVICE_SILENCE_MS);
      brew.links.disconnected('pressure');
      expect(brew.links.silenceHint()).toBeNull();

      void brew.links.connected('pressure');
      await advance(RESTART_MS + DEVICE_SILENCE_MS);
      expect(brew.links.silenceHint()).toBe(HINT);
      expect(brew.news().length).toBe(2);
    });
  });
});

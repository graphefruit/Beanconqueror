import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong, wrongToday } from '../../test-utils/known-wrong';
import { inNumbers, least, rounded, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import {
  MeticulousStub,
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import espresso from './recordings/espresso.json';
import fastShot from './recordings/fast-shot.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import lateStop from './recordings/late-stop.json';
import loadPutOn from './recordings/load-put-on.json';
import slowScale from './recordings/slow-scale.json';
import stopAtWeight from './recordings/stop-at-weight.json';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/**
 * Pins what a brew does today, before the parts that run it are built anew:
 * recorded readings and taps go in, and the brew, the commands to the devices
 * and the messages come out. The numbers are those of the code as it was.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  /** What goes wrong without a word to the user: nothing, unless the spec is about it. */
  let unseen: (string | jasmine.AsymmetricMatcher<string>)[];

  beforeEach(() => {
    driver = brewSessionDriver();
    unseen = [];
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen')
      .toEqual(unseen);
  });

  /** Opens the form on a scale and taps "Start"; `setup` says what is different. */
  const start = async (
    style: PREPARATION_STYLE_TYPE,
    setup: Omit<Partial<BrewSetup>, 'mode' | 'style'> = {},
  ) => {
    await driver.open({
      mode: 'form',
      style,
      scale: new RecordedScale(),
      ...setup,
    });
    await driver.press('start');
  };
  /** An espresso of 18 g, which ends once it is dry unless the settings say otherwise. */
  const startEspresso = (setup: Parameters<typeof start>[1] = {}) =>
    start(ESPRESSO, { dose: 18, settings: ENDS_WHEN_DRY, ...setup });

  const phase = () => driver.buttons().phase;
  /** The flow with each reading, in grams a second. */
  const flows = () =>
    driver.result().flow.realtimeFlow.map(({ flow_value }) => flow_value);

  describe('a pour-over on a scale', () => {
    beforeEach(() => start(POUR_OVER, { settings: ENDS_WHEN_DRY }));

    it('records what the scale reports, and only a tap ends it', async () => {
      await driver.play(filter);

      const { brew, flow } = driver.result();
      expect(flow.weight.map((sample) => sample.actual_weight)).toEqual(
        filter.readings.map(([, grams]) => grams),
      );
      expect(inNumbers(flow)).toEqual({
        readAt: [1492, 111383665],
        weight: [1492, 666413.3],
        weightBefore: [1492, 665712.2],
        smoothed: [1492, 664777.1],
        raw: [1492, 666413.3],
        flow: [1492, 7014.746],
        flowPerSecond: [1488, 6645.396],
      });
      expect(brew.brew_time).toBe(149);
      expect(brew.brew_quantity).toBe(701.1);
      expect(brew.brew_beverage_quantity).toBe(0);
      expect(brew.coffee_first_drip_time).toBe(0);
      expect(phase()).toBe('running');
    });

    it('has a flow per second only while water is poured', async () => {
      await driver.play(filter);

      const flows = new Map(
        driver
          .result()
          .flow.waterFlow.map(({ brew_time, value }) => [
            Number(brew_time),
            value > 0,
          ]),
      );
      const changes = [...flows.keys()].filter(
        (second) => flows.get(second) !== (flows.get(second - 1) ?? false),
      );
      // Four pours, each from the first second to the one after it. Less than
      // half a gram in a second is a drop, and no pour.
      expect(changes).toEqual([
        wrongToday(
          'has no endless flow when the weight changes between the first two readings',
        ),
        13,
        32,
        43,
        52,
        86,
        99,
        109,
      ]);
    });

    it('runs the timer of the scale along and opens the live view', async () => {
      await driver.play(filter, { to: 3000 });
      expect(driver.result().toScale).toEqual([...SET_BACK, 'START']);
      expect(driver.result().dialogs).toEqual(['brew-flow']);

      await driver.press('finish');
      expect(driver.result().toScale).toEqual([...SET_BACK, 'START', 'STOP']);
      expect(driver.buttons()).toEqual({
        phase: 'done',
        side: ['tare', 'reset', 'resume', 'rate'],
        main: 'save',
      });
    });

    it('takes the bloom time with its button', async () => {
      await driver.play(filter, { to: 31_500 });
      expect(driver.buttons().side).toEqual(['tare', 'bloom']);

      await driver.press('bloom');

      const { brew, said } = driver.result();
      expect(brew.coffee_blooming_time).toBe(31);
      expect(said).toEqual(['BREW_DATA_COFFEE_BLOOMING_TIME, 0:31']);
      expect(driver.buttons().side).toEqual(['tare']);
    });

    itKnownWrong(
      'has no endless flow when the weight changes between the first two readings',
      'stores Infinity, as the time between them counts as 0, and no flow for the whole first second',
      async () => {
        await driver.play(filter, { to: 1000 });
        expect(flows().every(Number.isFinite)).toBeTrue();
      },
    );
  });

  describe('an espresso on a scale', () => {
    it('ends when the coffee stops flowing', async () => {
      await startEspresso();
      await driver.play(gap);

      const { brew, flow, toScale, said } = driver.result();
      expect(phase()).toBe('done');
      expect(flow.weight.length)
        .withContext('without the last readings')
        .toBeLessThan(gap.readings.length);
      expect(inNumbers(flow)).toEqual({
        readAt: [290, 5024089],
        weight: [290, 4146.2],
        weightBefore: [290, 4110],
        smoothed: [290, 4061.7],
        raw: [290, 4146.2],
        flow: [290, 317.322],
        flowPerSecond: [284, 316.418],
      });
      expect(brew.brew_time).toBe(33);
      expect(brew.brew_beverage_quantity).toBe(36.2);
      expect(brew.brew_quantity).toBe(0);
      expect(brew.coffee_first_drip_time).toBe(6);
      expect(said).toEqual(['LIVE.FIRST_DRIP']);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
    });

    it('runs on with the setting off', async () => {
      await startEspresso({ settings: {} });
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    it('runs on until the dose is in the cup', async () => {
      await startEspresso({ dose: 40 });
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    it('does not end within the first five seconds', async () => {
      await startEspresso();
      await driver.play(weighed(12, (second) => Math.min(20, second * 10)));
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(6);
      expect(driver.result().flow.weight.length).toBe(61);
    });

    itKnownWrong(
      'takes a first drip in the first second once',
      'takes it anew with every reading until the second is over, as its time is 0',
      async () => {
        await startEspresso({ settings: {} });
        await driver.play(weighed(3, (second) => second));
        expect(driver.result().said).toEqual(['LIVE.FIRST_DRIP']);
      },
    );
  });

  describe('an espresso with a pressure sensor', () => {
    const open = (style: PREPARATION_STYLE_TYPE, scale?: RecordedScale) =>
      driver.open({
        mode: 'form',
        style,
        scale,
        pressure: new RecordedPressure(),
        settings: {
          pressure_threshold_active: true,
          pressure_threshold_stop_shot_active: true,
          pressure_threshold_stop_shot_bar: 1.5,
        },
      });

    it('starts at the threshold and ends when the pressure is gone', async () => {
      await open(ESPRESSO);
      await driver.play({ pressure: espresso.pressure });

      const { brew, flow, toSensor } = driver.result();
      expect(phase()).toBe('done');
      expect(inNumbers(flow)).toEqual({ pressure: [220, 1336.73] });
      expect(flow.pressureFlow[0].old_pressure)
        .withContext('at the start')
        .toBe(0.52);
      expect(flow.pressureFlow.at(-1).actual_pressure)
        .withContext('at the end')
        .toBe(1.37);
      expect(brew.brew_time).toBe(27);
      expect(toSensor).toEqual(['ZERO', 'ENABLE']);
    });

    it('takes a reading above 15 bar as none', async () => {
      await open(ESPRESSO);
      await driver.play({
        pressure: [
          [100, 1],
          [200, 9],
          [300, 451],
          [400, 9],
        ],
      });
      expect(
        driver
          .result()
          .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure),
      ).toEqual([9, 0, 9]);
    });

    it('leaves the end to the scale where there is one', async () => {
      await open(ESPRESSO, new RecordedScale());
      await driver.play({
        pressure: espresso.pressure,
        readings: espresso.readings.filter(([ms]) => ms < 30_500),
      });
      expect(phase()).toBe('running');
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [269, 3791740],
        weight: [269, 3748.1],
        weightBefore: [269, 3714.2],
        smoothed: [269, 3669.3],
        raw: [269, 3748.1],
        flow: [269, 319.017],
        flowPerSecond: [266, 316.872],
        pressure: [252, 1377.37],
      });
    });

    it('neither starts nor records a pour-over', async () => {
      await open(POUR_OVER);
      await driver.play({ pressure: espresso.pressure }, { to: 12_000 });
      expect(phase()).toBe('before');

      await driver.press('start');
      await driver.play({ pressure: espresso.pressure }, { from: 12_000 });
      expect(phase()).toBe('running');
      expect(inNumbers(driver.result().flow)).toEqual({});
      expect(driver.result().toSensor).toEqual([]);
    });
  });

  describe('a Sanremo YOU', () => {
    /** What the app worked out when the weight it expected was enough. */
    const prediction = () => {
      const frame = driver
        .result()
        .flow.brewbyweight.find(
          ({ calc_exceeds_weight }) => calc_exceeds_weight,
        );
      return (
        frame && {
          grams: frame.actual_scale_weight,
          flow: rounded(frame.average_flow_rate),
          lag: frame.residual_lag_time,
        }
      );
    };

    it('starts its program, stops it once ahead of the target and records on until the coffee is dry', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight);

      const { brew, flow, toMachine, toScale, messages } = driver.result();
      expect(toMachine).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(prediction()).toEqual({ grams: 34.3, flow: 1.9, lag: 0.9 });
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(37);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(inNumbers(flow)).toEqual({
        readAt: [379, 7134124],
        weight: [379, 5365],
        weightBefore: [379, 5329.1],
        smoothed: [379, 5281.3],
        raw: [379, 5365],
        flow: [379, 360.464],
        flowPerSecond: [378, 343.834],
        pressure: [371, 2887.5],
        temperature: [371, 34503],
        water: [371, 14963],
        predictedFlow: [378, 360.97],
      });
      expect(messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
    });

    for (const { name, recording, target, at, stop, cup } of [
      {
        name: 'a fast shot',
        recording: fastShot,
        target: 36,
        at: 8257,
        stop: { grams: 31.9, flow: 4.1, lag: 0.9 },
        cup: 35.7,
      },
      {
        name: 'a shot on a scale that reports four times a second',
        recording: slowScale,
        target: 60,
        at: 46080,
        stop: { grams: 58.3, flow: 2.45, lag: 0.9 },
        cup: 60.1,
      },
      {
        name: 'a shot with a gap in the readings',
        recording: gap,
        target: 36,
        at: 30721,
        stop: { grams: 34.3, flow: 1.71, lag: 0.9 },
        cup: 36.2,
      },
    ]) {
      it(`stops ${name} once as well`, async () => {
        await startEspresso({
          machine: new SanremoStub({ stopAtWeight: target }),
        });
        await driver.play(recording);
        await driver.wait(2000);

        expect(driver.result().toMachine).toEqual([
          [0, START_P1],
          [at, STOP_P1],
        ]);
        expect(prediction()).toEqual(stop);
        expect(driver.result().brew.brew_beverage_quantity).toBe(cup);
        expect(phase()).toBe('done');
      });
    }

    it('stops earlier with a longer lag of the program', async () => {
      const stored = { brewResidualLagTimeP1: 1.5 };
      await startEspresso({
        machine: new SanremoStub({ stopAtWeight: 36, stored }),
      });
      await driver.play(stopAtWeight);

      expect(driver.result().toMachine[1]).toEqual([32368, STOP_P1]);
      expect(prediction()).toEqual({ grams: 33, flow: 2, lag: 1.5 });
    });

    it('stops at no weight without a target', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 0 }) });
      await driver.play(stopAtWeight);

      expect(driver.result().toMachine).toEqual([[0, START_P1]]);
      expect(phase()).withContext('ended by the scale').toBe('done');
    });

    it('is sent nothing when the app only records, and starts the clock itself', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await startEspresso({ machine });
      await driver.wait(3000);
      expect(driver.result().brew.brew_time).toBe(3);

      machine.pressProgram(1);
      await driver.play(stopAtWeight);

      const { brew, toMachine, messages, flow } = driver.result();
      expect(toMachine).toEqual([]);
      expect(messages).toEqual([SHOT_STARTED]);
      expect(brew.brew_time).toBe(37);
      // With the readings from the tap to the start at the machine.
      expect(flow.weight.length).toBe(409);
      expect(phase()).toBe('done');
    });

    it('is sent the stop once more when it goes on brewing, but no third time', async () => {
      unseen = [jasmine.stringContaining('Stop not confirmed')];
      const machine = new SanremoStub({ stopAtWeight: 40 });
      machine.ignoresStops = true;
      await startEspresso({ machine });
      await driver.play(lateStop);
      await driver.wait(5000);

      const { toMachine, messages } = driver.result();
      expect(toMachine.slice(1)).toEqual([
        [47821, STOP_P1],
        [50821, STOP_P1],
      ]);
      expect(messages.slice(1)).toEqual([
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_IGNORED_RESENT',
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_NOT_CONFIRMED',
      ]);
    });

    it('ends the recording with its stop when the setting is off', async () => {
      await startEspresso({
        machine: new SanremoStub({ stopAtWeight: 36 }),
        settings: {},
      });
      await driver.play(stopAtWeight);

      const { brew, flow, toMachine } = driver.result();
      expect(toMachine[1]).toEqual([33060, STOP_P1]);
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(32);
      expect(flow.weight.length).toBe(333);
      expect(flow.weight.at(-1).actual_weight).toBe(34.3);
    });

    itKnownWrong(
      'takes the weight at the stop as the amount when the setting is off',
      'keeps the weight of up to a second before',
      async () => {
        await startEspresso({
          machine: new SanremoStub({ stopAtWeight: 36 }),
          settings: {},
        });
        await driver.play(stopAtWeight);
        expect(driver.result().brew.brew_beverage_quantity).toBe(34.3);
      },
    );

    itKnownWrong(
      'is no longer read after "Done" while the coffee still drips',
      'its pressure, temperature and water go on into the finished brew',
      async () => {
        await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
        await driver.play(stopAtWeight, { to: 34_500 });
        await driver.press('finish');
        const { length } = driver.result().flow.pressureFlow;
        await driver.wait(2000);
        expect(driver.result().flow.pressureFlow.length).toBe(length);
      },
    );

    it('leaves a graph in the stored format', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight);

      const { flow } = driver.result();
      const sampleOf = (series: readonly object[]) =>
        Object.fromEntries(
          Object.entries(series[300]).map(([field, value]) => [
            field,
            typeof value === 'number' ? rounded(value) : (value as unknown),
          ]),
        );
      const timestamp = jasmine.stringMatching(/^08:00:3\d\.\d{3}$/);
      const timeOfWater = wrongToday(
        'dates its water as its pressure of the same moment',
      );
      expect({
        weight: sampleOf(flow.weight),
        realtimeFlow: sampleOf(flow.realtimeFlow),
        waterFlow: sampleOf(flow.waterFlow),
        pressureFlow: sampleOf(flow.pressureFlow),
        temperatureFlow: sampleOf(flow.temperatureFlow),
        waterDispensed: sampleOf(flow.waterDispensed),
        waterDispensedFlowSecond: sampleOf(flow.waterDispensedFlowSecond),
        brewbyweight: sampleOf(flow.brewbyweight),
      }).toEqual({
        weight: {
          timestamp,
          brew_time: '29.2',
          actual_weight: 28.7,
          old_weight: 28.5,
          actual_smoothed_weight: 28.3,
          old_smoothed_weight: 28.1,
          not_mutated_weight: 28.7,
        },
        realtimeFlow: {
          timestamp,
          brew_time: '29.2',
          smoothed_weight: 28.3,
          timestampdelta: 900,
          flow_value: 1.556,
        },
        waterFlow: { timestamp, brew_time: '29', value: 1.61 },
        pressureFlow: {
          timestamp,
          brew_time: '29.10',
          actual_pressure: 9,
          old_pressure: 9,
        },
        temperatureFlow: {
          timestamp,
          brew_time: '29.10',
          actual_temperature: 93,
          old_temperature: 93,
        },
        waterDispensed: {
          timestamp,
          brew_time: timeOfWater,
          actual: 69.5,
          old: 69.5,
        },
        waterDispensedFlowSecond: {
          timestamp,
          brew_time: timeOfWater,
          actual: 2.5,
          old: 2.5,
        },
        brewbyweight: {
          timestamp,
          brew_time: '29.3',
          target_weight: 36,
          lag_time: 0.1,
          last_flow_value: 0,
          actual_scale_weight: 28.8,
          calc_lag_time: 1,
          calc_exceeds_weight: false,
          avg_flow_lag_residual_time: 1.7,
          residual_lag_time: 0.9,
          average_flow_rate: 1.7,
          scaleType: 'DECENT',
        },
      });
    });

    itKnownWrong(
      'dates its water as its pressure of the same moment',
      'the second of the brew is always 0.0',
      async () => {
        await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
        await driver.play(stopAtWeight, { to: 20_000 });
        const { flow } = driver.result();
        expect(flow.waterDispensed.at(-1).brew_time).toBe(
          flow.pressureFlow.at(-1).brew_time,
        );
      },
    );
  });

  describe('a Meticulous', () => {
    beforeEach(async () => {
      const machine = new MeticulousStub({
        profiles: { morning: 'Morning', evening: 'Evening' },
        chosen: 'evening',
      });
      await startEspresso({ machine, scale: undefined });
      await driver.wait(35_000);
    });

    it('is recorded from the start to the end it reports, also over a pause in the flow', () => {
      const { brew, flow, toMachine, messages, waits } = driver.result();
      expect(toMachine).toEqual([
        [0, 'load evening'],
        [0, 'start'],
      ]);
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(30);
      expect(brew.brew_beverage_quantity).toBe(36);
      expect(brew.coffee_first_drip_time).toBe(8);
      // Without a series for the flow per second (see 'has a flow per second').
      expect(inNumbers(flow)).toEqual({
        readAt: [300, 4485000],
        weight: [300, 4058],
        weightBefore: [300, 4022],
        smoothed: [300, 3970],
        raw: [300, wrongToday('keeps what it weighed as the raw reading too')],
        flow: [
          300,
          wrongToday('has no flow while the coffee stops in between'),
        ],
        pressure: [300, 1940],
      });
      expect(waits).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_LOADED_SHOT_STARTING',
      ]);
      expect(messages).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      ]);
    });

    itKnownWrong(
      'names the profile it brewed with',
      'names the one that was loaded when the app connected',
      () => {
        expect(driver.result().brew.pressure_profile).toBe('Evening');
      },
    );

    itKnownWrong(
      'keeps what it weighed as the raw reading too',
      'the graph says that every reading was 0 g',
      () => {
        const { weight } = driver.result().flow;
        expect(weight.map((sample) => sample.not_mutated_weight)).toEqual(
          weight.map((sample) => sample.actual_weight),
        );
      },
    );

    itKnownWrong('has a flow per second', 'its graph has none at all', () =>
      expect(driver.result().flow.waterFlow.length).toBeGreaterThan(0),
    );

    itKnownWrong(
      'has no flow while the coffee stops in between',
      'shows the average since the start',
      () => {
        // The last second of the pause, which goes from 18 to 22 seconds.
        expect(new Set(flows().slice(210, 220))).toEqual(new Set([0]));
      },
    );
  });

  describe('waiting for the scale', () => {
    const waitForScale = async (settings: Partial<ISettings> = {}) => {
      await driver.open({
        mode: 'form',
        style: POUR_OVER,
        scale: new RecordedScale(),
        settings: {
          bluetooth_scale_listening_threshold_active: true,
          ...settings,
        },
      });
      expect(driver.buttons().main).toBe('waitForScale');
      await driver.press('waitForScale');
    };

    it('starts once with the first weight, without the start delay', async () => {
      await waitForScale({ brew_timer_start_delay_active: true });
      expect(driver.buttons()).toEqual({
        phase: 'waiting',
        side: ['tare'],
        main: 'startNow',
      });
      expect(driver.result().toScale).toEqual([...SET_BACK, ...SET_BACK]);
      expect(driver.result().messages).toEqual([
        'SMART_SCALE_LISTENING_STARTED',
      ]);

      await driver.play(filter, { to: 20_000 });

      const { brew, flow, toScale, waits } = driver.result();
      expect(phase()).toBe('running');
      expect(toScale).toEqual([...SET_BACK, ...SET_BACK, 'START']);
      expect(waits).not.toContain('STARTING_IN');
      expect(brew.brew_time).toBe(20);
      // The reading that starts the brew is not in it.
      expect(flow.weight.length).toBe(
        filter.readings.filter(([ms]) => ms < 20_000).length - 1,
      );
    });

    it('waits for as much as the setting says', async () => {
      await waitForScale({ bluetooth_scale_listening_threshold_start: 10 });
      await driver.play(filter, { to: 20_000 });

      const [first] = driver.result().flow.weight;
      expect([first.old_weight, first.actual_weight]).toEqual([10.5, 11.4]);
      expect(driver.result().brew.brew_time).toBe(19);
    });

    it('is over with "Start now"', async () => {
      await waitForScale();
      await driver.press('startNow');
      await driver.wait(3000);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(3);

      // The first weight starts nothing a second time.
      await driver.play(filter, { to: 5000 });
      expect(driver.result().brew.brew_time).toBe(8);
      expect(driver.result().toScale).toEqual([
        ...SET_BACK,
        ...SET_BACK,
        'START',
      ]);
    });
  });

  describe('an ignored weight', () => {
    const settings = { bluetooth_scale_ignore_weight_button_active: true };

    it('stays the last one before until the scale counts again', async () => {
      await start(POUR_OVER, { settings });
      await driver.play(filter, { to: 60_000 });
      const before = driver.result().flow.weight.length;
      await driver.press('ignore');
      await driver.play(filter, { from: 60_000, to: 70_000 });
      const after = driver.result().flow.weight.length;
      await driver.press('ignore');
      await driver.play(filter, { from: 70_000, to: 75_000 });

      const { flow, brew } = driver.result();
      const ignored = flow.weight.slice(before, after);
      expect(ignored.length).toBe(100);
      expect(
        new Set(ignored.map(({ actual_weight }) => actual_weight)),
      ).toEqual(new Set([366.4]));
      // The file keeps what the scale really reported.
      expect(ignored.at(-1).not_mutated_weight).toBe(462);
      expect(flow.weight[after].actual_weight).toBe(463);
      expect(brew.brew_quantity).toBe(501);
      expect(inNumbers(flow)).toEqual({
        readAt: [749, 28043373],
        weight: [749, 173612.4],
        weightBefore: [749, 173148.8],
        smoothed: [749, 172393.2],
        raw: [749, 178488.1],
        flow: [749, 5043.764],
        flowPerSecond: [740, 3672.762],
      });
    });

    it('stops no machine', async () => {
      await startEspresso({
        machine: new SanremoStub({ stopAtWeight: 36 }),
        settings,
      });
      await driver.play(stopAtWeight, { to: 30_000 });
      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 30_000 });

      const { toMachine } = driver.result();
      expect(toMachine.map(([, command]) => command)).toEqual([START_P1]);
      expect(phase()).toBe('running');
    });

    itKnownWrong(
      'counts again after a reset',
      'is ignored in the next brew too, which then records nothing',
      async () => {
        await start(POUR_OVER, { settings });
        await driver.play(filter, { to: 5000 });
        await driver.press('ignore');
        await driver.press('finish');
        await driver.press('reset');
        await driver.press('start');
        await driver.play(filter, { to: 5000 });
        expect(driver.result().flow.weight.length).toBeGreaterThan(0);
      },
    );

    itKnownWrong(
      'ends no espresso',
      'a weight that stands still counts as coffee that stopped flowing',
      async () => {
        await startEspresso({ settings: { ...ENDS_WHEN_DRY, ...settings } });
        await driver.play(stopAtWeight, { to: 28_000 });
        await driver.press('ignore');
        await driver.play(stopAtWeight, { from: 28_000, to: 31_000 });
        expect(phase()).toBe('running');
      },
    );
  });

  describe('a lifted cup', () => {
    beforeEach(async () => {
      await startEspresso({ settings: {} });
      await driver.play(espresso);
    });

    it('takes no weight below zero into the brew', () => {
      const { flow } = driver.result();
      expect(least(flow.weight.map((sample) => sample.not_mutated_weight)))
        .withContext('reported')
        .toBe(-302.2);
      expect(least(flow.weight.map((sample) => sample.actual_weight))).toBe(0);
      expect(inNumbers(flow)).toEqual({
        readAt: [331, 5747906],
        weight: [331, 5031.1],
        weightBefore: [331, 5015.5],
        smoothed: [
          331,
          wrongToday('leaves the smoothed weight above zero as well'),
        ],
        raw: [331, -2856.4],
        flow: [331, wrongToday('has no flow below zero')],
        flowPerSecond: [323, 314.453],
      });
    });

    itKnownWrong(
      'leaves the smoothed weight above zero as well',
      'it follows the scale down to -260 g',
      () => {
        const { weight } = driver.result().flow;
        expect(
          least(weight.map((sample) => sample.actual_smoothed_weight)),
        ).toBe(0);
      },
    );

    itKnownWrong(
      'has no flow below zero',
      'up to 334 g a second flow out of the cup',
      () => expect(least(flows())).toBe(0),
    );

    itKnownWrong(
      'leaves the amount as it was in the cup',
      'the scale passes 30.5 g on its way below zero, which is taken as the amount',
      () => {
        expect(driver.result().brew.brew_beverage_quantity).toBeCloseTo(34, 0);
      },
    );
  });

  describe('a scale that comes back', () => {
    let scale: RecordedScale;

    const startShot = (settings: Partial<ISettings> = ENDS_WHEN_DRY) => {
      scale = new RecordedScale();
      return startEspresso({
        machine: new SanremoStub({ stopAtWeight: 36 }),
        scale,
        settings,
      });
    };
    /** A shot whose scale is away between the two seconds, while the coffee flows on. */
    const interrupted = async (
      from: number,
      to: number,
      settings?: Partial<ISettings>,
    ) => {
      await startShot(settings);
      await driver.play(stopAtWeight, { to: from * 1000 });
      await driver.disconnectScale();
      await driver.wait((to - from) * 1000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: to * 1000 });
    };
    /** What the machine got after its start. */
    const stops = () => driver.result().toMachine.slice(1);

    it('goes on with the recording untared, and the machine is stopped once', async () => {
      await startShot();
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      await driver.wait(3000);
      expect(phase()).toBe('running');
      expect(driver.buttons().side).not.toContain('tare');

      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 23_000 });

      const { brew, flow, toMachine, toScale } = driver.result();
      expect(toMachine.map(([, command]) => command)).toEqual([
        START_P1,
        STOP_P1,
      ]);
      expect(toMachine[1][0]).toBe(33060);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(37);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      // What the scale has forgotten in the gap begins with 0 g again.
      const begunAgain = wrongToday(
        'has no flow below zero when the scale comes back',
      );
      expect(inNumbers(flow)).toEqual({
        readAt: [349, 6490227],
        weight: [349, 4918.9],
        weightBefore: [349, begunAgain],
        smoothed: [349, begunAgain],
        raw: [349, 4918.9],
        flow: [349, begunAgain],
        flowPerSecond: [348, begunAgain],
        pressure: [371, 2887.5],
        temperature: [371, 34503],
        water: [371, 14963],
        predictedFlow: [348, 365.14],
      });
    });

    itKnownWrong(
      'has no flow below zero when the scale comes back',
      'the coffee is smoothed from 0 g again and seems to flow back',
      async () => {
        await interrupted(28, 29);
        expect(least(flows())).toBe(0);
      },
    );

    itKnownWrong(
      'still stops the machine with more than the dose in the cup',
      'with that flow below zero the shot counts as ended, and the machine runs on',
      async () => {
        await interrupted(28, 29);
        expect(stops()).toEqual([[33060, STOP_P1]]);
      },
    );

    itKnownWrong(
      'stops the machine no earlier than without the gap',
      'what came in the gap counts as the flow of one reading, so the stop comes two seconds early',
      async () => {
        await interrupted(28, 31, {
          bluetooth_scale_espresso_stop_on_no_weight_change: false,
        });
        expect(stops()).toEqual([[33060, STOP_P1]]);
      },
    );

    itKnownWrong(
      'still stops the machine when more than ten grams came in the gap',
      'every weight after it is refused as a jump, so the machine is never stopped',
      async () => {
        await interrupted(22, 31);
        expect(stops().length).toBe(1);
      },
    );

    it('stops the machine no second time when it comes back after the stop', async () => {
      await startShot();
      await driver.play(stopAtWeight, { to: 34_000 });
      await driver.disconnectScale();
      await driver.wait(1000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 35_000 });

      expect(driver.result().toMachine.map(([, command]) => command)).toEqual([
        START_P1,
        STOP_P1,
      ]);
      expect(phase()).toBe('done');
    });

    it('is not replaced by another one where two are set up', async () => {
      const known = (id: string): IKnownBluetoothDevice => ({
        id,
        name: id,
        label: '',
        kind: BluetoothTypes.SCALE,
        type: ScaleType.DECENT,
        last_connected: 0,
        platform: 'android',
      });
      await startShot({
        ...ENDS_WHEN_DRY,
        scale_setups: [
          { id: 'scale', role: 'espresso' },
          { id: 'other', role: 'filter' },
        ],
        known_bluetooth_devices: [known('scale'), known('other')],
      });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      const { length } = driver.result().flow.weight;
      await driver.connectScale(new RecordedScale('other'));
      await driver.play(stopAtWeight, { from: 23_000 });

      expect(driver.result().flow.weight.length).toBe(length);
      expect(phase()).toBe('running');
    });
  });

  it('is over once the form is left, also in the middle of a shot', async () => {
    await startEspresso({
      machine: new SanremoStub({ stopAtWeight: 36 }),
      pressure: new RecordedPressure(),
    });
    await driver.play(stopAtWeight, { to: 20_000 });
    await driver.leave();
    const left = driver.result();
    expect(left.messages).toEqual([SHOT_STARTED, 'PAGE_BREW_DISCARD_CONFIRM']);
    expect(left.toScale).toEqual([...SET_BACK, 'START', 'STOP']);
    expect(left.toMachine).toEqual([[0, START_P1]]);
    expect(left.toSensor.at(-1)).toBe('DISABLE');

    // The coffee flows on, past the weight the app would have stopped it at.
    await driver.play(stopAtWeight, { from: 20_000 });
    await driver.wait(5000);
    expect(driver.result()).toEqual(left);
    expect(driver.running()).toEqual([]);
  });

  it('joins a brew that was opened before the scale connected', async () => {
    await driver.open({
      mode: 'form',
      style: ESPRESSO,
      settings: ENDS_WHEN_DRY,
      dose: 18,
    });
    expect(driver.buttons().side).toEqual([]);
    await driver.connectScale(new RecordedScale());
    expect(driver.buttons().side).toEqual(['tare']);
    await driver.press('start');
    await driver.play(stopAtWeight);

    const { flow, toScale } = driver.result();
    expect(phase()).toBe('done');
    expect(flow.weight.length).toBe(379);
    // It is not set back as one that is there when the brew is opened.
    expect(toScale).toEqual(['START', 'STOP']);
  });

  describe('something put on the scale', () => {
    const play = async (style: PREPARATION_STYLE_TYPE) => {
      await start(style);
      await driver.play(loadPutOn);
      // It lay there from the third to the sixth second.
      return driver
        .result()
        .flow.weight.slice(26, 48)
        .map(({ actual_weight }) => actual_weight);
    };

    it('is no coffee for an espresso, which takes no jump of more than ten grams', async () => {
      expect(new Set(await play(ESPRESSO))).toEqual(new Set([11.3]));
      expect(driver.result().brew.brew_beverage_quantity).toBe(51.7);
      const withTheLoad = wrongToday('is no flow for an espresso either');
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [279, 4178593],
        weight: [279, 7169.8],
        weightBefore: [279, 7134.4],
        smoothed: [279, withTheLoad],
        raw: [279, 7711.5],
        flow: [279, withTheLoad],
        flowPerSecond: [277, withTheLoad],
      });
    });

    itKnownWrong(
      'is no flow for an espresso either',
      'it is in the smoothed weight, so 45 g a second flow in and 26 g out again',
      async () => {
        await play(ESPRESSO);
        // The recorded weight rises by eleven grams a second at the most.
        expect(Math.max(...flows())).toBeLessThan(15);
      },
    );

    it('is water for a pour-over', async () => {
      expect(Math.max(...(await play(POUR_OVER)))).toBe(44.6);
      expect(driver.result().brew.brew_quantity).toBe(51.7);
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [279, 4178593],
        weight: [279, 7711.5],
        weightBefore: [279, 7659.6],
        smoothed: [279, 7590],
        raw: [279, 7711.5],
        flow: [279, 486.611],
        flowPerSecond: [277, 410.526],
      });
    });
  });

  describe('a brew that saves itself', () => {
    beforeEach(async () => {
      await startEspresso({
        settings: {
          ...ENDS_WHEN_DRY,
          brew_save_automatic_active: true,
          brew_save_automatic_active_delay: 4,
        },
      });
      await driver.play(gap);
      expect(driver.result().messages).toEqual(['SAVING_BREW_COUNTDOWN']);
    });

    /** What is rejected meanwhile without anybody handling it. */
    const rejectedWhile = async (run: () => Promise<void>) => {
      const rejected: string[] = [];
      await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
        await run();
        rejected.push(...uncaught.calls.allArgs().map(String));
      });
      return rejected;
    };

    itKnownWrong(
      'closes nothing but what is open once it has saved itself',
      'also the maximised controls, which were never open, and Ionic refuses that',
      async () =>
        expect(await rejectedWhile(() => driver.wait(6500))).toEqual([]),
    );

    it('is stored once with its graph after the countdown, and the form closes', async () => {
      await driver.wait(3500);
      expect(driver.result().brews).toEqual([]);

      expect(await rejectedWhile(() => driver.wait(3000))).toEqual(
        wrongToday('closes nothing but what is open once it has saved itself'),
      );
      const { brews, closed } = driver.result();
      expect(closed).toBeTrue();
      expect(brews.length).toBe(1);
      const [{ brew, flow }] = brews;
      expect(brew).toEqual(
        jasmine.objectContaining({
          method_of_preparation: 'method',
          grind_weight: 18,
          brew_time: 33,
          brew_beverage_quantity: 36.2,
          coffee_first_drip_time: 6,
          flow_profile: `brews/${brew.config.uuid}_flow_profile.json`,
        }),
      );
      expect(inNumbers(flow).weight).toEqual([290, 4146.2]);
    });

    itKnownWrong(
      'stays unsaved when it goes on before the countdown is over',
      'the countdown goes on as well and saves the running brew',
      async () => {
        await driver.press('resume');
        // The coffee flows on, or the brew would end anew. Saved in the
        // middle it starts one more countdown, which is over by the end.
        const more = weighed(10, (second) => 37 + 2 * second);
        await rejectedWhile(() => driver.play(more));
        expect(driver.result().brews).toEqual([]);
      },
    );

    itKnownWrong(
      'stops the countdown once the form is left',
      'it goes on, and at its end the views of a brew are closed',
      async () => {
        await driver.leave();
        await driver.wait(1000);
        expect(driver.running()).toEqual([]);
        await rejectedWhile(() => driver.wait(5000));
      },
    );

    it('stays open and unsaved when the countdown is cancelled', async () => {
      await driver.answerSaveCountdown('cancel');
      await driver.wait(6000);
      expect(driver.result().brews).toEqual([]);
      expect(driver.result().closed).toBeFalse();
      expect(driver.result().brew.brew_beverage_quantity).toBe(36.2);

      await driver.press('save');
      expect(driver.result().brews.length).toBe(1);
      expect(driver.result().closed).toBeTrue();
    });
  });

  describe('the start delay', () => {
    let scale: RecordedScale;

    beforeEach(async () => {
      scale = new RecordedScale();
      await driver.open({
        mode: 'form',
        style: POUR_OVER,
        scale,
        settings: {
          brew_timer_start_delay_active: true,
          brew_timer_start_delay_time: 3,
        },
      });
    });

    it('counts down after a tap on "Start"', async () => {
      const tapped = Date.now();
      await driver.press('start');

      expect(Date.now() - tapped).toBe(3000);
      expect(driver.result().waits).toEqual([
        'STARTING_IN',
        'STARTING_IN',
        'STARTING_IN',
      ]);
      expect(driver.result().brew.brew_time).toBe(0);
      expect(phase()).toBe('running');
    });

    it('is left out for the button of the scale', async () => {
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(1000);

      expect(driver.result().waits).toEqual([]);
      expect(driver.result().brew.brew_time).toBe(1);
      expect(phase()).toBe('running');
    });
  });

  it('keeps a pause with the graph and records on with the same scale', async () => {
    await start(POUR_OVER);
    await driver.play(filter, { to: 40_000 });
    await driver.press('finish');
    await driver.wait(10_000);
    expect(driver.result().brew.brew_time).toBe(40);
    await driver.press('resume');
    await driver.play(filter, { from: 40_000, to: 60_000 });

    const { brew, flow, toScale } = driver.result();
    // Just under the second, so that a mark set in it comes after the pause.
    expect(flow.pauses).toEqual([{ start: 39.999, duration: 10 }]);
    expect(brew.brew_time).toBe(60);
    expect(brew.brew_quantity).toBe(355.8);
    expect(toScale).toEqual([...SET_BACK, 'START', 'STOP', 'START']);
    expect(phase()).toBe('running');
    expect(inNumbers(flow)).toEqual({
      readAt: [600, 19986826],
      weight: [600, 113171.4],
      weightBefore: [600, 112805],
      smoothed: [600, 112329.5],
      raw: [600, 113171.4],
      flow: [600, 3600.7],
      flowPerSecond: [590, 3250.407],
    });
  });

  it('follows the buttons of the scale as those of the app', async () => {
    const scale = new RecordedScale();
    await driver.open({ mode: 'form', style: POUR_OVER, scale });
    const recorded = () => driver.result().flow.weight.length;

    scale.pressButton(SCALE_TIMER_COMMAND.START);
    await driver.play(filter, { to: 10_000 });
    expect([phase(), recorded()]).toEqual(['running', 100]);

    scale.pressButton(SCALE_TIMER_COMMAND.STOP);
    await driver.wait(1000);
    expect([phase(), recorded()]).toEqual(['done', 100]);

    // One button that starts and stops resumes and pauses.
    scale.pressButton(null);
    await driver.play(filter, { from: 10_000, to: 15_000 });
    expect([phase(), recorded()]).toEqual(['running', 150]);
    scale.pressButton(null);
    await driver.wait(1000);
    expect([phase(), recorded()]).toEqual(['done', 150]);

    // The timer of the scale runs already, so it is not started again.
    expect(driver.result().toScale).toEqual([...SET_BACK, 'STOP', 'STOP']);

    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    await driver.wait(1000);
    expect(driver.result().messages).toEqual([
      'SCALE_RESET_TRIGGERED_DESCRIPTION',
    ]);
    expect([phase(), recorded()]).toEqual(['before', 0]);
  });

  it('weighs the water and the coffee with the two cells of a scale', async () => {
    const scale = new RecordedScale('scale', { twoCells: true });
    await start(POUR_OVER, { scale });
    // 10 g of water and 8 g of coffee a second.
    for (let tenth = 1; tenth <= 200; tenth++) {
      scale.put({ brew: tenth, secondCell: tenth * 0.8 });
      await driver.wait(100);
    }

    const { brew, flow } = driver.result();
    expect(brew.brew_quantity).toBe(200);
    expect(brew.brew_beverage_quantity).toBe(160);
    expect(inNumbers(flow)).toEqual({
      readAt: [200, 1990000],
      weight: [200, 20100],
      weightBefore: [200, 19900],
      smoothed: [200, 19645],
      raw: [200, 20100],
      flow: [200, 1955.932],
      flowPerSecond: [199, 1895.75],
      secondWeight: [200, 16080],
      secondFlow: [200, 1564.827],
    });
  });

  describe('a reset', () => {
    let before: ReturnType<typeof inNumbers>;

    beforeEach(async () => {
      const scale = new RecordedScale();
      await startEspresso({ scale });
      await driver.play(fastShot);
      expect(phase()).toBe('done');
      before = inNumbers(driver.result().flow);
      scale.put({ brew: 0 });
      await driver.press('reset');
    });

    it('sets the scale back and empties the times and the graph for the next brew', async () => {
      const { brew, flow, toScale } = driver.result();
      expect(phase()).toBe('before');
      expect([brew.brew_time, brew.coffee_first_drip_time]).toEqual([0, 0]);
      expect(inNumbers(flow)).toEqual({});
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP', ...SET_BACK]);

      await driver.press('start');
      await driver.play(gap);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(36.2);
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [290, 5024089],
        weight: [290, 4146.2],
        weightBefore: [290, 4110],
        smoothed: [290, 4061.7],
        raw: [290, 4146.2],
        flow: [290, 317.322],
        flowPerSecond: wrongToday(
          'leaves nothing of the brew before in the next one',
        ),
      });
    });

    itKnownWrong(
      'leaves nothing of the brew before in the next one',
      'its graph begins with the flows of the last second before the reset',
      async () => {
        await driver.press('start');
        await driver.play(fastShot);
        expect(inNumbers(driver.result().flow)).toEqual(before);
      },
    );

    itKnownWrong(
      'starts the next brew with the first second',
      'its first reading still has the last second of the brew before',
      async () => {
        await driver.press('start');
        await driver.play(gap, { to: 3000 });
        expect(driver.result().flow.weight[0].brew_time).toBe('0.0');
      },
    );
  });
});

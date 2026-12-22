import { BrewFlow } from '../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import {
  BrewSessionDriver,
  brewSessionDriver,
  Recording,
} from './brew-session-driver';
import { MeticulousStub, SanremoStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import cupRemoved from './recordings/cup-removed.json';
import espresso from './recordings/espresso.json';
import fastShot from './recordings/fast-shot.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import lateStop from './recordings/late-stop.json';
import loadPutOn from './recordings/load-put-on.json';
import slowScale from './recordings/slow-scale.json';
import stopAtWeight from './recordings/stop-at-weight.json';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** "Stop when the weight no longer changes" is on, so an espresso ends once it is dry. */
const ENDS_WHEN_DRY: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: true,
};

const START_P1 = 'GET /api/action/p1/start';
const STOP_P1 = '{"key":220,"id":1,"value":0}';
const SHOT_STARTED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_STARTED';
const SHOT_ENDED = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.SHOT_ENDED';

/** What a scale is told when a brew is opened or reset. */
const SET_BACK = ['TARE', 'STOP', 'RESET'];

/**
 * Stands in for a number that is wrong today. An itKnownWrong() says what is
 * right, and it alone turns red once the number is.
 */
const WRONG_TODAY = jasmine.any(Number);

const rounded = (value: number) => Number(value.toFixed(3));
const least = (values: readonly number[]) => Math.min(...values);

/**
 * A series in two numbers: how many samples it has, and their sum, which any
 * other sample changes.
 */
function counted(values: readonly number[]): [count: number, sum: number] {
  return [values.length, rounded(values.reduce((a, b) => a + b, 0))];
}

/**
 * The flow with each reading. The second one is 0 here: where a brew begins
 * with a weight it is endless today, which an itKnownWrong() describes.
 */
const flowOf = (samples: BrewFlow['realtimeFlow']) =>
  samples.map(({ flow_value }, index) => (index === 1 ? 0 : flow_value));

/** Every series of a graph that has samples. */
function inNumbers(flow: BrewFlow): Record<string, [number, number]> {
  const clock = (time: string) => Date.parse(`2026-01-15T${time}`);
  const series = {
    // Milliseconds since the first reading.
    readAt: flow.weight.map(
      ({ timestamp }) => clock(timestamp) - clock(flow.weight[0].timestamp),
    ),
    weight: flow.weight.map((sample) => sample.actual_weight),
    weightBefore: flow.weight.map((sample) => sample.old_weight),
    smoothed: flow.weight.map((sample) => sample.actual_smoothed_weight),
    raw: flow.weight.map((sample) => sample.not_mutated_weight),
    flow: flowOf(flow.realtimeFlow),
    // The first second is 0 here too: with an endless flow in it, it has none today.
    flowPerSecond: flow.waterFlow.map(({ brew_time, value }) =>
      brew_time === '0' ? 0 : value,
    ),
    secondWeight: flow.weightSecond.map((sample) => sample.actual_weight),
    secondFlow: flowOf(flow.realtimeFlowSecond),
    pressure: flow.pressureFlow.map((sample) => sample.actual_pressure),
    temperature: flow.temperatureFlow.map(
      (sample) => sample.actual_temperature,
    ),
    water: flow.waterDispensed.map((sample) => sample.actual),
    predictedFlow: flow.brewbyweight.map((frame) => frame.average_flow_rate),
  };
  return Object.fromEntries(
    Object.entries(series)
      .filter(([, values]) => values.length > 0)
      .map(([name, values]) => [name, counted(values)]),
  );
}

/** A scale that reports every tenth of a second what `grams` says for it. */
function weighed(
  seconds: number,
  grams: (second: number) => number,
): Recording {
  return {
    readings: Array.from({ length: seconds * 10 }, (_, tenth) => [
      tenth * 100,
      Math.round(grams(tenth / 10) * 10) / 10,
    ]),
  };
}

/**
 * Pins what a brew does today, before the parts that run it are built anew:
 * recorded readings and taps go in, and the brew, the commands to the devices
 * and the messages come out. The numbers are those of the code as it was.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  /** An error the app is expected to log. */
  let expectedError: RegExp | undefined;

  beforeEach(() => {
    driver = brewSessionDriver();
    expectedError = undefined;
  });

  afterEach(() => {
    const logged = driver.close();
    expect(logged.filter((error) => !expectedError?.test(error)))
      .withContext('logged errors')
      .toEqual([]);
  });

  const phase = () => driver.buttons().phase;
  /** The flow with each reading, in grams a second. */
  const flows = () =>
    driver.result().flow.realtimeFlow.map(({ flow_value }) => flow_value);

  describe('a pour-over on a scale', () => {
    beforeEach(async () => {
      await driver.open({
        mode: 'form',
        style: POUR_OVER,
        scale: new RecordedScale(),
        settings: ENDS_WHEN_DRY,
      });
      await driver.press('start');
    });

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
      expect(changes).toEqual([WRONG_TODAY, 13, 32, 43, 52, 86, 99, 109]);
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
    const start = async (settings: Partial<ISettings>, dose = 18) => {
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale: new RecordedScale(),
        settings,
        dose,
      });
      await driver.press('start');
    };

    it('ends when the coffee stops flowing', async () => {
      await start(ENDS_WHEN_DRY);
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
      await start({});
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    it('runs on until the dose is in the cup', async () => {
      await start(ENDS_WHEN_DRY, 40);
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    it('does not end within the first five seconds', async () => {
      await start(ENDS_WHEN_DRY);
      await driver.play(weighed(12, (second) => Math.min(20, second * 10)));
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(6);
      expect(driver.result().flow.weight.length).toBe(61);
    });

    itKnownWrong(
      'takes a first drip in the first second once',
      'takes it anew with every reading until the second is over, as its time is 0',
      async () => {
        await start({});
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
    const start = async (
      machine: SanremoStub,
      settings: Partial<ISettings> = ENDS_WHEN_DRY,
    ) => {
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        machine,
        scale: new RecordedScale(),
        settings,
        dose: 18,
      });
      await driver.press('start');
    };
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
      await start(new SanremoStub({ stopAtWeight: 36 }));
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
        await start(new SanremoStub({ stopAtWeight: target }));
        await driver.play(recording);
        await driver.wait(2000);

        expect(driver.result().toMachine).toEqual([
          [jasmine.any(Number), START_P1],
          [at, STOP_P1],
        ]);
        expect(prediction()).toEqual(stop);
        expect(driver.result().brew.brew_beverage_quantity).toBe(cup);
        expect(phase()).toBe('done');
      });
    }

    it('stops earlier with a longer lag of the program', async () => {
      const stored = { brewResidualLagTimeP1: 1.5 };
      await start(new SanremoStub({ stopAtWeight: 36, stored }));
      await driver.play(stopAtWeight);

      expect(driver.result().toMachine[1]).toEqual([32368, STOP_P1]);
      expect(prediction()).toEqual({ grams: 33, flow: 2, lag: 1.5 });
    });

    it('stops at no weight without a target', async () => {
      await start(new SanremoStub({ stopAtWeight: 0 }));
      await driver.play(stopAtWeight);

      expect(driver.result().toMachine).toEqual([[0, START_P1]]);
      expect(phase()).withContext('ended by the scale').toBe('done');
    });

    it('is sent nothing when the app only records, and starts the clock itself', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await start(machine);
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
      expectedError = /Stop not confirmed/;
      const machine = new SanremoStub({ stopAtWeight: 40 });
      machine.ignoresStops = true;
      await start(machine);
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
      await start(new SanremoStub({ stopAtWeight: 36 }), {});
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
        await start(new SanremoStub({ stopAtWeight: 36 }), {});
        await driver.play(stopAtWeight);
        expect(driver.result().brew.brew_beverage_quantity).toBe(34.3);
      },
    );

    itKnownWrong(
      'is no longer read after "Done" while the coffee still drips',
      'its pressure, temperature and water go on into the finished brew',
      async () => {
        await start(new SanremoStub({ stopAtWeight: 36 }));
        await driver.play(stopAtWeight, { to: 34_500 });
        await driver.press('finish');
        const { length } = driver.result().flow.pressureFlow;
        await driver.wait(2000);
        expect(driver.result().flow.pressureFlow.length).toBe(length);
      },
    );

    it('leaves a graph in the stored format', async () => {
      await start(new SanremoStub({ stopAtWeight: 36 }));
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
          brew_time: jasmine.any(String),
          actual: 69.5,
          old: 69.5,
        },
        waterDispensedFlowSecond: {
          timestamp,
          brew_time: jasmine.any(String),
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
        await start(new SanremoStub({ stopAtWeight: 36 }));
        await driver.play(stopAtWeight, { to: 20_000 });
        const { flow } = driver.result();
        expect(flow.waterDispensed.at(-1).brew_time).toBe(
          flow.pressureFlow.at(-1).brew_time,
        );
      },
    );
  });

  describe('a shot in the barista mode', () => {
    let scale: RecordedScale;

    const open = async (
      machine: SanremoStub,
      settings: Partial<ISettings> = ENDS_WHEN_DRY,
      tareTakes = 0,
    ) => {
      scale = new RecordedScale('scale', { tareTakes });
      await driver.open({
        mode: 'barista',
        style: ESPRESSO,
        machine,
        scale,
        // Saving by itself is for the form: a shot is always recorded.
        settings: { ...settings, brew_save_automatic_active: true },
      });
    };

    it('is recorded with its graph, stops at the weight of its program and teaches its lag', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open(machine);
      scale.put({ vessel: 84 });
      await driver.wait(500);
      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      expect(driver.result().toMachine).toEqual([[33060, STOP_P1]]);

      await driver.wait(3000);
      expect(driver.result().machine).toEqual({
        stopAtWeightP1: 36,
        residualLagTimeP1: 0.85,
      });

      // The next cup, and a shot that uses the new lag.
      scale.put({ vessel: 91, brew: 0 });
      await driver.wait(2000);
      machine.pressProgram(1);
      await driver.play(fastShot);
      expect(driver.result().toMachine[1]).toEqual([8369, STOP_P1]);

      await driver.wait(3000);
      const { shots, toScale, messages, machine: stored } = driver.result();
      expect(stored).toEqual({ stopAtWeightP1: 36, residualLagTimeP1: 0.8 });
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          pressure_profile: 'P1',
          method_of_preparation: 'method',
          brew_time: 37,
          brew_beverage_quantity: 35.9,
          desired_beverage_quantity: 36,
          water_volume_intake: 78.8,
          stopped_by_weight: true,
        }),
        jasmine.objectContaining({
          pressure_profile: 'P1',
          method_of_preparation: 'method',
          brew_time: 10,
          brew_beverage_quantity: 35.7,
          desired_beverage_quantity: 36,
          water_volume_intake: 17,
          stopped_by_weight: true,
        }),
      ]);
      expect(shots.map(({ flow }) => inNumbers(flow))).toEqual([
        {
          readAt: [376, 7021026],
          weight: [376, 5365],
          weightBefore: [376, 5329.1],
          smoothed: [376, 5281.3],
          raw: [376, 5365],
          flow: [376, 360.797],
          flowPerSecond: [371, 348.763],
          pressure: [375, 2923.5],
          temperature: [375, 34875],
          water: [375, 15391.2],
          predictedFlow: [306, 361.05],
        },
        {
          readAt: [108, 574648],
          weight: [108, 2139.6],
          weightBefore: [108, 2103.9],
          smoothed: [108, 2056],
          raw: [108, 2139.6],
          flow: [108, WRONG_TODAY],
          flowPerSecond: [WRONG_TODAY, 328.394],
          pressure: [107, 703.5],
          temperature: [107, 9951],
          water: [107, 868.6],
          predictedFlow: [37, 99.7],
        },
      ]);
      // Each cup is tared when its shot starts; after it the scale is set back.
      const shot = ['TARE', 'START', 'STOP', ...SET_BACK];
      expect(toScale).toEqual([...SET_BACK, ...shot, ...shot]);
      expect(messages).toEqual([
        SHOT_STARTED,
        SHOT_ENDED,
        SHOT_STARTED,
        SHOT_ENDED,
      ]);
    });

    it('is stopped by no weight in its first six seconds', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open(machine);
      machine.pressProgram(1);
      await driver.play(
        weighed(30, (second) =>
          second >= 2 && second < 5
            ? 60
            : Math.min(38, Math.max(0, (second - 7) * 2)),
        ),
      );
      expect(driver.result().toMachine).toEqual([[24000, STOP_P1]]);
    });

    it('takes no jump of more than five grams after them', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open(machine);
      machine.pressProgram(1);
      const coffee = (second: number) => Math.max(0, second - 7);
      await driver.play(
        weighed(15, (second) =>
          second >= 10 && second < 12 ? coffee(second) + 7 : coffee(second),
        ),
      );
      const recorded = driver
        .result()
        .flow.weight.map(({ actual_weight, not_mutated_weight }) => [
          actual_weight,
          not_mutated_weight,
        ]);
      expect(
        recorded.filter(([weight, reading]) => weight !== reading),
      ).toEqual(Array.from({ length: 20 }, (_, i) => [2.9, 10 + i / 10]));
    });

    it('tares again when the cup is exchanged in the first six seconds, at most once a second', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open(machine);
      scale.put({ vessel: 84 });
      await driver.wait(500);
      machine.pressProgram(1);
      await driver.wait(1000);
      const tares = () =>
        driver.result().toScale.filter((command) => command === 'TARE').length -
        1;
      const taresPerReading = async (readings: number) => {
        const counts: number[] = [];
        for (let reading = 0; reading < readings; reading++) {
          await driver.wait(100);
          counts.push(tares());
        }
        return counts;
      };
      expect(tares()).withContext('for the cup at the start').toBe(1);

      scale.put({ vessel: 0 });
      expect(await taresPerReading(6)).toEqual([1, 1, 1, 2, 2, 2]);
      scale.put({ vessel: 120 });
      expect(await taresPerReading(10)).toEqual([2, 2, 2, 2, 2, 2, 2, 3, 3, 3]);
      expect(driver.result().flow.weight.at(-1).actual_weight).toBe(0);
    });

    it('is recorded in a browser too, where there is no scale', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await driver.open({
        mode: 'barista',
        style: ESPRESSO,
        machine,
        settings: ENDS_WHEN_DRY,
        inBrowser: true,
      });
      machine.pressProgram(1);
      await driver.wait(8000);
      machine.endShot();
      await driver.wait(3000);

      expect(
        driver
          .result()
          .shots.map(({ brew }) => [brew.pressure_profile, brew.brew_time]),
      ).toEqual([['P1', 8]]);
    });

    itKnownWrong(
      'has no flow below zero when the scale takes a moment to tare the cup',
      'what it still reports of the cup flows in and then out again',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
        await open(machine, ENDS_WHEN_DRY, 300);
        scale.put({ vessel: 84 });
        await driver.wait(500);
        machine.pressProgram(1);
        await driver.wait(3000);
        expect(least(flows())).toBe(0);
      },
    );

    itKnownWrong(
      'leaves the lag of a program without a target as it is',
      'every weight is enough for 0 g, so its lag goes up to two seconds',
      async () => {
        const machine = new SanremoStub();
        await open(machine);
        machine.pressProgram(4);
        await driver.play(fastShot, { to: 8300 });
        machine.endShot();
        await driver.play(fastShot, { from: 8300 });
        await driver.wait(3000);
        expect(driver.result().machine).toEqual({});
      },
    );

    itKnownWrong(
      'learns nothing from a cup that was lifted',
      'takes what the scale shows without the cup as the end of the shot',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 60 } });
        await open(machine);
        machine.pressProgram(1);
        await driver.play(cupRemoved);
        await driver.wait(3000);
        expect(driver.result().machine).toEqual({ stopAtWeightP1: 60 });
      },
    );

    itKnownWrong(
      'learns nothing from a stop the machine did not take',
      'the coffee that ran on counts as its lag',
      async () => {
        expectedError = /Stop not confirmed/;
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 40 } });
        machine.ignoresStops = true;
        await open(machine);
        machine.pressProgram(1);
        await driver.play(lateStop);
        machine.endShot();
        await driver.wait(8000);
        expect(driver.result().machine).toEqual({ stopAtWeightP1: 40 });
      },
    );

    itKnownWrong(
      'is one shot with all its coffee when the setting is off',
      'ends with the stop, and the machine still running then counts as another shot',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
        await open(machine, {});
        machine.pressProgram(1);
        await driver.play(fastShot);
        await driver.wait(3000);
        expect(
          driver.result().shots.map(({ brew }) => brew.brew_beverage_quantity),
        ).toEqual([35.7]);
      },
    );

    itKnownWrong(
      'weighs nothing without a scale',
      'keeps the weight of the shot before',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
        await open(machine);
        machine.pressProgram(1);
        await driver.play(fastShot);
        await driver.wait(3000);
        await driver.disconnectScale();
        machine.pressProgram(1);
        await driver.wait(20_000);
        machine.endShot();
        await driver.wait(3000);
        expect(
          driver.result().shots.map(({ brew }) => brew.brew_beverage_quantity),
        ).toEqual([35.7, 0]);
      },
    );
  });

  describe('a Meticulous', () => {
    beforeEach(async () => {
      const machine = new MeticulousStub({
        profiles: { morning: 'Morning', evening: 'Evening' },
        chosen: 'evening',
      });
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        machine,
        settings: ENDS_WHEN_DRY,
        dose: 18,
      });
      await driver.press('start');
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
      // The flow per second is missing, which is wrong today as well.
      expect(inNumbers(flow)).toEqual(
        jasmine.objectContaining({
          readAt: [300, 4485000],
          weight: [300, 4058],
          weightBefore: [300, 4022],
          smoothed: [300, 3970],
          raw: [300, WRONG_TODAY],
          flow: [300, WRONG_TODAY],
          pressure: [300, 1940],
        }),
      );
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

    itKnownWrong(
      'has a flow per second, and none while the coffee stops in between',
      'has no flow per second, and shows the average since the start in the pause',
      () => {
        expect(driver.result().flow.waterFlow.length).toBeGreaterThan(0);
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
    const start = async (
      style: PREPARATION_STYLE_TYPE,
      settings: Partial<ISettings>,
      machine?: SanremoStub,
    ) => {
      await driver.open({
        mode: 'form',
        style,
        machine,
        scale: new RecordedScale(),
        settings: {
          bluetooth_scale_ignore_weight_button_active: true,
          ...settings,
        },
        dose: 18,
      });
      await driver.press('start');
    };

    it('stays the last one before until the scale counts again', async () => {
      await start(POUR_OVER, {});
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
      await start(ESPRESSO, {}, new SanremoStub({ stopAtWeight: 36 }));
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
        await start(POUR_OVER, {});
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
        await start(ESPRESSO, ENDS_WHEN_DRY);
        await driver.play(stopAtWeight, { to: 28_000 });
        await driver.press('ignore');
        await driver.play(stopAtWeight, { from: 28_000, to: 31_000 });
        expect(phase()).toBe('running');
      },
    );
  });

  describe('a lifted cup', () => {
    beforeEach(async () => {
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale: new RecordedScale(),
      });
      await driver.press('start');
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
        smoothed: [331, WRONG_TODAY],
        raw: [331, -2856.4],
        flow: [331, WRONG_TODAY],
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
    const start = async (settings: Partial<ISettings>, target = 36) => {
      const scale = new RecordedScale();
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        machine: new SanremoStub({ stopAtWeight: target }),
        scale,
        settings: { ...ENDS_WHEN_DRY, ...settings },
        dose: 18,
      });
      await driver.press('start');
      return scale;
    };
    /** A shot whose scale is away between the two seconds, while the coffee flows on. */
    const interrupted = async (
      from: number,
      to: number,
      settings: Partial<ISettings> = {},
    ) => {
      const scale = await start(settings);
      await driver.play(stopAtWeight, { to: from * 1000 });
      await driver.disconnectScale();
      await driver.wait((to - from) * 1000);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: to * 1000 });
    };
    /** What the machine got after its start. */
    const stops = () => driver.result().toMachine.slice(1);

    it('goes on with the recording untared, and the machine is stopped once', async () => {
      const scale = await start({});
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
      expect(inNumbers(flow)).toEqual({
        readAt: [349, 6490227],
        weight: [349, 4918.9],
        weightBefore: [349, WRONG_TODAY],
        smoothed: [349, WRONG_TODAY],
        raw: [349, 4918.9],
        flow: [349, WRONG_TODAY],
        flowPerSecond: [348, WRONG_TODAY],
        pressure: [371, 2887.5],
        temperature: [371, 34503],
        water: [371, 14963],
        predictedFlow: [348, 365.14],
      });
    });

    itKnownWrong(
      'still stops the machine with more than the dose in the cup',
      'smoothed from 0 g again, the coffee flows below zero: the shot counts as ended, and the machine runs on',
      async () => {
        await interrupted(28, 29);
        expect(least(flows())).toBe(0);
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
      const scale = await start({});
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
      await start({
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
      await driver.open({ mode: 'form', style, scale: new RecordedScale() });
      await driver.press('start');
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
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [279, 4178593],
        weight: [279, 7169.8],
        weightBefore: [279, 7134.4],
        smoothed: [279, WRONG_TODAY],
        raw: [279, 7711.5],
        flow: [279, WRONG_TODAY],
        flowPerSecond: [277, WRONG_TODAY],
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
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale: new RecordedScale(),
        settings: {
          ...ENDS_WHEN_DRY,
          brew_save_automatic_active: true,
          brew_save_automatic_active_delay: 4,
        },
        dose: 18,
      });
      await driver.press('start');
      await driver.play(gap);
      expect(driver.result().messages).toEqual(['SAVING_BREW_COUNTDOWN']);
    });

    it('is stored once with its graph after the countdown, and the form closes', async () => {
      await driver.wait(3500);
      expect(driver.result().brews).toEqual([]);

      await driver.wait(3000);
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
    await driver.open({
      mode: 'form',
      style: POUR_OVER,
      scale: new RecordedScale(),
    });
    await driver.press('start');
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
    await driver.open({ mode: 'form', style: POUR_OVER, scale });
    await driver.press('start');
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
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale,
        settings: ENDS_WHEN_DRY,
        dose: 18,
      });
      await driver.press('start');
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
        flowPerSecond: [WRONG_TODAY, 316.418],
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

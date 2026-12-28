import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ScaleType } from '../../classes/devices/types';
import { ManageBrewParameter } from '../../classes/parameter/manageBrewParameter';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong, wrongToday } from '../../test-utils/known-wrong';
import {
  inNumbers,
  least,
  pressed,
  rounded,
  STEADY_POUR,
  weighed,
} from './brew-in-numbers';
import {
  BrewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
  SAVES_ITSELF,
} from './brew-session-driver';
import {
  MachineStub,
  METICULOUS_SHOT_IN_NUMBERS,
  MeticulousStub,
  PlugStub,
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import espresso from './recordings/espresso.json';
import fastShot from './recordings/fast-shot.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import lateStop from './recordings/late-stop.json';
import loadPutOn from './recordings/load-put-on.json';
import slowScale from './recordings/slow-scale.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { twoScales } from './two-scales';
import { useBrewSession } from './use-brew-session';
import { runScript, STOP_SCRIPT, XeniaStub } from './xenia-stub';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/**
 * Whole brews in the form: readings of the devices and taps go in, and the
 * brew, the commands to the devices and the messages come out. A pair such as
 * [1492, 641674654.5] stands for a whole series of the graph, see inNumbers().
 * Another number there means that brews are recorded in another way, which
 * somebody has to want; it does not mean that the number is out of date.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { test, expectUnseen, startEspresso, phase, commands, pressures } =
    useBrewSession((own) => (driver = own));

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
  /** The flow with each reading, in grams a second. */
  const flows = () =>
    driver.result().flow.realtimeFlow.map(({ flow_value }) => flow_value);

  describe('a pour-over on a scale', () => {
    beforeEach(() => start(POUR_OVER, { settings: ENDS_WHEN_DRY }));

    test('records what the scale reports, and only a tap ends it', async () => {
      await driver.play(filter);

      const { brew, flow } = driver.result();
      expect(flow.weight.map((sample) => sample.actual_weight)).toEqual(
        filter.readings.map(([, grams]) => grams),
      );
      expect(inNumbers(flow)).toEqual({
        readAt: [1492, 110871961350],
        weightTime: [1492, 110269283.98],
        weight: [1492, 641674654.5],
        weightBefore: [1492, 641294325.5],
        smoothed: [1492, 640782822],
        raw: [1492, 641674654.5],
        flow: [1492, 3839668.261],
        flowPerSecond: [1488, 3624112.995],
      });
      expect(brew.brew_time).toBe(149);
      expect(brew.brew_quantity).toBe(701.1);
      expect(brew.brew_beverage_quantity).toBe(0);
      expect(brew.coffee_first_drip_time).toBe(0);
      expect(phase()).toBe('running');
    });

    test('has a flow per second only while water is poured', async () => {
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
      expect(changes).toEqual([0, 13, 32, 43, 52, 86, 99, 109]);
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

    test('takes no amount from a second in which the weight cannot be right', async () => {
      // 3 g a second, until 150 g are put on the scale.
      const loaded = weighed(8, (second) =>
        second < 5.5 ? 3 * second : 150 + 3 * second,
      );
      await driver.play(loaded, { to: 6050 });
      expect(driver.result().brew.brew_quantity).toBe(15);

      await driver.play(loaded, { from: 6050 });
      expect(driver.result().brew.brew_quantity).toBe(171);
    });

    test('keeps the amount once everything is taken off the scale', async () => {
      await driver.play(weighed(8, (second) => (second < 5 ? 3 * second : 0)));
      expect(driver.result().flow.weight.at(-1).actual_weight).toBe(0);
      expect(driver.result().brew.brew_quantity).toBe(12);
    });

    test('has no endless flow when the weight changes between the first two readings', async () => {
      await driver.play(filter, { to: 1000 });
      expect(flows().every(Number.isFinite)).toBeTrue();
    });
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
        readAt: [290, 969657869],
        weightTime: [290, 947463.2],
        weight: [290, 902912.5],
        weightBefore: [290, 896524.5],
        smoothed: [290, 887773.1],
        raw: [290, 902912.5],
        flow: [290, 60104.833],
        flowPerSecond: [284, 59833.711],
      });
      expect(brew.brew_time).toBe(33);
      expect(brew.brew_beverage_quantity).toBe(36.2);
      expect(brew.brew_quantity).toBe(0);
      expect(brew.coffee_first_drip_time).toBe(6);
      expect(said).toEqual(['LIVE.FIRST_DRIP']);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
    });

    test('ends as well with a scale that sends only twice a second', async () => {
      await startEspresso();
      // 1.5 g/s for 25 seconds, and then nothing more.
      const readings = Array.from({ length: 80 }, (_, i) => [
        i * 500,
        Math.min(37.5, i * 0.75),
      ]);
      await driver.play({ readings });
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBeLessThan(31);
    });

    test('runs on with the setting off', async () => {
      await startEspresso({ settings: {} });
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    test('runs on until the dose is in the cup', async () => {
      await startEspresso({ dose: 40 });
      await driver.play(gap);
      await driver.wait(5000);
      expect(phase()).toBe('running');
    });

    test('does not end within the first five seconds', async () => {
      await startEspresso();
      await driver.play(weighed(12, (second) => Math.min(20, second * 10)));
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(6);
      expect(driver.result().flow.weight.length).toBe(61);
    });

    test('goes on with its flow when a scale that was held up sends the readings of a second at once', async () => {
      await startEspresso();
      // Four a second and 1.5 g/s, more than the dose by then.
      const readings = Array.from({ length: 100 }, (_, i) => {
        const ms = i * 250;
        const late = ms >= 20_000 && ms < 20_900;
        return [late ? 20_900 : ms, Math.round(ms * 0.015) / 10];
      });
      await driver.play({ readings });
      expect(phase()).toBe('running');
      const dripping = flows().slice(50);
      expect(least(dripping)).toBeGreaterThan(0.5);
      expect(Math.max(...dripping)).toBeLessThan(2);
    });

    test('smooths what comes after an empty scale from 0 g, not from what lay on it', async () => {
      await startEspresso({ settings: {} });
      const emptied = [20, 20, 20, 20, 20, 0, 3];
      await driver.play({
        readings: emptied.map((grams, i) => [i * 100, grams]),
      });
      const { weight } = driver.result().flow;
      // A new weight counts with three tenths, the smoothed one before it with seven.
      expect(
        weight.slice(-3).map((sample) => sample.actual_smoothed_weight),
      ).toEqual([16.6, 0, 0.9]);
    });
  });

  describe('the first drip of an espresso', () => {
    /** Its time in the brew, and what was said of it. */
    const firstDrip = () => {
      const { brew, said } = driver.result();
      return { seconds: brew.coffee_first_drip_time, said };
    };
    const once = (seconds: number) => ({ seconds, said: ['LIVE.FIRST_DRIP'] });
    const none = { seconds: 0, said: [] as string[] };

    /** A gram a second from the start. */
    const coffee = weighed(4, (second) => second);
    /** The same from the seventh second on, and what `before` says until then. */
    const lateCoffee = (before: (second: number) => number = () => 0) =>
      weighed(10, (second) => (second < 7 ? before(second) : second - 7));

    it('is taken once when it comes within the first second, as one after a second', async () => {
      await startEspresso();
      await driver.play(coffee);
      expect(firstDrip()).toEqual(once(1));
    });

    it('is found anew once somebody has set it to 0', async () => {
      await startEspresso();
      await driver.play(coffee, { to: 2000 });
      await driver.enterTime('firstDrip', 0);
      expect(firstDrip().seconds).toBe(0);
      await driver.play(coffee, { from: 2000 });
      expect(firstDrip().seconds).toBe(2);
    });

    it('is said with the time that is kept when a tap takes it within the first second', async () => {
      await startEspresso({ scale: undefined });
      await driver.press('drip');
      expect(firstDrip()).toEqual({
        seconds: 1,
        said: ['BREW_DATA_COFFEE_FIRST_DRIP_TIME, 0:01'],
      });
    });

    it('comes with the weight that the setting says', async () => {
      await startEspresso({
        settings: { bluetooth_scale_first_drip_threshold: 2.5 },
      });
      await driver.play(coffee);
      expect(firstDrip()).toEqual(once(2));
    });

    describe('with its field turned off', () => {
      const settings: Partial<ISettings> = {
        manage_parameters: {
          ...new ManageBrewParameter(),
          coffee_first_drip_time: false,
        },
      };

      it('is not taken', async () => {
        await startEspresso({ settings });
        await driver.play(coffee);
        expect(firstDrip()).toEqual(none);
      });

      it('is taken where the method has fields of its own and this one among them', async () => {
        await startEspresso({
          settings,
          method: {
            use_custom_parameters: true,
            manage_parameters: new ManageBrewParameter(),
          },
        });
        await driver.play(coffee);
        expect(firstDrip()).toEqual(once(1));
      });
    });

    /** Starts by pressure, with a cup on a scale that still reports it for `tareTakes` ms. */
    const startWithCup = async (tareTakes: number) => {
      const scale = new RecordedScale('scale', { tareTakes });
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale,
        pressure: new RecordedPressure(),
        settings: { pressure_threshold_active: true },
      });
      scale.put({ vessel: 150 });
      await driver.wait(500);
      await driver.play({ ...lateCoffee(), ...pressed(10, () => 9) });
    };

    it('is not the cup that the scale still tares after a start by pressure', async () => {
      await startWithCup(400);
      expect(driver.result().flow.weight[1].actual_weight)
        .withContext('recorded at the start')
        .toBe(150);
      expect(firstDrip()).toEqual(once(7));
    });

    itKnownWrong(
      'is not the cup of a scale that tares it for more than a second',
      'the brew keeps the cup as a first drip after one second',
      async () => {
        await startWithCup(1200);
        expect(firstDrip()).toEqual(once(7));
      },
    );

    it('is not a touch at the start: a Xenia runs its script for it when the coffee comes', async () => {
      await startEspresso({ machine: new XeniaStub({ firstDrip: 4 }) });
      await driver.play(lateCoffee((second) => (second < 0.3 ? 0.6 : 0)));
      expect(firstDrip()).toEqual(once(7));
      expect(driver.result().toMachine).toEqual([
        [0, runScript(3)],
        [7100, runScript(4)],
      ]);
    });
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

    test('starts at the threshold and ends when the pressure is gone', async () => {
      await open(ESPRESSO);
      await driver.play({ pressure: espresso.pressure });

      const { brew, flow, toSensor } = driver.result();
      expect(phase()).toBe('done');
      expect(inNumbers(flow)).toEqual({
        pressureTime: [220, 449642.5],
        pressure: [220, 155905.87],
      });
      expect(flow.pressureFlow[0].old_pressure)
        .withContext('at the start')
        .toBe(0.52);
      expect(flow.pressureFlow.at(-1).actual_pressure)
        .withContext('at the end')
        .toBe(1.37);
      expect(brew.brew_time).toBe(27);
      expect(toSensor).toEqual(['ZERO', 'ENABLE']);
    });

    test('does not end within the first ten seconds', async () => {
      await open(ESPRESSO);
      await driver.play(pressed(13, (second) => (second < 6 ? 9 : 0)));
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(11);
    });

    test('ends with the fall of the pressure also when the sensor reports less often', async () => {
      await open(ESPRESSO);
      await driver.play(pressed(25, (second) => (second < 14 ? 9 : 0), 200));
      expect(phase()).toBe('done');
      // The brew began with the first pressure, a moment into the recording.
      expect(driver.result().brew.brew_time).toBe(13);
    });

    test('does not end when the pressure never reached one bar', async () => {
      await open(ESPRESSO);
      await driver.play(pressed(20, (second) => (second < 15 ? 0.9 : 0)));
      expect(phase()).toBe('running');
    });

    test('does not end while the pressure has not been above the threshold, only with its fall after that', async () => {
      await open(ESPRESSO);
      const shot = pressed(30, (second) =>
        second < 15 ? 1.4 : second < 25 ? 9 : 0,
      );
      await driver.play(shot, { to: 25_000 });
      expect(phase()).toBe('running');
      await driver.play(shot, { from: 25_000 });
      expect(phase()).toBe('done');
      // The brew began with the first pressure, a moment into the recording.
      expect(driver.result().brew.brew_time).toBe(24);
    });

    test('does not end while the pressure rises again after a pause in the first ten seconds', async () => {
      await open(ESPRESSO);
      const shot = pressed(30, (second) =>
        second < 4 ? 9 : second < 10 ? 0 : second < 15 ? 1.4 : 9,
      );
      await driver.play(shot);
      expect(phase()).toBe('running');
    });

    test('does not end by the pressure that the brew before a reset has reached', async () => {
      await open(ESPRESSO);
      await driver.play(pressed(13, (second) => (second < 6 ? 9 : 0)));
      expect(phase()).toBe('done');
      await driver.press('reset');
      await driver.play(pressed(20, (second) => (second < 15 ? 0.9 : 0)));
      expect(phase()).toBe('running');
    });

    test('takes a reading above 15 bar as none', async () => {
      await open(ESPRESSO);
      await driver.play({
        pressure: [
          [100, 1],
          [200, 9],
          [300, 451],
          [400, 9],
        ],
      });
      expect(pressures()).toEqual([9, 0, 9]);
    });

    test('leaves the end to the scale where there is one', async () => {
      await open(ESPRESSO, new RecordedScale());
      await driver.play({
        pressure: espresso.pressure,
        readings: espresso.readings.filter(([ms]) => ms < 30_500),
      });
      expect(phase()).toBe('running');
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [269, 682648905],
        weightTime: [269, 664751.11],
        weight: [269, 745185.7],
        weightBefore: [269, 739780.8],
        smoothed: [269, 732457.5],
        raw: [269, 745185.7],
        flow: [269, 52351.846],
        flowPerSecond: [266, 51765.604],
        pressureTime: [252, 677107.28],
        pressure: [252, 165493.12],
      });
    });

    test('dates the pressure by the clock when the scale falls silent', async () => {
      await open(ESPRESSO, new RecordedScale());
      await driver.play({
        pressure: espresso.pressure.filter(([ms]) => ms < 10_000),
        readings: espresso.readings.filter(([ms]) => ms < 5000),
      });
      const { brew, flow } = driver.result();
      const [second] = flow.pressureFlow.at(-1).brew_time.split('.');
      expect(Number(second)).toBe(brew.brew_time);
    });

    test('neither starts nor records a pour-over', async () => {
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
        readAt: [379, 1807318647],
        weightTime: [379, 1723084.96],
        weight: [379, 1543085.4],
        weightBefore: [379, 1534808.4],
        smoothed: [379, 1523543],
        raw: [379, 1543085.4],
        flow: [379, 85410.262],
        flowPerSecond: [378, 80740.577],
        pressureTime: [371, 1667406.33],
        pressure: [371, 508096.5],
        temperatureTime: [371, 1667406.33],
        temperature: [371, 6417558],
        water: [371, 3801999.3],
        waterPerSecond: [371, 140468.4],
        predictedFlow: [378, 84257.24],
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
      test(`stops ${name} once as well`, async () => {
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

    test('stops earlier with a longer lag of the program', async () => {
      const stored = { brewResidualLagTimeP1: 1.5 };
      await startEspresso({
        machine: new SanremoStub({ stopAtWeight: 36, stored }),
      });
      await driver.play(stopAtWeight);

      expect(driver.result().toMachine[1]).toEqual([32368, STOP_P1]);
      expect(prediction()).toEqual({ grams: 33, flow: 2, lag: 1.5 });
    });

    test('is stopped as soon as its scale sends again after it was held up, not a second later', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      // Of second 32, in which it would have been stopped, only the first weight comes in time.
      const readings = stopAtWeight.readings.map(([ms, grams]) => [
        ms > 32_669 && ms < 33_659 ? 33_659 : ms,
        grams,
      ]);
      await driver.play({ readings });
      expect(driver.result().toMachine).toEqual([
        [0, START_P1],
        [33659, STOP_P1],
      ]);
    });

    test('stops at no weight without a target', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 0 }) });
      await driver.play(stopAtWeight, { to: 36_000 });

      expect(driver.result().toMachine).toEqual([[0, START_P1]]);
      expect(phase()).withContext('while it still drips').toBe('running');
    });

    it('is sent nothing when the app only records, and starts the clock itself', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await driver.open({
        mode: 'form',
        style: ESPRESSO,
        scale: new RecordedScale(),
        dose: 18,
        settings: ENDS_WHEN_DRY,
        machine,
      });
      await driver.press('waitForMachine');
      await driver.wait(3000);
      expect(driver.result().brew.brew_time).toBe(3);

      machine.pressProgram(1);
      await driver.play(stopAtWeight);

      const { brew, toMachine, messages, flow } = driver.result();
      expect(toMachine).toEqual([]);
      expect(messages).toEqual(['BREW_BAR.WAITING', SHOT_STARTED]);
      expect(brew.brew_time).toBe(37);
      // Without those from the tap to the start at the machine.
      expect(flow.weight.length).toBe(378);
      expect(phase()).toBe('done');
    });

    it('is sent the stop once more when it goes on brewing, but no third time', async () => {
      expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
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

    test('ends the recording with its stop when the setting is off', async () => {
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
      // The weight that stopped it, not the one that its last second began with.
      expect(brew.brew_beverage_quantity).toBe(34.3);
    });

    test('has no peak in the flow when its report comes between two weights', async () => {
      await startEspresso({ machine: new SanremoStub() });
      await driver.play(weighed(3, (second) => 2 * second));
      expect(Math.max(...flows())).toBeLessThan(2.5);
    });

    test('is no longer read after "Done" while the coffee still drips', async () => {
      await startEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 34_500 });
      await driver.press('finish');
      const { length } = driver.result().flow.pressureFlow;
      await driver.wait(2000);
      expect(driver.result().flow.pressureFlow.length).toBe(length);
    });

    test('leaves a graph in the stored format', async () => {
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
          brew_time: '29.10',
          actual: 69.5,
          old: 69.5,
        },
        waterDispensedFlowSecond: {
          timestamp,
          brew_time: '29.10',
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

    for (const [scale, where] of [
      [() => new RecordedScale(), 'on a scale'],
      [() => undefined, 'without a scale'],
    ] as const) {
      test(`dates its water as its pressure of the same moment, ${where}`, async () => {
        await startEspresso({
          machine: new SanremoStub({ stopAtWeight: 36 }),
          scale: scale(),
        });
        await driver.play(stopAtWeight, { to: 20_000 });
        const { pressureFlow, waterDispensed, waterDispensedFlowSecond } =
          driver.result().flow;
        const times = (series: readonly { brew_time: string }[]) =>
          series.map(({ brew_time }) => brew_time);
        expect(times(waterDispensed)).toEqual(times(pressureFlow));
        expect(times(waterDispensedFlowSecond)).toEqual(times(pressureFlow));
      });
    }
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
      expect(inNumbers(flow)).toEqual(METICULOUS_SHOT_IN_NUMBERS);
      expect(waits).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.PROFILE_LOADED_SHOT_STARTING',
      ]);
      expect(messages).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_STARTED',
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      ]);
    });

    test('names the profile it brewed with', () => {
      expect(driver.result().brew.pressure_profile).toBe('Evening');
    });

    test('keeps what it weighed as the raw reading too', () => {
      const { weight } = driver.result().flow;
      expect(weight.map((sample) => sample.not_mutated_weight)).toEqual(
        weight.map((sample) => sample.actual_weight),
      );
    });

    test('has no flow while the coffee stops in between', () => {
      // The last second of the pause, which goes from 18 to 22 seconds.
      expect(new Set(flows().slice(210, 220))).toEqual(new Set([0]));
    });
  });

  describe('a webhook that switches the machine off', () => {
    let plug: PlugStub;

    beforeEach(async () => {
      // It looks ahead by the lag it has learned.
      plug = new PlugStub(34, { predictiveMode: true });
      plug.install();
      await startEspresso({
        settings: { ...ENDS_WHEN_DRY, brew_by_weight_webhook: plug.webhook },
      });
      await driver.play(stopAtWeight);
    });

    it('is called once ahead of the target, and learns its lag from the shot', () => {
      const { brew, flow, settings } = driver.result();
      expect(phase()).toBe('done');
      expect(plug.calls).toBe(1);
      expect(flow.brewbyweight.at(-1)).toEqual(
        jasmine.objectContaining({
          target_weight: 34,
          actual_scale_weight: 33,
          residual_lag_time: 0.5,
          calc_exceeds_weight: true,
        }),
      );
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(settings.brew_by_weight_webhook).toEqual({
        ...plug.webhook,
        learnedLagTime: 0.95,
      });
    });

    it('learns from a shot once, also when it goes on and is stopped again', async () => {
      await driver.press('resume');
      await driver.play(weighed(5, (second) => 36 + second));
      await driver.press('finish');

      const { brew, settings } = driver.result();
      expect(brew.brew_beverage_quantity).toBe(40.9);
      expect(settings.brew_by_weight_webhook.learnedLagTime).toBe(0.95);
    });
  });

  describe('waiting for the scale', () => {
    const openForScale = async (settings: Partial<ISettings> = {}) => {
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
    };
    const waitForScale = async (settings: Partial<ISettings> = {}) => {
      await openForScale(settings);
      await driver.press('waitForScale');
    };

    it('starts once with the first weight, without the start delay', async () => {
      await waitForScale({ brew_timer_start_delay_active: true });
      expect(driver.buttons()).toEqual({
        phase: 'waiting',
        side: ['tare', 'stopWaiting'],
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

    it('is over with "Stop waiting", which says so, and can begin anew', async () => {
      await waitForScale();
      await driver.press('stopWaiting');
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare'],
        main: 'waitForScale',
      });
      expect(driver.focused()).toBe('waitForScale');
      expect(driver.result().said).toEqual([
        'BREW_BAR.WAITING_FOR_SCALE_STOPPED',
      ]);

      await driver.play(filter, { to: 5000 });
      expect(phase()).toBe('before');
      expect(driver.result().brew.brew_time).toBe(0);

      await driver.press('waitForScale');
      await driver.play(filter, { from: 5000, to: 8000 });
      expect(phase()).toBe('running');
    });

    it('does not begin when it is stopped while the scale is still set back', async () => {
      await openForScale();
      await driver.tap('waitForScale');
      expect(driver.isCovered()).toBeTrue();
      await driver.tap('stopWaiting');
      await driver.wait(3000);

      await driver.play(filter, { to: 5000 });
      expect(phase()).toBe('before');
      expect(driver.result().messages).toEqual([]);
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
        readAt: [749, 14023758533],
        weightTime: [749, 13869767.95],
        weight: [749, 83459539.2],
        weightBefore: [749, 83285742.2],
        smoothed: [749, 82962213.7],
        raw: [749, 86714934.1],
        flow: [749, 2068593.652],
        flowPerSecond: [740, 1198436.345],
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

      expect(commands()).toEqual([START_P1]);
      expect(phase()).toBe('running');
    });

    it('counts again after a reset', async () => {
      await start(POUR_OVER, { settings });
      await driver.play(filter, { to: 5000 });
      await driver.press('ignore');
      await driver.press('finish');
      await driver.press('reset');
      await driver.press('start');
      await driver.play(filter, { to: 5000 });
      expect(driver.result().flow.weight.length).toBeGreaterThan(0);
    });

    it('ends no espresso, which ends once it is dry with the weight that counts again', async () => {
      await startEspresso({ settings: { ...ENDS_WHEN_DRY, ...settings } });
      await driver.play(stopAtWeight, { to: 28_000 });
      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 28_000, to: 31_000 });
      expect(phase()).toBe('running');

      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 31_000 });
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
    });
  });

  describe('a lifted cup', () => {
    beforeEach(async () => {
      await startEspresso({ settings: {} });
      await driver.play(espresso);
    });

    test('takes no weight below zero into the brew', () => {
      const { flow } = driver.result();
      expect(least(flow.weight.map((sample) => sample.not_mutated_weight)))
        .withContext('reported')
        .toBe(-302.2);
      expect(least(flow.weight.map((sample) => sample.actual_weight))).toBe(0);
      expect(inNumbers(flow)).toEqual({
        readAt: [331, 1272292638],
        weightTime: [331, 1242278.47],
        weight: [331, 1222325.6],
        weightBefore: [331, 1221626.2],
        smoothed: [
          331,
          wrongToday('leaves the smoothed weight above zero as well'),
        ],
        raw: [331, -1240717.6],
        flow: [331, wrongToday('has no flow below zero')],
        flowPerSecond: [323, 57871.248],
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

    it('leaves the amount as it was in the cup', () => {
      expect(driver.result().brew.brew_beverage_quantity).toBeCloseTo(34, 0);
    });

    it('is no part of the brew with "Done" either', async () => {
      await driver.press('finish');
      expect(driver.result().brew.brew_beverage_quantity).toBeCloseTo(34, 0);
    });
  });

  describe('a scale that comes back', () => {
    let scale: RecordedScale;

    const startShot = (
      settings: Partial<ISettings> = ENDS_WHEN_DRY,
      machine: MachineStub = new SanremoStub({ stopAtWeight: 36 }),
    ) => {
      scale = new RecordedScale();
      return startEspresso({ machine, scale, settings });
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

    test('goes on with the recording untared, and the machine is stopped once', async () => {
      await startShot();
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      await driver.wait(3000);
      expect(phase()).toBe('running');
      expect(driver.buttons().side).not.toContain('tare');

      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 23_000 });

      const { brew, flow, toMachine, toScale } = driver.result();
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(toMachine[1][0]).toBe(33060);
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP']);
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(37);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(inNumbers(flow)).toEqual({
        readAt: [349, 1533039169],
        weightTime: [349, 1461943.82],
        weight: [349, 1318328.6],
        weightBefore: [349, 1311732.9],
        smoothed: [349, 1302925.8],
        raw: [349, 1318328.6],
        flow: [349, 68579.151],
        flowPerSecond: [348, 64288.81],
        pressureTime: [371, 1667953.6],
        pressure: [371, 508096.5],
        temperatureTime: [371, 1668530.89],
        temperature: [371, 6417558],
        water: [371, 3801999.3],
        waterPerSecond: [371, 140468.4],
        predictedFlow: [348, 67475.77],
      });
    });

    test('has no flow below zero when the scale comes back', async () => {
      await interrupted(28, 29);
      expect(least(flows())).toBe(0);
    });

    test('has each flow of the last second or of the gap, also where nothing else measures, and none since the start', async () => {
      scale = new RecordedScale();
      await start(POUR_OVER, { scale });
      await driver.play(STEADY_POUR, { to: 8350 });
      await driver.disconnectScale();
      await driver.wait(5400);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(STEADY_POUR, { from: 13_750, to: 17_000 });

      const spans = driver
        .result()
        .flow.realtimeFlow.map(({ timestampdelta }) => timestampdelta);
      expect(Math.max(...spans)).toBeLessThan(6500);
    });

    test('still stops the machine with more than the dose in the cup', async () => {
      await interrupted(28, 29);
      expect(stops()).toEqual([[33060, STOP_P1]]);
    });

    for (const [from, to] of [
      [24, 28],
      [28, 31],
      [31, 32],
    ]) {
      test(`stops the machine as without a gap also when it was away from second ${from} to ${to}`, async () => {
        await interrupted(from, to);
        expect(stops().map(([, command]) => command)).toEqual([STOP_P1]);
        // It is the same reading, or the one before.
        const [[ms]] = stops();
        expect([32_968, 33_060]).toContain(ms);
        expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
      });
    }

    test('stops the machine no earlier than without the gap', async () => {
      await interrupted(28, 31, {
        bluetooth_scale_espresso_stop_on_no_weight_change: false,
      });
      expect(stops()).toEqual([[33060, STOP_P1]]);
    });

    test('calls a webhook at the same weight as without the gap, although nothing else measures', async () => {
      const plug = new PlugStub(34, { predictiveMode: true });
      plug.install();
      scale = new RecordedScale();
      await startEspresso({
        scale,
        settings: { ...ENDS_WHEN_DRY, brew_by_weight_webhook: plug.webhook },
      });
      await driver.play(stopAtWeight, { to: 28_800 });
      await driver.disconnectScale();
      await driver.wait(3300);
      await driver.connectScale(scale.connectedAgain());
      await driver.play(stopAtWeight, { from: 32_100 });

      expect(plug.calls).toBe(1);
      const { actual_scale_weight } = driver.result().flow.brewbyweight.at(-1);
      expect(actual_scale_weight).toBe(33);
    });

    itKnownWrong(
      'still stops the machine when more than ten grams came in the gap',
      'every weight after it is refused as a jump, so the machine is never stopped',
      async () => {
        await interrupted(22, 31);
        expect(stops().length).toBe(1);
      },
    );

    const stoppedAtWeight: [string, () => MachineStub, stop: string][] = [
      ['Sanremo YOU', () => new SanremoStub({ stopAtWeight: 36 }), STOP_P1],
      ['Move 2', () => new Move2Stub({ stopAtWeight: 36 }), MOVE2.STOP],
      ['Xenia', () => new XeniaStub({ grams: 34 }), STOP_SCRIPT],
    ];
    for (const [name, machine, stop] of stoppedAtWeight) {
      test(`stops a ${name} no second time when it comes back after the stop`, async () => {
        await startShot(ENDS_WHEN_DRY, machine());
        await driver.play(stopAtWeight, { to: 34_000 });
        const stopped = commands();
        expect(stopped.at(-1)).toBe(stop);
        await driver.disconnectScale();
        await driver.wait(1000);
        await driver.connectScale(scale.connectedAgain());
        await driver.play(stopAtWeight, { from: 35_000 });

        expect(commands()).toEqual(stopped);
        expect(phase()).toBe('done');
      });
    }

    const TWO_SCALES: Partial<ISettings> = {
      ...ENDS_WHEN_DRY,
      ...twoScales({ espresso: 'scale', filter: 'other' }),
    };

    it('is the one the app looked for when the brew began, where two are set up', async () => {
      await start(ESPRESSO, { scale: undefined, settings: TWO_SCALES });
      await driver.connectScale(new RecordedScale('other'));
      await driver.play(stopAtWeight, { to: 3000 });
      expect(driver.result().flow.weight).toEqual([]);

      await driver.disconnectScale();
      await driver.connectScale(new RecordedScale('scale'));
      await driver.play(stopAtWeight, { from: 3000, to: 6000 });
      expect(driver.result().flow.weight.length).toBeGreaterThan(0);
    });

    test('is not replaced by another one where two are set up', async () => {
      await startShot(TWO_SCALES);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.disconnectScale();
      const { length } = driver.result().flow.weight;
      await driver.connectScale(new RecordedScale('other'));
      await driver.play(stopAtWeight, { from: 23_000 });

      expect(driver.result().flow.weight.length).toBe(length);
      expect(phase()).toBe('running');
    });

    it('tells another one nothing where two are set up, until the next brew begins', async () => {
      await start(ESPRESSO, {
        scale: new RecordedScale('scale'),
        settings: TWO_SCALES,
      });
      await driver.disconnectScale();
      const other = new RecordedScale('other');
      await driver.connectScale(other);
      expect(driver.buttons().side).not.toContain('tare');
      await driver.press('finish');
      await driver.press('reset');
      expect(other.commands).toEqual([]);

      expect(driver.buttons().side).toContain('tare');
      await driver.press('start');
      expect(other.commands).toEqual([SCALE_TIMER_COMMAND.START]);
    });

    test('makes way for another one with the reset, whose buttons work from then on', async () => {
      await start(ESPRESSO, {
        scale: new RecordedScale('scale'),
        settings: TWO_SCALES,
      });
      await driver.disconnectScale();
      const other = new RecordedScale('other');
      await driver.connectScale(other);
      other.pressButton(SCALE_TIMER_COMMAND.STOP);
      expect(phase()).withContext('of no use to this brew').toBe('running');
      await driver.press('finish');
      await driver.press('reset');

      other.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(1000);

      expect(phase()).toBe('running');
      expect(driver.result().flow.weight.length).toBe(10);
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
    expect(left.toSensor).withContext('has no part in it').toEqual([]);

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

  test('has a flow also when the scale connects only after the start', async () => {
    await start(POUR_OVER, { scale: undefined });
    await driver.wait(2000);
    await driver.connectScale(new RecordedScale());
    await driver.play(filter, { to: 3000 });
    expect(flows().every(Number.isFinite)).toBeTrue();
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

    test('is no coffee for an espresso, which takes no jump of more than ten grams', async () => {
      expect(new Set(await play(ESPRESSO))).toEqual(new Set([11.3]));
      expect(driver.result().brew.brew_beverage_quantity).toBe(51.7);
      const withTheLoad = wrongToday('is no flow for an espresso either');
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [279, 781862615],
        weightTime: [279, 759842.03],
        weight: [279, 1337633.8],
        weightBefore: [279, 1331080.1],
        smoothed: [279, withTheLoad],
        raw: [279, 1358173.5],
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

    test('is water for a pour-over', async () => {
      expect(Math.max(...(await play(POUR_OVER)))).toBe(44.6);
      expect(driver.result().brew.brew_quantity).toBe(51.7);
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [279, 781862615],
        weightTime: [279, 759842.03],
        weight: [279, 1358173.5],
        weightBefore: [279, 1351353],
        smoothed: [279, 1341948],
        raw: [279, 1358173.5],
        flow: [279, 62607.227],
        flowPerSecond: [277, 63642.648],
      });
    });
  });

  test('leaves out what a Lunar reports wrongly now and then', async () => {
    const lunar = new RecordedScale('scale', { type: ScaleType.LUNAR });
    await start(POUR_OVER, { scale: lunar });
    // 3 g a second, once a moment too little and once far too much.
    const wrong = new Map([
      [3.4, 9.8],
      [8.5, 6553.5],
    ]);
    await driver.play(weighed(9, (second) => wrong.get(second) ?? 3 * second));

    const { weight, waterFlow } = driver.result().flow;
    const inThirdSecond = waterFlow.find(({ brew_time }) => brew_time === '3');
    expect(inThirdSecond.value).toBeCloseTo(3, 0);
    expect(weight[85].actual_weight).toBe(weight[84].actual_weight);
  });

  describe('a brew that saves itself', () => {
    beforeEach(async () => {
      await startEspresso({
        settings: { ...ENDS_WHEN_DRY, ...SAVES_ITSELF },
      });
      await driver.play(gap);
      expect(driver.result().messages).toEqual(['SAVING_BREW_COUNTDOWN']);
    });

    it('closes nothing but what is open once it has saved itself', async () => {
      const rejected: string[] = [];
      await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
        await driver.wait(6500);
        rejected.push(...uncaught.calls.allArgs().map(String));
      });
      expect(rejected).toEqual([]);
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
      expect(inNumbers(flow).weight).toEqual([290, 902912.5]);
    });

    it('stays unsaved when it goes on before the countdown is over', async () => {
      await driver.press('resume');
      // The coffee flows on, or the brew would end anew.
      await driver.play(weighed(10, (second) => 37 + 2 * second));
      expect(driver.result().brews).toEqual([]);
    });

    it('stops the countdown once the form is left', async () => {
      await driver.leave();
      await driver.wait(1000);
      expect(driver.running()).toEqual([]);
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

  test('keeps a pause with the graph and records on with the same scale', async () => {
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
      readAt: [600, 8208981377],
      weightTime: [600, 7109622.56],
      weight: [600, 42359971.3],
      weightBefore: [600, 42252936.3],
      smoothed: [600, 42114673.9],
      raw: [600, 42359971.3],
      flow: [600, 1045998.06],
      flowPerSecond: [590, 910223.806],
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

  describe('a scale with two cells', () => {
    let scale: RecordedScale;
    let poured: number;

    beforeEach(() => {
      scale = new RecordedScale('scale', { twoCells: true, tareTakes: 300 });
      poured = 0;
    });

    /** 10 g of water and 8 g of coffee a second. */
    const pour = async (seconds: number) => {
      for (const end = poured + seconds * 10; poured < end;) {
        poured++;
        scale.put({ brew: poured, secondCell: poured * 0.8 });
        await driver.wait(100);
      }
    };

    test('weighs the water and the coffee', async () => {
      await start(POUR_OVER, { scale });
      await pour(20);

      const { brew, flow } = driver.result();
      expect(brew.brew_quantity).toBe(200);
      // Of the second cell the first weight of each second, and all of it at the end.
      expect(brew.brew_beverage_quantity).toBe(159.2);
      expect(inNumbers(flow)).toEqual({
        readAt: [200, 266660000],
        weightTime: [200, 258571.45],
        weight: [200, 2686700],
        weightBefore: [200, 2666600],
        smoothed: [200, 2640484.5],
        raw: [200, 2686700],
        flow: [200, 200821.057],
        flowPerSecond: [199, 198764.286],
        secondWeight: [200, 2149360],
        secondFlow: [200, 160647.536],
      });

      await driver.press('finish');
      expect(driver.result().brew.brew_beverage_quantity).toBe(160);
    });

    it('has both stored also where the form shows neither', async () => {
      const manage_parameters = {
        ...new ManageBrewParameter(),
        brew_quantity: false,
        brew_beverage_quantity: false,
      };
      await start(POUR_OVER, { scale, settings: { manage_parameters } });
      await pour(3);
      await driver.press('finish');
      await driver.press('save');
      const [{ brew }] = driver.result().brews;
      expect(brew.brew_quantity).toBeGreaterThan(20);
      expect(brew.brew_beverage_quantity).toBe(24);
    });

    test('has both taken back with a reset', async () => {
      await start(POUR_OVER, { scale });
      await pour(3);
      await driver.press('finish');
      await driver.press('reset');
      const { brew } = driver.result();
      expect([brew.brew_quantity, brew.brew_beverage_quantity]).toEqual([0, 0]);
    });

    test('takes nothing for coffee that stands on the second one before the start', async () => {
      await driver.open({
        mode: 'form',
        style: POUR_OVER,
        scale,
        settings: { bluetooth_scale_tare_on_start_timer: false },
      });
      scale.put({ secondCell: 84 });
      await driver.wait(4000);
      await driver.press('start');
      await driver.wait(1000);
      expect(
        new Set(
          driver
            .result()
            .flow.realtimeFlowSecond.map(({ flow_value }) => flow_value),
        ),
      ).toEqual(new Set([0]));
    });

    test('smooths nothing of a brew into the next one, which it reports for a moment after the reset', async () => {
      await start(POUR_OVER, { scale });
      await pour(5);
      const first = inNumbers(driver.result().flow);
      await driver.press('finish');
      await driver.press('reset');
      await driver.press('start');
      await pour(5);
      expect(inNumbers(driver.result().flow)).toEqual(first);
    });
  });

  describe('a reset', () => {
    test('sets the scale back and empties the times and the graph for the next brew', async () => {
      const scale = new RecordedScale();
      await startEspresso({ scale });
      await driver.play(fastShot);
      expect(phase()).toBe('done');
      scale.put({ brew: 0 });
      await driver.press('reset');

      const { brew, flow, toScale } = driver.result();
      expect(phase()).toBe('before');
      expect([brew.brew_time, brew.coffee_first_drip_time]).toEqual([0, 0]);
      expect(inNumbers(flow)).toEqual({});
      expect(toScale).toEqual([...SET_BACK, 'START', 'STOP', ...SET_BACK]);

      await driver.press('start');
      await driver.play(gap);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(36.2);
      // As the same shot has it without one before.
      expect(inNumbers(driver.result().flow)).toEqual({
        readAt: [290, 969657869],
        weightTime: [290, 947463.2],
        weight: [290, 902912.5],
        weightBefore: [290, 896524.5],
        smoothed: [290, 887773.1],
        raw: [290, 902912.5],
        flow: [290, 60104.833],
        flowPerSecond: [284, 59833.711],
      });
    });
  });
});

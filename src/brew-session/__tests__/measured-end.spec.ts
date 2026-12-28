import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import { MeasuredEnd, type EndingMachine } from '../measured-end';
import type { StopCause } from '../rules/machine-stop-rules';
import { sourcesOf, type ConnectedForBrew } from '../rules/measure-sources';
import { NO_DEVICES } from './path-by-hand';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

const { MOVE2, SANREMO_YOU, XENIA } = PreparationDeviceType;

/**
 * When a running shot is over by what is measured of it. The rules behind it have specs of their
 * own, and what follows from the end is in those of whole brews.
 */
describe('The end of a brew by what is measured', () => {
  const SAMPLE_MS = 100;

  let brew: RecorderByHand;
  let end: MeasuredEnd;
  let connected: ConnectedForBrew;
  let machine: EndingMachine | undefined;
  /** What the brew answers. */
  let is: {
    awaitsShot: boolean;
    ignored: boolean;
    runs: boolean;
    machineHasEnded: boolean;
  };
  let settings: {
    bluetooth_scale_espresso_stop_on_no_weight_change: boolean;
    bluetooth_scale_espresso_stop_on_no_weight_change_min_flow: number;
    pressure_threshold_stop_shot_active: boolean;
    pressure_threshold_stop_shot_bar: number;
  };
  /** That of the form, until a test makes it that of the barista mode. */
  let mode: BrewMode;
  let programWeight: number | undefined;
  /** The one listening to the machine; another one after "Resume", undefined once it is left. */
  let listening: object | undefined;
  let ends: StopCause[];
  let notices: string[];
  let ms: number;

  beforeEach(() => {
    brew = new RecorderByHand();
    connected = { ...NO_DEVICES, scale: true };
    machine = undefined;
    is = {
      awaitsShot: false,
      ignored: false,
      runs: true,
      machineHasEnded: false,
    };
    settings = {
      bluetooth_scale_espresso_stop_on_no_weight_change: true,
      bluetooth_scale_espresso_stop_on_no_weight_change_min_flow: 0.5,
      pressure_threshold_stop_shot_active: true,
      pressure_threshold_stop_shot_bar: 2,
    };
    mode = { ...BREW_FORM };
    programWeight = undefined;
    listening = {};
    ends = [];
    notices = [];
    ms = 0;
    end = new MeasuredEnd(
      {
        seconds: () => brew.seconds,
        runs: () => is.runs,
        awaitsShot: () => is.awaitsShot,
        mode,
        sources: () => sourcesOf(connected),
        ignored: () => is.ignored,
        dose: () => 18,
        programWeight: () => programWeight,
        settings: () => settings,
        machine: () => machine,
        listening: () => listening,
        machineHasEnded: () => is.machineHasEnded,
        recorder: brew.recorder,
      },
      {
        ends: (cause) => {
          ends.push(cause);
          is.runs = false;
        },
        notice: (key) => notices.push(key),
      },
    );
  });

  const goOn = (by = SAMPLE_MS) => brew.at((ms += by));
  const weighEvery = (by: number, weights: readonly number[]) =>
    weights.forEach((weight) => {
      goOn(by);
      brew.recorder.weight(steady(weight), ESPRESSO);
      end.weighed();
    });
  const weigh = (...weights: number[]) => weighEvery(SAMPLE_MS, weights);
  const press = (...bars: number[]) =>
    bars.forEach((bar) => {
      goOn();
      end.pressed(brew.recorder.pressure({ actual: bar, old: bar }, true));
    });
  const repeat = (value: number, count: number) =>
    Array.from({ length: count }, () => value);
  /** Rising weight, by default 0.2 g with each of ten readings a second. */
  const rise = (from: number, to: number, step = 0.2) =>
    Array.from(
      { length: Math.round((to - from) / step) },
      (_, i) => Math.round((from + (i + 1) * step) * 10) / 10,
    );

  describe('by the weight', () => {
    it('comes once the cup reached the dose and the flow has dried up', () => {
      weigh(...repeat(0, 60), ...rise(0, 36));
      expect(ends).toEqual([]);

      weigh(...repeat(36, 12));
      expect(ends[0]).toBe('flowEnded');
    });

    it('does not come while the cup holds less than the dose', () => {
      weigh(...repeat(0, 60), ...rise(0, 16), ...repeat(16, 30));
      expect(ends).toEqual([]);
    });

    it('does not come while the flow stays above the minimum flow', () => {
      settings.bluetooth_scale_espresso_stop_on_no_weight_change_min_flow = 0.1;
      weigh(...repeat(0, 60), ...rise(0, 36), 36.1, 36.2, 36.3, 36.4);
      expect(ends).toEqual([]);
    });

    it('does not come when stopping on a steady weight is turned off', () => {
      settings.bluetooth_scale_espresso_stop_on_no_weight_change = false;
      weigh(...repeat(0, 60), ...rise(0, 36), ...repeat(36, 12));
      expect(ends).toEqual([]);
    });

    it('waits for 5 seconds of brew time', () => {
      // A fast scale passes the 50 readings and the dose within 4 s.
      weighEvery(50, [...rise(0, 20, 0.5), ...repeat(20, 40)]);
      expect(brew.seconds).toBeLessThanOrEqual(5);
      expect(ends).toEqual([]);

      weighEvery(50, repeat(20, 40));
      expect(ends[0]).toBe('flowEnded');
    });

    it('waits for 50 weight readings', () => {
      // A slow scale averages its flow over seconds; a high minimum isolates the count.
      settings.bluetooth_scale_espresso_stop_on_no_weight_change_min_flow = 5;
      weighEvery(300, [...rise(0, 36, 1.8), ...repeat(36, 29)]);
      expect(brew.seconds).toBeGreaterThan(5);
      expect(ends).toEqual([]);

      weighEvery(300, [36]);
      expect(ends).toEqual(['flowEnded']);
    });

    it('comes after a pause only once the coffee has had as much time to flow as at the start', () => {
      const cup = [...repeat(0, 60), ...rise(0, 36), ...repeat(36, 12)];
      weigh(...cup);
      expect(ends[0]).toBe('flowEnded');

      ends = [];
      end.resumed();
      weigh(...repeat(36, 49));
      expect(ends).withContext('at once').toEqual([]);
      weigh(...repeat(36, 12));
      expect(ends[0]).withContext('later').toBe('flowEnded');

      brew.throwAway();
      end.recordingChanged();
      ends = [];
      ms = 0;
      weigh(...cup);
      expect(ends[0]).withContext('in the next brew').toBe('flowEnded');
    });

    it('counts the cup of a recording that the brew goes on in, but of none that is thrown away', () => {
      const stored = new RecorderByHand();
      stored.weigh(0, repeat(36, 40), ESPRESSO);
      brew.recorder.load(stored.recorder.flow);
      end.recordingChanged();
      weigh(...repeat(0, 62));
      expect(ends[0]).toBe('flowEnded');

      ends.length = 0;
      brew.throwAway();
      end.recordingChanged();
      weigh(...repeat(0, 62));
      expect(ends).toEqual([]);
    });

    it('counts the cup of a damaged file as well, without the samples that cannot be read', () => {
      const stored = new RecorderByHand();
      stored.weigh(0, repeat(36, 40), ESPRESSO);
      stored.recorder.pressure({ actual: 9, old: 9 }, false);
      const { flow } = stored.recorder;
      flow.weight.push(null, { ...flow.weight[0], actual_weight: undefined });
      flow.pressureFlow.push(null);
      brew.recorder.load(flow);
      end.recordingChanged();
      weigh(...repeat(0, 62));
      expect(ends[0]).toBe('flowEnded');
    });

    it('does not come for a brew that is not an espresso', () => {
      connected = { ...connected, espresso: false };
      weigh(...repeat(0, 60), ...rise(0, 36), ...repeat(36, 12));
      expect(ends).toEqual([]);
    });

    it('does not come while the weight is ignored, or the shot is awaited', () => {
      for (const why of ['ignored', 'awaitsShot'] as const) {
        is[why] = true;
        weigh(...repeat(0, 60), ...rise(0, 36), ...repeat(36, 12));
        expect(ends).withContext(why).toEqual([]);
        is[why] = false;
        brew.throwAway();
      }
    });
  });

  describe('in the barista mode', () => {
    let running: object | undefined;

    beforeEach(() => {
      Object.assign(mode, BARISTA_SERIES);
      connected = { ...connected, barista: true, machine: SANREMO_YOU };
      programWeight = 36;
      running = {};
      machine = { runningShot: () => running };
    });

    it('is left to the machine while that is still extracting', () => {
      weigh(...repeat(0, 60), ...rise(0, 36), ...repeat(36, 12));
      expect(ends).toEqual([]);
    });

    it('comes with a dry coffee at 90 % of the program weight when the machine is gone', () => {
      weigh(...repeat(0, 60), ...rise(0, 33));
      machine = undefined;
      weigh(...repeat(33, 12));
      expect(ends[0]).toBe('flowEnded');
    });

    it('does not come so below 90 % of the program weight', () => {
      weigh(...repeat(0, 60), ...rise(0, 32));
      machine = undefined;
      weigh(...repeat(32, 12));
      expect(ends).toEqual([]);
    });

    it('comes so from 10 g on when the machine runs no program weight', () => {
      programWeight = undefined;
      weigh(...repeat(0, 60), ...rise(0, 12));
      machine = undefined;
      weigh(...repeat(12, 12));
      expect(ends[0]).toBe('flowEnded');
    });

    it('comes with a dry coffee below that as well once the machine shows no shot', () => {
      weigh(...repeat(0, 60), ...rise(0, 5));
      running = undefined;
      weigh(...repeat(5, 12));
      expect(ends[0]).toBe('flowEnded');
    });
  });

  describe('with its machine, which reports it,', () => {
    let running: object | undefined;

    beforeEach(() => {
      Object.assign(mode, BARISTA_SERIES);
      connected = { ...connected, barista: true, machine: SANREMO_YOU };
      running = {};
      machine = { runningShot: () => running };
    });

    /** The brew is asked with that report, and then with each tick. */
    const machineEnds = () => {
      running = undefined;
      is.machineHasEnded = true;
      end.withMachine();
      goOn();
      end.withMachine();
    };

    it('comes when the scale was tared at the end of the shot', () => {
      weigh(...repeat(0, 60), ...rise(0, 20));
      // Cup lifted and scale tared while the machine still reports.
      weigh(0.3);
      machineEnds();
      expect(ends[0]).toBe('machineEnded');
    });

    it('comes when the weight dropped below -2 g', () => {
      weigh(...repeat(0, 60), ...rise(0, 20), 10, 0, -2.5);
      machineEnds();
      expect(ends[0]).toBe('machineEnded');
    });

    it('comes when no weight was recorded at all, and once', () => {
      goOn();
      end.withMachine();
      expect(ends).toEqual([]);

      machineEnds();
      expect(ends).toEqual(['machineEnded']);
      expect(notices).toEqual([]);
    });

    it('waits while the cup still holds the shot, until its coffee is dry', () => {
      weigh(...repeat(0, 60), ...rise(0, 20));
      machineEnds();
      expect(ends).toEqual([]);

      weigh(...repeat(20, 12));
      expect(ends).toEqual(['machineEnded']);
    });

    it('waits when too few weights came in to judge', () => {
      weigh(...rise(0, 6), 0.3);
      machineEnds();
      expect(ends).toEqual([]);
    });

    it('comes at once where no scale weighs, which only words say to a barista', () => {
      connected = { ...connected, scale: false };
      machineEnds();
      expect(ends).toEqual(['machineEnded']);
      expect(notices).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      ]);
    });

    it('comes at once where the weight is ignored, without a word in the form', () => {
      Object.assign(mode, BREW_FORM);
      connected = { ...connected, barista: false };
      weigh(...repeat(0, 60), ...rise(0, 20));
      is.ignored = true;
      machineEnds();
      expect(ends).toEqual(['machineEnded']);
      expect(notices).toEqual([]);
    });

    it('is that of the coffee where it was told to stop and nobody hears of its end', () => {
      weigh(...repeat(0, 60), ...rise(0, 20));
      machine = { runningShot: () => running, endsUnseen: () => true };
      weigh(...rise(20, 21));
      expect(ends).toEqual([]);

      weigh(...repeat(21, 12));
      expect(ends).toEqual(['flowEnded']);
    });
  });

  describe('by the pressure without a scale', () => {
    // One that does not report the end of its shot.
    beforeEach(() => {
      connected = { ...NO_DEVICES, machine: MOVE2 };
    });

    it('comes when the pressure falls to the threshold after a shot', () => {
      press(...repeat(9, 110), 5);
      expect(ends).toEqual([]);

      press(2);
      expect(ends).toEqual(['pressureEnded']);
    });

    it('does not come while the pressure stays above the threshold', () => {
      press(...repeat(9, 110), 2.1);
      expect(ends).toEqual([]);
    });

    it('does not come when the pressure never reached 1 bar', () => {
      press(...repeat(0.5, 120));
      expect(ends).toEqual([]);
    });

    it('does not come when the pressure has risen only in the wait for the machine', () => {
      is.awaitsShot = true;
      press(...repeat(9, 50));
      brew.throwAway();
      end.recordingChanged();
      is.awaitsShot = false;

      press(...repeat(0.5, 150));
      expect(ends).toEqual([]);
    });

    it('does not come after a pause until the pressure has risen again', () => {
      press(...repeat(9, 110));
      end.resumed();
      press(...repeat(0.5, 20), 1.5);
      expect(ends).toEqual([]);

      press(9, 1.5);
      expect(ends).toEqual(['pressureEnded']);
    });

    it('does not come for a brew that is not an espresso', () => {
      connected = { ...connected, espresso: false, pressureSensor: true };
      press(...repeat(9, 110), 1);
      expect(ends).toEqual([]);
    });

    it('does not come when stopping by pressure is turned off', () => {
      settings.pressure_threshold_stop_shot_active = false;
      press(...repeat(9, 110), 1);
      expect(ends).toEqual([]);
    });

    it('counts the readings of a recording that the brew goes on in', () => {
      const stored = new RecorderByHand();
      for (let i = 0; i < 99; i++) {
        stored.at(i * 100);
        stored.recorder.pressure({ actual: 9, old: 9 }, true);
      }
      brew.recorder.load(stored.recorder.flow);
      end.recordingChanged();
      goOn(20_000);
      press(1);

      expect(brew.recorder.flow.pressureFlow.length).toBe(100);
      expect(ends).toEqual(['pressureEnded']);
    });

    it('takes the file of a first graph, which lacks some series, for none', () => {
      delete brew.recorder.flow.pressureFlow;
      delete brew.recorder.flow.weight;
      expect(() => end.recordingChanged()).not.toThrow();
    });

    it('does not come where the machine reports the end itself', () => {
      connected = { ...connected, machine: SANREMO_YOU };
      press(...repeat(9, 110), 1);
      expect(ends).toEqual([]);
    });

    it('does not come while a scale is connected', () => {
      connected = { ...connected, scale: true };
      press(...repeat(9, 110), 1);
      expect(ends).toEqual([]);
    });

    describe('at a machine that can tell whether it brews on', () => {
      /** Each question, which waits for its answer. */
      let questions: ((brewsOn: boolean) => void)[];

      beforeEach(() => {
        questions = [];
        connected = { ...NO_DEVICES, machine: XENIA };
        machine = {
          brewsOn: () =>
            new Promise((resolve) => {
              questions.push(resolve);
            }),
        };
        press(...repeat(9, 110), 0);
      });

      const answer = async (brewsOn: boolean) => {
        questions.at(-1)(brewsOn);
        await Promise.resolve();
        await Promise.resolve();
      };

      it('comes only where it does not, for which it is asked once at a time', async () => {
        press(0, 0);
        expect(questions.length).toBe(1);
        await answer(true);
        expect(ends).toEqual([]);

        press(0);
        expect(questions.length).toBe(2);
        await answer(false);
        expect(ends).toEqual(['pressureEnded']);
      });

      it('does not come where the pressure is back by then', async () => {
        press(9);
        await answer(false);
        expect(ends).toEqual([]);
      });

      for (const { what, since } of [
        { what: 'the brew is over', since: undefined },
        { what: 'another one listens', since: {} },
      ]) {
        it(`does not come where ${what} by then`, async () => {
          listening = since;
          await answer(false);
          expect(ends).toEqual([]);
        });
      }

      it('comes without a question while the machine still presses, or is left', () => {
        listening = undefined;
        press(0);
        expect(ends).toEqual(['pressureEnded']);

        [ends.length, listening] = [0, {}];
        press(9, 1.5);
        expect(ends).toEqual(['pressureEnded']);
        expect(questions.length).toBe(1);
      });
    });
  });
});

import { itKnownWrong } from '../../test-utils/known-wrong';
import { least, rounded, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  Recording,
} from './brew-session-driver';
import { MachineStub, SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import { MOVE2, MOVE2_STARTED, Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import { runScript, STOP_SCRIPT, XeniaStub } from './xenia-stub';

/** What a brew keeps when it goes on after "Done" or after it ended by itself. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { expectUnseen, openEspresso, openPourOver, phase, commands } =
    useBrewSession((own) => (driver = own));

  describe('"Resume"', () => {
    it('goes on with graph, times and amount after a shot has ended, and neither starts nor stops the machine again', async () => {
      await openEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.press('start');
      await driver.play(stopAtWeight);
      expect(phase()).toBe('done');
      const ended = driver.result();

      await driver.wait(10_000);
      await driver.press('resume');
      await driver.play(weighed(8, (second) => Math.min(48, 38 + 2 * second)));
      const { brew, flow } = driver.result();
      expect(flow.weight.slice(0, ended.flow.weight.length)).toEqual([
        ...ended.flow.weight,
      ]);
      expect(brew.coffee_first_drip_time).toBe(
        ended.brew.coffee_first_drip_time,
      );
      expect(brew.brew_beverage_quantity).toBe(48);
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(phase()).withContext('dry once more').toBe('done');
    });

    it('stops a shot that somebody has started again at the weight that is set by then', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      await openEspresso({ machine });
      await driver.press('start');
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      await driver.wait(3000);
      await driver.enter('stopWeightOfSanremo', '30');
      await driver.press('resume');
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(driver.result().toMachine.slice(2)).toEqual([[29788, STOP_P1]]);
    });

    describe('starts no machine that was told to stop:', () => {
      /** The recording ends with the stop at the weight, as in a new installation. */
      const brew = async (
        machine: MachineStub,
        to: number,
        scale = new RecordedScale(),
      ) => {
        await openEspresso({ machine, scale, settings: {} });
        await driver.press('start');
        await driver.play(stopAtWeight, { to });
      };
      const goOn = async (from: number) => {
        await driver.press('resume');
        await driver.play(stopAtWeight, { from });
      };
      const lastWeight = () => driver.result().flow.weight.at(-1).actual_weight;

      for (const [name, machineStoppedAt] of [
        ['Sanremo YOU', () => new SanremoStub({ stopAtWeight: 36 })],
        ['Xenia', () => new XeniaStub({ grams: 34 })],
        [
          'Xenia with a script for the weight',
          () => new XeniaStub({ grams: 34, atWeight: 5 }),
        ],
        ['Move 2', () => new Move2Stub({ stopAtWeight: 36 })],
      ] as const) {
        it(`the last drops are recorded, and a ${name} is not stopped at the weight once more`, async () => {
          await brew(machineStoppedAt(), 33_500);
          expect(phase()).toBe('done');
          expect(lastWeight()).toBeLessThan(35);
          const told = commands();
          const { note } = driver.result().brew;

          await goOn(33_500);
          expect(phase()).toBe('running');
          expect(lastWeight()).toBe(35.9);
          expect(commands()).toEqual(told);
          const { brew: resumed, messages } = driver.result();
          expect(resumed.note).toBe(note);
          expect(messages).toEqual([...new Set(messages)]);
        });
      }

      it('a Sanremo YOU that stands since "Done" does not end the brew at the weight', async () => {
        await brew(new SanremoStub({ stopAtWeight: 36 }), 32_500);
        await driver.press('finish');
        await goOn(32_500);
        expect(phase()).toBe('running');
        expect(lastWeight()).toBe(35.9);
        expect(commands()).toEqual([START_P1, STOP_P1]);
      });

      it('a Xenia, which may stand since "Done", runs no script at the weight', async () => {
        await brew(new XeniaStub({ grams: 34, atWeight: 5 }), 32_500);
        await driver.press('finish');
        await goOn(32_500);
        expect(commands()).toEqual([runScript(3), STOP_SCRIPT, STOP_SCRIPT]);
      });

      it('that is over with the reset, and the next brew is stopped as ever', async () => {
        const scale = new RecordedScale();
        await brew(new XeniaStub({ grams: 34, atWeight: 5 }), 33_500, scale);
        await goOn(33_500);
        await driver.press('finish');
        scale.put({ brew: 0 });
        await driver.press('reset');
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 33_500 });
        const [first, second] = [commands().slice(0, 2), commands().slice(3)];
        expect(first).toEqual([runScript(3), runScript(5)]);
        expect(second).toEqual(first);

        scale.put({ brew: 0 });
        await driver.press('reset');
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
        await goOn(20_000);
        expect(commands().slice(5)).toEqual([
          runScript(3),
          STOP_SCRIPT,
          STOP_SCRIPT,
        ]);
      });
    });

    describe('leaves a machine that may brew to be stopped at the weight', () => {
      it('when it takes back a "Done" from before a Sanremo YOU shows its shot', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await openEspresso({ machine });
        const leaveScreen = driver.shareMachine();
        await driver.wait(1000);
        await driver.press('start');
        await driver.wait(100);
        await driver.press('finish');
        await driver.press('resume');
        await driver.play(stopAtWeight);
        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(machine.brews).toBeFalse();
        leaveScreen();
      });

      it('when a Sanremo YOU has not taken the stop of a "Done"', async () => {
        expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
        const machine = new SanremoStub({ stopAtWeight: 36 });
        machine.ignoresStops = true;
        await openEspresso({ machine });
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
        await driver.wait(8000);
        expect(commands()).toEqual([START_P1, STOP_P1, STOP_P1]);

        machine.ignoresStops = false;
        await driver.press('resume');
        await driver.play(stopAtWeight, { from: 20_000 });
        expect(commands().length).toBe(4);
        expect(machine.brews).toBeFalse();
      });

      it('as a Move 2, which somebody can have started again after a "Done"', async () => {
        await openEspresso({ machine: new Move2Stub({ stopAtWeight: 36 }) });
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
        await driver.wait(3000);
        await driver.press('resume');
        await driver.play(stopAtWeight, { from: 20_000 });
        expect(commands().slice(1)).toEqual([
          ...MOVE2_STARTED,
          MOVE2.STOP,
          MOVE2.STOP,
        ]);
        expect(driver.result().toMachine.at(-1)).toEqual([33060, MOVE2.STOP]);
      });

      it('as a Move 2 that was stopped at a lower one', async () => {
        await openEspresso({ machine: new Move2Stub({ stopAtWeight: 30 }) });
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 30_000 });
        await driver.press('finish');
        await driver.enter('stopWeightOfMove2', '36');
        await driver.press('resume');
        await driver.play(stopAtWeight, { from: 30_000 });
        expect(driver.result().toMachine.slice(-2)).toEqual([
          [29788, MOVE2.STOP],
          [33060, MOVE2.STOP],
        ]);
      });

      for (const { order, atWeight, path, call, sent } of [
        {
          order: 'stop',
          atWeight: 0,
          path: '/api/v2/scripts/stop',
          call: 'stopScript',
          sent: STOP_SCRIPT,
        },
        {
          order: 'script',
          atWeight: 5,
          path: '/api/v2/scripts/execute',
          call: 'startScript',
          sent: runScript(5),
        },
      ]) {
        it(`as a Xenia that has not got the ${order} for it`, async () => {
          expectUnseen([
            `XeniaDevice: Error in ${call}(): TypeError: Failed to fetch`,
          ]);
          const machine = new XeniaStub({ grams: 34, atWeight });
          await openEspresso({ machine, settings: {} });
          await driver.press('start');
          await driver.play(stopAtWeight, { to: 30_000 });
          machine.silent.add(path);
          await driver.play(stopAtWeight, { from: 30_000, to: 33_500 });
          machine.silent.clear();
          await driver.press('resume');
          await driver.play(stopAtWeight, { from: 33_500, to: 34_000 });
          expect(commands()).toEqual([runScript(3), sent, STOP_SCRIPT]);
        });
      }

      it('as a Move 2 that was out of reach for the stop', async () => {
        expectUnseen(['MOVE2 - stop command could not be written']);
        const machine = new Move2Stub({ stopAtWeight: 36 });
        await openEspresso({ machine, settings: {} });
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 30_000 });
        machine.goAway();
        await driver.play(stopAtWeight, { from: 30_000, to: 33_500 });
        expect(commands().slice(1)).toEqual(MOVE2_STARTED);
        machine.comeBack();
        await driver.wait(10_000);
        await driver.press('resume');
        await driver.play(stopAtWeight, { from: 33_500, to: 34_000 });
        expect(commands().at(-1)).toBe(MOVE2.STOP);
      });
    });

    it('keeps every pause with the graph', async () => {
      await openPourOver();
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      await driver.press('finish');
      await driver.wait(4000);
      await driver.press('resume');
      await driver.play(filter, { from: 10_000, to: 20_000 });
      await driver.press('finish');
      await driver.wait(6000);
      await driver.press('resume');
      await driver.play(filter, { from: 20_000, to: 25_000 });

      const { brew, flow } = driver.result();
      expect(flow.pauses).toEqual([
        { start: 9.999, duration: 4 },
        { start: 19.999, duration: 6 },
      ]);
      expect(brew.brew_time).toBe(25);
    });

    it('still takes the bloom time, once', async () => {
      await openPourOver();
      await driver.press('start');
      await driver.play(filter, { to: 5000 });
      await driver.press('finish');
      await driver.press('resume');
      await driver.play(filter, { from: 5000, to: 12_000 });
      expect(driver.buttons().side).toEqual(['tare', 'bloom']);
      await driver.press('bloom');

      await driver.press('finish');
      await driver.press('resume');
      expect(driver.buttons().side).toEqual(['tare']);
      expect(driver.result().brew.coffee_blooming_time).toBe(12);
    });

    it('keeps what was entered after "Done"', async () => {
      await openPourOver();
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      await driver.press('finish');
      await driver.enter('note', 'Stopped too early');
      await driver.press('resume');
      await driver.play(filter, { from: 10_000, to: 15_000 });
      await driver.press('finish');
      expect(driver.result().brew.note).toBe('Stopped too early');
    });

    it('goes on ignoring the weight of the scale', async () => {
      await openPourOver({
        settings: { bluetooth_scale_ignore_weight_button_active: true },
      });
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      await driver.press('ignore');
      await driver.press('finish');
      const [{ actual_weight }] = driver.result().flow.weight.slice(-1);
      const { length } = driver.result().flow.weight;

      await driver.press('resume');
      await driver.play(filter, { from: 20_000, to: 25_000 });
      const since = driver.result().flow.weight.slice(length);
      expect(since.length).toBeGreaterThan(40);
      expect(new Set(since.map((sample) => sample.actual_weight))).toEqual(
        new Set([actual_weight]),
      );
    });

    it('does not end an espresso that was paused in the middle of a second', async () => {
      // On a scale with five weights a second, whose flow is worked out over
      // four fifths of one. More than the dose is in the cup by then.
      const coffee: Recording = {
        readings: weighed(25, (second) => 1.5 * second).readings.filter(
          (_, tenth) => tenth % 2 === 0,
        ),
      };
      await openEspresso();
      await driver.press('start');
      await driver.play(coffee, { to: 21_900 });
      await driver.press('finish');
      await driver.wait(8000);
      await driver.press('resume');
      await driver.play(coffee, { from: 21_900 });

      expect(phase()).toBe('running');
      const flows = driver
        .result()
        .flow.realtimeFlow.slice(50)
        .map(({ flow_value }) => rounded(flow_value));
      expect(least(flows)).toBeGreaterThan(0.5);
    });

    it('goes on after the pressure has ended an espresso, until that rises and falls once more', async () => {
      const pressure = new RecordedPressure();
      await openEspresso({
        scale: undefined,
        pressure,
        settings: {
          pressure_threshold_stop_shot_active: true,
          pressure_threshold_stop_shot_bar: 1,
        },
      });
      await driver.press('start');
      const press = async (bar: number, ms: number) => {
        pressure.put(bar);
        await driver.wait(ms);
      };
      await press(9, 12_000);
      await press(0.5, 500);
      expect(phase()).withContext('once it fell').toBe('done');

      await driver.press('resume');
      await press(0.5, 3000);
      expect(phase()).toBe('running');
      await press(9, 3000);
      await press(0.5, 500);
      expect(phase()).toBe('done');
    });

    itKnownWrong(
      'gives the coffee time to flow again after an espresso has ended by itself',
      'the first reading ends it anew, as the coffee stood still before',
      async () => {
        await openEspresso({ settings: ENDS_WHEN_DRY });
        await driver.press('start');
        await driver.play(gap);
        await driver.press('resume');
        await driver.wait(1000);
        expect(phase()).toBe('running');
      },
    );
  });
});

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers, least, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import {
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  STOP_P1,
} from './machine-stubs';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import cupRemoved from './recordings/cup-removed.json';
import fastShot from './recordings/fast-shot.json';
import lateStop from './recordings/late-stop.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import { YoumodStub } from './youmod-stub';

/**
 * Whole shots in the barista mode, which start and end at the machine. Read
 * them as those of the form in brew-session.characterization.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { test, openBaristaMode } = useBrewSession((own) => (driver = own));

  describe('a shot in the barista mode', () => {
    let scale: RecordedScale;

    /** Opens the page on a scale; a shot ends once it is dry unless the settings say otherwise. */
    const open = async ({
      settings = ENDS_WHEN_DRY,
      scale: used = new RecordedScale(),
      ...setup
    }: Omit<BrewSetup, 'mode' | 'style'>) => {
      scale = used;
      await openBaristaMode({
        scale,
        // Saving by itself is for the form: a shot is always recorded.
        settings: { ...settings, brew_save_automatic_active: true },
        ...setup,
      });
    };

    it('is recorded with its graph, stops at the weight of its program and teaches its lag', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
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
      await driver.wait(2050);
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
          readAt: [376, 1764653564],
          weightTime: [376, 1731840.69],
          weight: [376, 1526990.4],
          weightBefore: [376, 1518821.1],
          smoothed: [376, 1507699.1],
          raw: [376, 1526990.4],
          flow: [376, 84394.281],
          flowPerSecond: [371, 81027.505],
          pressureTime: [375, 1722900.1],
          pressure: [375, 517362],
          temperatureTime: [375, 1722900.1],
          temperature: [375, 6556500],
          water: [375, 3946155],
          waterPerSecond: [375, 143065.8],
          predictedFlow: [306, 58289.11],
        },
        {
          readAt: [108, 41773756],
          weightTime: [108, 38525.1],
          weight: [108, 157665.7],
          weightBefore: [108, 155914],
          smoothed: [108, 153372.5],
          raw: [108, 157665.7],
          flow: [108, 19822.819],
          flowPerSecond: [101, 17169.668],
          pressureTime: [107, 38008.76],
          pressure: [107, 37891.5],
          temperatureTime: [107, 38008.76],
          temperature: [107, 537354],
          water: [107, 67065.3],
          waterPerSecond: [107, 9855.9],
          predictedFlow: [37, 1282.8],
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

    it('takes no first drip, as its page has no place for one', async () => {
      const machine = new SanremoStub();
      await open({ machine });
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 8000 });

      const { brew, said } = driver.result();
      expect([brew.coffee_first_drip_time, said]).toEqual([0, []]);
    });

    it('keeps what the page of the machine stores while it runs, and teaches its lag', async () => {
      const stored = { stopAtWeightP1: 36, stopAtWeightP2: 40 };
      const machine = new SanremoStub({ stored });
      await open({ machine });
      machine.pressProgram(1);
      await driver.play(fastShot, { to: 5000 });
      await driver.openMachinePage();
      await driver.setProgram('P2', { weight: 45, lag: 1.2 });
      await driver.play(fastShot, { from: 5000 });
      await driver.wait(3000);

      expect(driver.result().machine).toEqual({
        stopAtWeightP1: 36,
        residualLagTimeP1: 0.85,
        stopAtWeightP2: 45,
        residualLagTimeP2: 1.2,
        residualLagTimeP2SetAt: jasmine.any(Number),
      });
    });

    for (const { name, closes } of [
      { name: 'open', closes: false },
      { name: 'closed again', closes: true },
    ]) {
      it(`teaches nothing when its lag was set while it ran with another one, on a page that is ${name} at its end`, async () => {
        const stored = { stopAtWeightP1: 36, residualLagTimeP1: 1.5 };
        const machine = new SanremoStub({ stored });
        await open({ machine });
        machine.pressProgram(1);
        await driver.play(fastShot, { to: 5000 });
        await driver.openMachinePage();
        await driver.setProgram('P1', { lag: 0.9 });
        if (closes) {
          await driver.closeMachinePage();
        }
        await driver.play(fastShot, { from: 5000 });
        await driver.wait(3000);

        expect(driver.result().machine).toEqual({
          stopAtWeightP1: 36,
          residualLagTimeP1: 0.9,
          residualLagTimeP1SetAt: jasmine.any(Number),
        });
      });
    }

    it('is stopped as before when it begins while its weight and its lag are set anew, until that page is closed', async () => {
      const stored = { stopAtWeightP1: 36, residualLagTimeP1: 1.5 };
      const machine = new SanremoStub({ stored });
      await open({ machine });
      await driver.openMachinePage();
      await driver.setProgram('P1', { weight: 30, lag: 0.9 });

      machine.pressProgram(1);
      await driver.play(fastShot);
      // With the new lag alone that would be at 8257 ms.
      expect(driver.result().toMachine).toEqual([[7672, STOP_P1]]);
    });

    /** What comes of a shot of the manual program, which has no target. */
    const withoutTarget = async (stored: Record<string, unknown> = {}) => {
      const machine = new SanremoStub({ stored });
      await open({ machine });
      machine.pressProgram(4);
      await driver.play(fastShot, { to: 8300 });
      machine.endShot();
      await driver.play(fastShot, { from: 8300 });
      await driver.wait(3000);
      return driver.result();
    };

    it('leaves the lag of a program without a target as it is', async () => {
      const { machine, shots } = await withoutTarget();

      expect(machine).toEqual({});
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          pressure_profile: 'M',
          desired_beverage_quantity: 0,
          brew_beverage_quantity: 35.7,
          stopped_by_weight: false,
        }),
      ]);
    });

    it('leaves it also at the two seconds such shots drove it to before', async () => {
      const { machine } = await withoutTarget({ residualLagTimeM: 2 });

      expect(machine).toEqual({ residualLagTimeM: 2 });
    });

    it('works out no stop for a program without a target', async () => {
      const [{ flow }] = (await withoutTarget()).shots;
      expect(flow.weight.length).toBeGreaterThan(100);
      expect(flow.brewbyweight).toEqual([]);
    });

    test('works out no stop as long as the machine names no program', async () => {
      const machine = new YoumodStub({
        stored: { stopAtWeightP1: 36 },
        placeReports: 0,
      });
      await open({ machine });
      machine.pressPlace();
      await driver.play(weighed(20, (second) => 2 * second));
      const { flow, toMachine } = driver.result();
      expect(flow.weight.length).toBeGreaterThan(190);
      expect(flow.brewbyweight).toEqual([]);
      expect(toMachine.filter(([ms]) => ms > 0)).toEqual([]);
    });

    test('is stopped by no weight in its first six seconds', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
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

    test('records every weight in them, as the cup may only go on then', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
      machine.pressProgram(1);
      await driver.play(weighed(6, (second) => (second < 2 ? 0 : 60)));
      expect(
        driver
          .result()
          .flow.weight.slice(-40)
          .map(({ actual_weight }) => actual_weight),
      ).toEqual(Array<number>(40).fill(60));
    });

    test('takes no jump of more than five grams after them', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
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
      await open({ machine });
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

    test('is over once the page is left in the middle of it', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine, pressure: new RecordedPressure() });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.leave();
      const left = driver.result();
      expect(left.toSensor).withContext('has no part in it').toEqual([]);

      // The coffee flows on, past the weight the app would have stopped it at.
      await driver.play(stopAtWeight, { from: 20_000 });
      await driver.wait(5000);
      expect(driver.result()).toEqual(left);
      expect(driver.running()).toEqual([]);
    });

    it('is recorded in a browser too, where there is no scale', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await openBaristaMode({ machine, scale: undefined, inBrowser: true });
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

    it('leaves nothing of itself in the graph of the next one', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
      for (let shot = 0; shot < 2; shot++) {
        scale.put({ brew: 0 });
        machine.pressProgram(1);
        await driver.play(fastShot);
        await driver.wait(3050);
      }
      const [first, second] = driver.result().shots.map(({ flow }) => {
        const {
          weightTime,
          smoothed,
          flow: flows,
          flowPerSecond,
        } = inNumbers(flow);
        return { weightTime, smoothed, flows, flowPerSecond };
      });
      expect(second).toEqual(first);
    });

    itKnownWrong(
      'has no flow below zero when the scale takes a moment to tare the cup',
      'what it still reports of the cup flows in and then out again',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
        await open({
          machine,
          scale: new RecordedScale('scale', { tareTakes: 300 }),
        });
        scale.put({ vessel: 84 });
        await driver.wait(500);
        machine.pressProgram(1);
        await driver.wait(3000);
        const { realtimeFlow } = driver.result().flow;
        expect(least(realtimeFlow.map(({ flow_value }) => flow_value))).toBe(0);
      },
    );

    itKnownWrong(
      'learns nothing from a cup that was lifted',
      'takes what the scale shows without the cup as the end of the shot',
      async () => {
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 60 } });
        await open({ machine });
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
        const machine = new SanremoStub({ stored: { stopAtWeightP1: 40 } });
        machine.ignoresStops = true;
        await open({ machine });
        machine.pressProgram(1);
        await driver.play(lateStop);
        machine.endShot();
        await driver.wait(8000);
        expect(driver.result().machine).toEqual({ stopAtWeightP1: 40 });
      },
    );

    it('is one shot with all its coffee when the setting is off', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine, settings: {} });
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(3000);
      expect(
        driver.result().shots.map(({ brew }) => brew.brew_beverage_quantity),
      ).toEqual([35.7]);
    });

    it('is an espresso whatever the style of its method is', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      scale = new RecordedScale('scale', { twoCells: true });
      await driver.open({
        mode: 'barista',
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
        machine,
        scale,
        settings: ENDS_WHEN_DRY,
      });
      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      await driver.wait(3000);
      const [{ brew, flow }] = driver.result().shots;
      expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([37, 35.9]);
      expect(flow.weightSecond).toEqual([]);
    });

    it('weighs nothing without a scale', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open({ machine });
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
    });
  });
});

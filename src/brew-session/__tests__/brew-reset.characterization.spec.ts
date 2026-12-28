import { BrewFlow } from '../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { UplotRenderer } from '../../components/brews/graph/uplot-renderer';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  SAVES_ITSELF,
  SHOWS_TDS,
} from './brew-session-driver';
import { PlugStub, SanremoStub, STOP_P1 } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { importedMachineStub, importShot } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';

/** What a reset takes back of a brew, and what it leaves as it is. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { test, openEspresso, openPourOver, phase } = useBrewSession(
    (own) => (driver = own),
  );

  describe('a reset', () => {
    it('takes back the times, the graph and its pauses, and the next brew has its own', async () => {
      const scale = new RecordedScale();
      await openPourOver({ scale });
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      await driver.press('bloom');
      await driver.press('finish');
      await driver.wait(5000);
      await driver.press('resume');
      await driver.play(filter, { from: 10_000, to: 20_000 });
      await driver.press('finish');
      const thrownAway = driver.result();
      expect(thrownAway.brew.coffee_blooming_time).toBe(10);
      expect(thrownAway.flow.pauses.length).toBe(1);

      scale.put({ brew: 0 });
      await driver.press('reset');
      const { brew, flow } = driver.result();
      expect([brew.brew_time, brew.coffee_blooming_time]).toEqual([0, 0]);
      expect(inNumbers(flow)).toEqual({});
      expect(flow.pauses).toBeUndefined();
      expect(await driver.shown('time')).toBe('0:00');
      expect(await driver.shown('bloomTime')).toBe('0:00');
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare'],
        main: 'start',
      });

      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      expect(driver.result().brew.brew_time).toBe(10);
      expect(driver.result().flow.pauses).toBeUndefined();
      expect(driver.buttons().side).toEqual(['tare', 'bloom']);
    });

    describe('of times with milliseconds', () => {
      beforeEach(async () => {
        await openEspresso({
          scale: undefined,
          settings: { brew_milliseconds: true },
        });
        await driver.press('start');
        await driver.wait(2340);
        await driver.press('bloom');
        await driver.wait(3120);
        await driver.press('drip');
        await driver.press('finish');
      });

      const times = () => {
        const { brew } = driver.result();
        return {
          time: [brew.brew_time, brew.brew_time_milliseconds],
          bloom: [
            brew.coffee_blooming_time,
            brew.coffee_blooming_time_milliseconds,
          ],
          drip: [
            brew.coffee_first_drip_time,
            brew.coffee_first_drip_time_milliseconds,
          ],
        };
      };

      it('takes those back too, and offers to take bloom and first drip anew', async () => {
        expect(times()).toEqual({
          time: [5, 460],
          bloom: [2, 340],
          drip: [5, 460],
        });
        await driver.press('reset');
        expect(times()).toEqual({ time: [0, 0], bloom: [0, 0], drip: [0, 0] });
        expect(await driver.shown('time')).toBe('0:00.000');

        await driver.press('start');
        expect(driver.buttons().side).toEqual(['bloom', 'drip']);
      });

      it('shows no first drip any more', async () => {
        await driver.press('reset');
        expect(await driver.shown('firstDrip')).toBe('0:00.000');
      });
    });

    for (const { brew, amount, open, field, shownAs } of [
      {
        brew: 'pour-over',
        amount: 'the water',
        open: openPourOver,
        field: 'brew_quantity',
        shownAs: 'waterQuantity',
      },
      {
        brew: 'espresso',
        amount: 'the coffee',
        open: openEspresso,
        field: 'brew_beverage_quantity',
        shownAs: 'beverageQuantity',
      },
    ] as const) {
      describe(`of a weighed ${brew}`, () => {
        beforeEach(async () => {
          await open({ settings: {}, otherMethod: { hides: [field] } });
          await driver.press('start');
          await driver.play(fastShot);
          await driver.press('finish');
          expect(driver.result().brew[field]).toBeGreaterThan(35);
          await driver.press('reset');
        });

        it(`takes back ${amount}`, async () => {
          expect(driver.result().brew[field]).toBe(0);
          expect(await driver.shown(shownAs)).toBe('0');
        });

        it(`forgets that ${amount} was weighed, so that a typed amount is not stored with a method that does not show it`, async () => {
          await driver.enter(shownAs, '40');
          await driver.changeMethod();
          await driver.press('save');
          const [{ brew: saved }] = driver.result().brews;
          expect(saved[field]).toBe(0);
        });
      });
    }

    it('gives back the amount that was entered before the scale weighed another one', async () => {
      await openEspresso();
      await driver.enter('beverageQuantity', '40');
      await driver.press('start');
      await driver.play(fastShot);
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.7);

      await driver.press('reset');
      expect(await driver.shown('beverageQuantity')).toBe('40');
    });

    it('gives it back as well when a shot was imported, which the button of a scale then resets', async () => {
      const scale = new RecordedScale();
      await openEspresso({ machine: importedMachineStub('GAGGIMATE'), scale });
      await driver.enter('beverageQuantity', '40');
      await importShot(driver, { ms: 31_000, beverageQuantity: 36.2 });
      expect(await driver.shown('beverageQuantity')).toBe('36.2');

      scale.pressButton(SCALE_TIMER_COMMAND.RESET);
      await driver.wait(2000);

      expect(await driver.shown('time')).toBe('0:00');
      expect(await driver.shown('beverageQuantity')).toBe('40');
    });

    describe('of a brew that has called the webhook', () => {
      let plug: PlugStub;

      beforeEach(async () => {
        plug = new PlugStub(30);
        plug.install();
        const scale = new RecordedScale();
        await openEspresso({
          scale,
          settings: { ...ENDS_WHEN_DRY, brew_by_weight_webhook: plug.webhook },
        });
        await driver.press('start');
        await driver.play(fastShot);
        expect(plug.calls).toBe(1);
        scale.put({ brew: 0 });
        await driver.press('reset');
      });

      test('leaves the webhook its target, so that it is called for the next brew as well', async () => {
        await driver.press('start');
        await driver.play(weighed(8, (second) => 4 * second));
        expect(plug.calls).toBe(2);
      });
    });

    describe('of a brew whose concentration was measured', () => {
      beforeEach(() =>
        openEspresso({ settings: { ...ENDS_WHEN_DRY, ...SHOWS_TDS } }),
      );

      it('takes that back, too', async () => {
        await driver.press('start');
        await driver.play(fastShot);
        await driver.enter('tds', '9.5');
        await driver.press('reset');
        expect(driver.result().brew.tds).toBe(0);
        expect(await driver.shown('tds')).toBe('0');
      });

      it('leaves it where only a time was entered, as no brew is thrown away', async () => {
        await driver.enterTime('time', 28);
        await driver.enter('tds', '9.5');
        await driver.press('reset');
        expect(await driver.shown('tds')).toBe('9.5');
      });
    });

    itKnownWrong(
      'takes back the concentration of a stored brew that is recorded anew',
      'it stays, and the extraction of the new recording is worked out from it',
      async () => {
        await driver.open({
          mode: 'edit',
          style: PREPARATION_STYLE_TYPE.ESPRESSO,
          settings: SHOWS_TDS,
        });
        await driver.enter('tds', '9.5');
        await driver.press('reset');
        expect(await driver.shown('tds')).toBe('0');
      },
    );

    it('leaves the recipe as it was entered', async () => {
      await openEspresso();
      await driver.enter('grindSize', '4.2');
      await driver.enter('temperature', '93');
      await driver.enter('note', 'Finer than yesterday');
      const recipe = () => {
        const { grind_weight, grind_size, brew_temperature, note } =
          driver.result().brew;
        return [Number(grind_weight), grind_size, brew_temperature, note];
      };
      const entered = recipe();
      await driver.press('start');
      await driver.play(fastShot);

      await driver.press('reset');
      expect(recipe()).toEqual(entered);
      expect(await driver.shown('dose')).toBe('18');
      expect(await driver.shown('grindSize')).toBe('4.2');
      expect(await driver.shown('temperature')).toBe('93');
      expect(await driver.shown('note')).toBe('Finer than yesterday');
    });

    test('leaves the stop of the machine with its lag, so the next shot ends as the one before', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        scale,
        machine: new SanremoStub({
          stopAtWeight: 36,
          stored: { brewResidualLagTimeP1: 1.5 },
        }),
      });
      const shot = async () => {
        await driver.press('start');
        await driver.play(stopAtWeight);
        const { toMachine, machine } = driver.result();
        return { stop: toMachine.at(-1), machine };
      };
      const first = await shot();
      expect(first.stop).toEqual([32368, STOP_P1]);

      // The machine takes a moment to end its shot.
      await driver.wait(3000);
      scale.put({ brew: 0 });
      await driver.press('reset');
      expect(await shot()).toEqual(first);
    });

    it('leaves the graph to compare with, which is stored with the next brew', async () => {
      const compareWith = Object.assign(new BrewFlow(), {
        temperatureFlow: [
          {
            timestamp: '08:00:01.000',
            brew_time: '1.0',
            actual_temperature: 91,
            old_temperature: 90,
          },
        ],
      });
      const scale = new RecordedScale();
      await openEspresso({ compareWith, scale });
      await driver.press('start');
      await driver.play(fastShot);
      scale.put({ brew: 0 });
      await driver.press('reset');
      await driver.press('start');
      await driver.play(gap);
      await driver.press('save');

      const { brews } = driver.result();
      expect(brews.length).toBe(1);
      expect(inNumbers(brews[0].comparedWith)).toEqual(inNumbers(compareWith));
      expect(inNumbers(brews[0].flow).weight).toEqual([290, 902912.5]);
    });

    test('takes back the graph also when the scale is gone by then', async () => {
      await openEspresso();
      await driver.press('start');
      await driver.play(fastShot);
      await driver.disconnectScale();
      const { toScale } = driver.result();

      await driver.press('reset');
      const { brew, flow } = driver.result();
      expect(inNumbers(flow)).toEqual({});
      expect([brew.brew_time, brew.coffee_first_drip_time]).toEqual([0, 0]);
      expect(phase()).toBe('before');
      expect(driver.result().toScale).toEqual(toScale);
    });

    test('takes back the graph of a machine without a scale, and tells the machine nothing', async () => {
      await openEspresso({ machine: new SanremoStub(), scale: undefined });
      await driver.press('start');
      await driver.wait(10_000);
      await driver.press('finish');
      const { toMachine, flow } = driver.result();
      expect(flow.pressureFlow.length).toBeGreaterThan(50);

      await driver.press('reset');
      await driver.wait(2000);
      expect(inNumbers(driver.result().flow)).toEqual({});
      expect(driver.result().brew.brew_time).toBe(0);
      expect(driver.result().toMachine).toEqual(toMachine);
    });

    it('leaves no message over the app where the graph cannot be drawn anew', async () => {
      await openEspresso();
      await driver.press('start');
      await driver.wait(3000);
      await driver.press('finish');
      const failure = new Error('no room to draw in');
      // Nothing is painted here, so it is a spy already.
      const painted: object = UplotRenderer.prototype;
      (painted as { setSeries: jasmine.Spy }).setSeries.and.throwError(failure);

      await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
        await driver.tap('reset');
        expect(driver.isCovered()).toBeTrue();
        await driver.wait(2000);
        expect(uncaught).toHaveBeenCalledOnceWith(failure);
      });

      expect(driver.isCovered()).toBeFalse();
    });

    it('sets a timer without any device back at once, with its pauses', async () => {
      await openPourOver({ scale: undefined });
      await driver.press('start');
      await driver.wait(5000);
      await driver.press('finish');
      await driver.wait(3000);
      await driver.press('resume');
      await driver.press('finish');
      expect(driver.result().flow.pauses.length).toBe(1);

      await driver.press('reset');
      expect(await driver.shown('time')).toBe('0:00');
      expect(driver.result().flow.pauses).toBeUndefined();
      expect(driver.result().waits).toEqual([]);

      await driver.press('start');
      await driver.wait(2000);
      expect(driver.result().brew.brew_time).toBe(2);
    });

    it('is offered for a time that was entered before the start, and takes it back', async () => {
      await openPourOver({ scale: undefined });
      expect(driver.buttons().side).toEqual([]);
      await driver.enterTime('time', 90);
      expect(driver.buttons().side).toEqual(['reset']);

      await driver.press('reset');
      expect(await driver.shown('time')).toBe('0:00');
      expect(driver.result().brew.brew_time).toBe(0);
      expect(driver.buttons().side).toEqual([]);
    });

    it('ends the countdown to an automatic save', async () => {
      await openEspresso({
        settings: { ...ENDS_WHEN_DRY, ...SAVES_ITSELF },
      });
      await driver.press('start');
      await driver.play(fastShot);
      expect(driver.result().messages).toEqual(['SAVING_BREW_COUNTDOWN']);

      await driver.press('reset');
      await driver.wait(6000);
      expect(driver.result().brews).toEqual([]);
      expect(driver.result().closed).toBeFalse();
    });
  });
});

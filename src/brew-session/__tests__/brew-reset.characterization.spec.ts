import { BrewFlow } from '../../classes/brew/brewFlow';
import { ManageBrewParameter } from '../../classes/parameter/manageBrewParameter';
import { Settings } from '../../classes/settings/settings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { anEspresso, aPourOver, useBrewDriver } from './brew-cases';
import { inNumbers, weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { answerAt, jsonResponse } from './fake-network';
import { SanremoStub, STOP_P1 } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';

/** What a reset takes back of a brew, and what it leaves as it is. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  useBrewDriver((own) => (driver = own));

  describe('a reset', () => {
    it('takes back the times, the graph and its pauses, and the next brew has its own', async () => {
      const scale = new RecordedScale();
      await driver.open(aPourOver({ scale }));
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
        await driver.open(
          anEspresso({
            scale: undefined,
            settings: { brew_milliseconds: true },
          }),
        );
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

      itKnownWrong(
        'shows no first drip any more',
        'its field keeps the milliseconds of the one that was thrown away',
        async () => {
          await driver.press('reset');
          expect(await driver.shown('firstDrip')).toBe('0:00.000');
        },
      );
    });

    for (const { brew, amount, open, field, shownAs } of [
      {
        brew: 'pour-over',
        amount: 'the water',
        open: aPourOver,
        field: 'brew_quantity',
        shownAs: 'waterQuantity',
      },
      {
        brew: 'espresso',
        amount: 'the coffee',
        open: anEspresso,
        field: 'brew_beverage_quantity',
        shownAs: 'beverageQuantity',
      },
    ] as const) {
      describe(`of a weighed ${brew}`, () => {
        beforeEach(async () => {
          await driver.open(
            open({ settings: {}, otherMethod: { hides: [field] } }),
          );
          await driver.press('start');
          await driver.play(fastShot);
          await driver.press('finish');
          expect(driver.result().brew[field]).toBeGreaterThan(35);
          await driver.press('reset');
        });

        itKnownWrong(
          `takes back ${amount}`,
          'the amount of the brew that was thrown away stays, and is stored when nothing else is weighed',
          () => {
            expect(driver.result().brew[field]).toBe(0);
          },
        );

        itKnownWrong(
          `forgets that ${amount} was weighed, so that a typed amount is not stored with a method that does not show it`,
          'it counts as weighed until the form is left, and what was weighed is stored whatever the method shows',
          async () => {
            await driver.enter(shownAs, '40');
            await driver.changeMethod();
            await driver.press('save');
            const [{ brew: saved }] = driver.result().brews;
            expect(saved[field]).toBe(0);
          },
        );
      });
    }

    describe('of a brew that has called the webhook', () => {
      let calls: number;

      beforeEach(async () => {
        calls = 0;
        answerAt('http://plug.test', () => {
          calls++;
          return Promise.resolve(jsonResponse({}));
        });
        const { brew_by_weight_webhook } = new Settings();
        const scale = new RecordedScale();
        await driver.open(
          anEspresso({
            scale,
            settings: {
              ...ENDS_WHEN_DRY,
              brew_by_weight_webhook: {
                ...brew_by_weight_webhook,
                active: true,
                url: 'http://plug.test/off',
                defaultTargetWeight: 30,
              },
            },
          }),
        );
        await driver.press('start');
        await driver.play(fastShot);
        expect(calls).toBe(1);
        scale.put({ brew: 0 });
        await driver.press('reset');
      });

      itKnownWrong(
        'leaves the webhook its target, so that it is called for the next brew as well',
        'the amount of the brew that was thrown away has become the target of the next one',
        async () => {
          await driver.press('start');
          await driver.play(weighed(8, (second) => 4 * second));
          expect(calls).toBe(2);
        },
      );
    });

    itKnownWrong(
      'takes back the concentration that was measured of the brew',
      'it stays in its field, and the extraction is worked out from it',
      async () => {
        const manage_parameters = new ManageBrewParameter();
        manage_parameters.tds = true;
        await driver.open(
          anEspresso({ settings: { ...ENDS_WHEN_DRY, manage_parameters } }),
        );
        await driver.press('start');
        await driver.play(fastShot);
        await driver.enter('tds', '9.5');
        await driver.press('reset');
        expect(Number(driver.result().brew.tds)).toBe(0);
      },
    );

    it('leaves the recipe as it was entered', async () => {
      await driver.open(anEspresso());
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

    it('leaves the stop of the machine with its lag, so the next shot ends as the one before', async () => {
      const scale = new RecordedScale();
      await driver.open(
        anEspresso({
          scale,
          machine: new SanremoStub({
            stopAtWeight: 36,
            stored: { brewResidualLagTimeP1: 1.5 },
          }),
        }),
      );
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
      await driver.open(anEspresso({ compareWith, scale }));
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

    it('takes back the graph also when the scale is gone by then', async () => {
      await driver.open(anEspresso());
      await driver.press('start');
      await driver.play(fastShot);
      await driver.disconnectScale();
      const { toScale } = driver.result();

      await driver.press('reset');
      const { brew, flow } = driver.result();
      expect(inNumbers(flow)).toEqual({});
      expect([brew.brew_time, brew.coffee_first_drip_time]).toEqual([0, 0]);
      expect(driver.buttons().phase).toBe('before');
      expect(driver.result().toScale).toEqual(toScale);
    });

    it('takes back the graph of a machine without a scale, and tells the machine nothing', async () => {
      await driver.open(
        anEspresso({ machine: new SanremoStub(), scale: undefined }),
      );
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

    it('sets a timer without any device back at once, with its pauses', async () => {
      await driver.open(aPourOver({ scale: undefined }));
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
      await driver.open(aPourOver({ scale: undefined }));
      expect(driver.buttons().side).toEqual([]);
      await driver.enterTime(90);
      expect(driver.buttons().side).toEqual(['reset']);

      await driver.press('reset');
      expect(await driver.shown('time')).toBe('0:00');
      expect(driver.result().brew.brew_time).toBe(0);
      expect(driver.buttons().side).toEqual([]);
    });

    it('ends the countdown to an automatic save', async () => {
      await driver.open(
        anEspresso({
          settings: {
            ...ENDS_WHEN_DRY,
            brew_save_automatic_active: true,
            brew_save_automatic_active_delay: 4,
          },
        }),
      );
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

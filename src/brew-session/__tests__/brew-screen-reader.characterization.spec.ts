import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  SAVES_ITSELF,
  TAKES_OVER_LAST,
} from './brew-session-driver';
import { aMeticulous, SanremoStub, START_P1 } from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import { useBrewSession } from './use-brew-session';

/** The start does not open the live view over the form. */
const IN_THE_FORM: Partial<ISettings> = {
  bluetooth_scale_maximize_on_start_timer: false,
};

/** How a brew is made without looking at the screen. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openPourOver, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  const spoken = () => driver.result().spoken;

  describe('the double tap with two fingers', () => {
    it('starts a brew as "Start" does, and says so', async () => {
      const scale = new RecordedScale();
      await openPourOver({ scale, voiceOver: true, settings: IN_THE_FORM });
      scale.put({ vessel: 300 });
      await driver.wait(500);

      await driver.magicTap();
      expect(phase()).toBe('running');
      expect(driver.result().toScale).toEqual([...SET_BACK, 'TARE', 'START']);
      expect(spoken()).toEqual(['Started']);

      await driver.play(filter, { to: 5000 });
      expect(driver.result().flow.weight.length).toBeGreaterThan(40);
    });

    it('starts the machine as well, once', async () => {
      await openEspresso({
        voiceOver: true,
        machine: new SanremoStub(),
        settings: IN_THE_FORM,
      });
      await driver.magicTap();
      await driver.wait(2000);
      expect(commands()).toEqual([START_P1]);
      expect(phase()).toBe('running');
    });

    it('ends the brew, and says when and with how much on the scale', async () => {
      await openPourOver({ voiceOver: true, settings: IN_THE_FORM });
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      const [{ actual_weight }] = driver.result().flow.weight.slice(-1);

      await driver.magicTap();
      expect(phase()).toBe('done');
      expect(driver.result().toScale.at(-1)).toBe('STOP');
      expect(spoken()).toEqual([`Stopped at 0:20, ${actual_weight} grams`]);
    });

    it('says how much counts for the brew where the weight of the scale is ignored', async () => {
      const scale = new RecordedScale();
      await openPourOver({
        scale,
        voiceOver: true,
        settings: {
          ...IN_THE_FORM,
          bluetooth_scale_ignore_weight_button_active: true,
        },
      });
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      const [{ actual_weight }] = driver.result().flow.weight.slice(-1);
      await driver.press('ignore');
      scale.put({ vessel: 300 });
      await driver.wait(1000);

      await driver.magicTap();
      expect(spoken()).toEqual([`Stopped at 0:21, ${actual_weight} grams`]);
    });

    it('says the time alone where there is no scale', async () => {
      await openPourOver({ voiceOver: true, scale: undefined });
      await driver.magicTap();
      await driver.wait(65_000);
      await driver.magicTap();
      expect(phase()).toBe('done');
      expect(spoken()).toEqual(['Started', 'Stopped at 1:05']);
    });

    it('leaves a brew alone that is done, and says what to do first', async () => {
      await openPourOver({ voiceOver: true, settings: IN_THE_FORM });
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      await driver.press('finish');
      const done = driver.result();

      await driver.magicTap();
      await driver.wait(5000);
      expect(driver.result()).toEqual({
        ...done,
        spoken: ['Brew time 0:20. Reset the timer before you start again.'],
      });
    });

    it('starts over the time of the last brew as "Start" does, while its bloom time and first drip stay', async () => {
      const taken = { coffee_blooming_time: 30, coffee_first_drip_time: 12 };
      await openPourOver({
        voiceOver: true,
        before: { ...taken, brew_time: 42 },
        settings: { ...IN_THE_FORM, ...TAKES_OVER_LAST },
      });
      expect(driver.result().brew).toEqual(
        jasmine.objectContaining({ ...taken, brew_time: 42 }),
      );

      await driver.magicTap();
      await driver.wait(3000);
      expect(phase()).toBe('running');
      expect(driver.result().brew).toEqual(
        jasmine.objectContaining({ ...taken, brew_time: 3 }),
      );
      expect(spoken()).toEqual(['Started']);
    });

    it('leaves a time alone that was entered, which has to be reset before a scale records the brew', async () => {
      await openPourOver({ voiceOver: true, settings: IN_THE_FORM });
      await driver.enterTime('time', 25);

      await driver.magicTap();
      await driver.wait(1000);
      expect(phase()).toBe('before');
      expect(driver.result().brew.brew_time).toBe(25);
      expect(driver.result().messages).toEqual([
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
      ]);
      expect(spoken()).toEqual([]);
    });

    for (const [name, make] of [
      [
        'a Sanremo YOU that is only recorded',
        () => new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
      ],
      ['a Meticulous without a profile', () => aMeticulous({ chosen: false })],
    ] as const) {
      it(`waits for the shot of ${name}, and stops waiting with the next one`, async () => {
        const scale = new RecordedScale();
        await openEspresso({
          voiceOver: true,
          machine: make(),
          scale,
          settings: { ...IN_THE_FORM, ...SAVES_ITSELF },
        });

        await driver.magicTap();
        await driver.wait(2000);
        expect(phase()).toBe('waiting');
        // The message tells to start the shot at the machine now.
        expect(driver.result().messages).toEqual(['BREW_BAR.WAITING']);
        expect(spoken()).toEqual([]);

        scale.put({ vessel: 150 });
        await driver.magicTap();
        await driver.wait(6000);
        const { brew, brews, said, messages } = driver.result();
        expect(phase()).toBe('before');
        expect(said).toEqual(['No longer waiting for the machine']);
        expect(spoken()).toEqual([]);
        expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([0, 0]);
        // Nothing that ended a brew counts down to save it.
        expect(messages).toEqual(['BREW_BAR.WAITING']);
        expect(brews).toEqual([]);
      });
    }

    it('starts only one brew when it is repeated while the app counts down', async () => {
      await openPourOver({
        voiceOver: true,
        scale: undefined,
        settings: {
          brew_timer_start_delay_active: true,
          brew_timer_start_delay_time: 3,
        },
      });
      await Promise.all([driver.magicTap(), driver.magicTap()]);
      await driver.wait(3000);
      expect(driver.result().waits.length).withContext('seconds').toBe(3);
      expect(driver.result().brew.brew_time).toBe(3);
      expect(spoken()).toEqual(['Started']);
    });

    describe('while a brew is shown in the live view', () => {
      beforeEach(async () => {
        await openPourOver({ voiceOver: true });
        await driver.press('start');
        await driver.play(filter, { to: 5000 });
        expect(driver.result().dialogs).toEqual(['brew-flow']);
      });

      itKnownWrong(
        'ends the brew',
        'nothing happens, as the live view lies over the form it works on',
        async () => {
          await driver.magicTap();
          expect(phase()).toBe('done');
        },
      );
    });

    for (const { left, begin, toScale } of [
      {
        left: 'before the start',
        begin: () => Promise.resolve(),
        toScale: ['STOP'],
      },
      {
        left: 'in the middle of the brew',
        begin: () => driver.press('start'),
        toScale: ['START', 'STOP'],
      },
    ]) {
      it(`does nothing any more while a form closes that was left ${left}`, async () => {
        await openPourOver({
          voiceOver: true,
          settings: IN_THE_FORM,
          closingTakes: 500,
        });
        await begin();
        await driver.leave();
        expect(driver.running()).withContext('still closing').not.toEqual([]);

        await driver.magicTap();
        await driver.wait(2000);
        expect(driver.result().toScale).toEqual([...SET_BACK, ...toScale]);
        expect(spoken()).toEqual([]);
      });
    }
  });

  describe('the focus', () => {
    beforeEach(() => openPourOver({ scale: undefined }));

    it('stays on the main button from "Start" to "Done" and "Save"', async () => {
      await driver.press('start');
      const running = driver.focused();
      await driver.press('finish');
      expect([running, driver.focused()]).toEqual(['finish', 'save']);
    });

    for (const action of ['resume', 'reset'] as const) {
      it(`goes on to the main button after "${action}"`, async () => {
        await driver.press('start');
        await driver.wait(2000);
        await driver.press('finish');
        await driver.press(action);
        expect(driver.focused()).toBe(driver.buttons().main);
      });
    }

    it('goes on to "Done" when the time of the bloom was taken', async () => {
      await driver.press('start');
      await driver.wait(2000);
      await driver.press('bloom');
      expect(driver.focused()).toBe('finish');
    });
  });

  describe('a screen reader', () => {
    it('is told what a tap has taken or left out', async () => {
      await openPourOver({
        settings: {
          ...IN_THE_FORM,
          bluetooth_scale_ignore_weight_button_active: true,
        },
      });
      await driver.press('start');
      await driver.play(filter, { to: 3000 });
      await driver.press('ignore');
      await driver.press('ignore');
      await driver.press('bloom');
      expect(driver.result().said).toEqual([
        'LIVE.WEIGHT_IGNORED',
        'LIVE.WEIGHT_TAKEN',
        'BREW_DATA_COFFEE_BLOOMING_TIME, 0:03',
      ]);
    });

    describe('when a brew has ended by itself', () => {
      beforeEach(async () => {
        await openEspresso({ settings: { ...ENDS_WHEN_DRY, ...IN_THE_FORM } });
        await driver.press('start');
        await driver.play(gap);
        expect(phase()).toBe('done');
      });

      itKnownWrong(
        'is told so',
        'nothing is said, only the time stands still',
        () => {
          const said = driver
            .result()
            .said.filter((text) => text !== 'LIVE.FIRST_DRIP');
          expect(said.length).toBe(1);
        },
      );
    });
  });
});

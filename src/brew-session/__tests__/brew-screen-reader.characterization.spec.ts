import { Settings } from '../../classes/settings/settings';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { anEspresso, aPourOver, useBrewDriver } from './brew-cases';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { SanremoStub, START_P1 } from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';

/** The start does not open the live view over the form. */
const IN_THE_FORM: Partial<ISettings> = {
  bluetooth_scale_maximize_on_start_timer: false,
};

/** How a brew is made without looking at the screen. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  useBrewDriver((own) => (driver = own));

  const phase = () => driver.buttons().phase;
  const spoken = () => driver.result().spoken;

  describe('the double tap with two fingers', () => {
    it('starts a brew as "Start" does, and says so', async () => {
      const scale = new RecordedScale();
      await driver.open(
        aPourOver({ scale, voiceOver: true, settings: IN_THE_FORM }),
      );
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
      await driver.open(
        anEspresso({
          voiceOver: true,
          machine: new SanremoStub(),
          settings: IN_THE_FORM,
        }),
      );
      await driver.magicTap();
      await driver.wait(2000);
      expect(driver.result().toMachine.map(([, command]) => command)).toEqual([
        START_P1,
      ]);
      expect(phase()).toBe('running');
    });

    it('ends the brew, and says when and with how much on the scale', async () => {
      await driver.open(aPourOver({ voiceOver: true, settings: IN_THE_FORM }));
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      const [{ actual_weight }] = driver.result().flow.weight.slice(-1);

      await driver.magicTap();
      expect(phase()).toBe('done');
      expect(driver.result().toScale.at(-1)).toBe('STOP');
      expect(spoken()).toEqual([`Stopped at 0:20, ${actual_weight} grams`]);
    });

    it('says the time alone where there is no scale', async () => {
      await driver.open(aPourOver({ voiceOver: true, scale: undefined }));
      await driver.magicTap();
      await driver.wait(65_000);
      await driver.magicTap();
      expect(phase()).toBe('done');
      expect(spoken()).toEqual(['Started', 'Stopped at 1:05']);
    });

    it('leaves a brew alone that is done, and says what to do first', async () => {
      await driver.open(aPourOver({ voiceOver: true, settings: IN_THE_FORM }));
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

    it('takes back the time of another brew before it starts this one', async () => {
      const { manage_parameters } = new Settings();
      manage_parameters.set_last_coffee_brew = true;
      await driver.open(
        aPourOver({
          voiceOver: true,
          before: { brew_time: 42 },
          settings: { ...IN_THE_FORM, manage_parameters },
        }),
      );
      expect(driver.result().brew.brew_time).toBe(42);

      await driver.magicTap();
      await driver.wait(3000);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(3);
      expect(spoken()).toEqual(['Reset and started']);
    });

    it('starts only one brew when it is repeated while the app counts down', async () => {
      await driver.open(
        aPourOver({
          voiceOver: true,
          scale: undefined,
          settings: {
            brew_timer_start_delay_active: true,
            brew_timer_start_delay_time: 3,
          },
        }),
      );
      await Promise.all([driver.magicTap(), driver.magicTap()]);
      await driver.wait(3000);
      expect(driver.result().waits.length).withContext('seconds').toBe(3);
      expect(driver.result().brew.brew_time).toBe(3);
      expect(spoken()).toEqual(['Started']);
    });

    describe('while a brew is shown in the live view', () => {
      beforeEach(async () => {
        await driver.open(aPourOver({ voiceOver: true }));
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
        await driver.open(
          aPourOver({
            voiceOver: true,
            settings: IN_THE_FORM,
            closingTakes: 500,
          }),
        );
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
    beforeEach(() => driver.open(aPourOver({ scale: undefined })));

    itKnownWrong(
      'stays on the main button from "Start" to "Done" and "Save"',
      'each of them is a new button, so a screen reader starts again at the top of the page',
      async () => {
        await driver.press('start');
        const running = driver.focused();
        await driver.press('finish');
        expect([running, driver.focused()]).toEqual(['finish', 'save']);
      },
    );

    for (const action of ['resume', 'reset'] as const) {
      itKnownWrong(
        `goes on to the main button after "${action}"`,
        'the tapped button goes, and the focus with it',
        async () => {
          await driver.press('start');
          await driver.wait(2000);
          await driver.press('finish');
          await driver.press(action);
          expect(driver.focused()).toBe(driver.buttons().main);
        },
      );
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
      await driver.open(
        aPourOver({
          settings: {
            ...IN_THE_FORM,
            bluetooth_scale_ignore_weight_button_active: true,
          },
        }),
      );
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
        await driver.open(
          anEspresso({ settings: { ...ENDS_WHEN_DRY, ...IN_THE_FORM } }),
        );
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

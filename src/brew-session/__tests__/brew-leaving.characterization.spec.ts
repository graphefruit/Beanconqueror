import { anEspresso, aPourOver, useBrewDriver } from './brew-cases';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import filter from './recordings/filter.json';
import stopAtWeight from './recordings/stop-at-weight.json';

const QUESTION = 'PAGE_BREW_DISCARD_CONFIRM';
/** "New brew" of the widget, of an app shortcut or of a tag. */
const NEW_BREW = 'beanconqueror://START_BREW';

/** How a brew is kept or given up when its user goes elsewhere. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  useBrewDriver((own) => (driver = own));

  const phase = () => driver.buttons().phase;
  const asked = () =>
    driver.result().messages.filter((message) => message === QUESTION).length;

  for (const { way, goBack } of [
    { way: 'the back button of the phone', goBack: () => driver.pressBack() },
    { way: 'the button at the top', goBack: () => driver.leave() },
  ]) {
    describe(`leaving by ${way}`, () => {
      /** Goes back in the middle of a shot that is shown in the form. */
      const leaveShot = async (answer: 'yes' | 'no') => {
        await driver.open(
          anEspresso({
            machine: new SanremoStub({ stopAtWeight: 36 }),
            settings: {
              ...ENDS_WHEN_DRY,
              bluetooth_scale_maximize_on_start_timer: false,
            },
          }),
        );
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 20_000 });
        driver.answerQuestions(answer);
        await goBack();
      };

      it('asks in the middle of a shot, which goes on to its end with "no"', async () => {
        await leaveShot('no');
        expect(asked()).toBe(1);
        expect(phase()).toBe('running');

        await driver.play(stopAtWeight, { from: 20_000 });
        const { brew, flow, toMachine, closed } = driver.result();
        expect(closed).toBeFalse();
        expect(phase()).toBe('done');
        expect(flow.weight.length).toBe(stopAtWeight.readings.length);
        expect(brew.brew_beverage_quantity).toBe(35.9);
        expect(toMachine.map(([, command]) => command)).toEqual([
          START_P1,
          STOP_P1,
        ]);
      });

      it('gives the shot up with "yes", and nothing of it is stored', async () => {
        await leaveShot('yes');
        expect(asked()).toBe(1);
        expect(driver.result().closed).toBeTrue();
        await driver.wait(5000);
        expect(driver.result().brews).toEqual([]);
        expect(driver.running()).toEqual([]);
      });

      it('asks also after "Done", as long as the brew is not saved', async () => {
        await driver.open(aPourOver({ scale: undefined }));
        await driver.press('start');
        await driver.wait(5000);
        await driver.press('finish');
        driver.answerQuestions('no');
        await goBack();
        expect(asked()).toBe(1);

        await driver.press('save');
        expect(driver.result().brews.map(({ brew }) => brew.brew_time)).toEqual(
          [5],
        );
        expect(driver.result().closed).toBeTrue();
      });

      it('asks nothing while the app waits for the first weight, and it waits no more', async () => {
        await driver.open(
          aPourOver({
            settings: { bluetooth_scale_listening_threshold_active: true },
          }),
        );
        await driver.press('waitForScale');
        await goBack();
        expect(asked()).toBe(0);
        expect(driver.result().closed).toBeTrue();

        const left = driver.result();
        await driver.play(filter, { to: 5000 });
        expect(driver.result()).toEqual(left);
        expect(driver.running()).toEqual([]);
      });
    });
  }

  describe('a link to a new brew', () => {
    it('opens nothing over a brew that is recorded, and the app says so', async () => {
      await driver.open(aPourOver());
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      const { dialogs, toScale } = driver.result();

      await driver.openLink(NEW_BREW);
      await driver.play(filter, { from: 10_000, to: 20_000 });
      const now = driver.result();
      expect(now.messages).toEqual(['TOAST_BREW_RECORDING']);
      expect(now.dialogs).toEqual(dialogs);
      expect(now.toScale).withContext('left alone').toEqual(toScale);
      expect(now.brew.brew_time).toBe(20);
      expect(now.flow.weight.length).toBe(
        filter.readings.filter(([ms]) => ms < 20_000).length,
      );
      expect(phase()).toBe('running');
    });
  });
});

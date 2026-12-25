import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, SAVES_ITSELF } from './brew-session-driver';
import { aMeticulous } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import { importedMachineStub, importShot } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';

const SHOT = { ms: 31_000, beverageQuantity: 36.2 };

/** What becomes of a brew in whose place a shot of the machine is imported. */
describe('A shot that is imported', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, awaitShot, phase } = useBrewSession(
    (own) => (driver = own),
  );

  /** The time and the coffee of the brew, as it would be saved. */
  const brewed = () => {
    const { brew_time, brew_beverage_quantity } = driver.result().brew;
    return [brew_time, brew_beverage_quantity];
  };

  describe('ends what is still under way', () => {
    it('a brew that runs: its clock stands, and nothing is recorded any more', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale,
        settings: SAVES_ITSELF,
      });
      await driver.press('timer');
      await driver.play(weighed(8, (second) => 2 * second));

      await importShot(driver, SHOT);
      scale.put({ brew: 40 });
      await driver.wait(6000);

      expect(brewed()).toEqual([31, 36.2]);
      expect(phase()).toBe('done');
      expect(driver.result().flow.weight).toEqual([]);
      expect(driver.result().messages).toEqual([]);
      expect(driver.result().closed)
        .withContext('it does not save itself')
        .toBeFalse();
    });

    it('the wait for the first weight, which starts nothing any more', async () => {
      const scale = new RecordedScale();
      await openEspresso({
        machine: importedMachineStub('GAGGIMATE'),
        scale,
        settings: { bluetooth_scale_listening_threshold_active: true },
      });
      await driver.press('waitForScale');

      await importShot(driver, SHOT);
      const { messages } = driver.result();
      scale.put({ brew: 4 });
      await driver.wait(2000);

      expect(driver.state().phase).not.toBe('waiting');
      expect(brewed()).toEqual([31, 36.2]);
      expect(driver.result().messages).toEqual(messages);
    });

    it('the wait for the machine, whose next shot is none of this brew', async () => {
      const machine = aMeticulous({ chosen: false });
      await awaitShot({ machine, scale: undefined });
      await driver.wait(2000);

      await importShot(driver, SHOT);
      machine.brew();
      await driver.wait(10_000);

      expect(brewed()).toEqual([31, 36.2]);
      expect(phase()).toBe('done');
      expect(driver.result().flow.pressureFlow).toEqual([]);
    });
  });
});

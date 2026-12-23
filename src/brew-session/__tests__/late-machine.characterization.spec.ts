import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { anEspresso, useBrewDriver } from './brew-cases';
import { BrewSessionDriver } from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { runScript, SCRIPTS, XeniaStub } from './xenia-stub';

/** A machine that is not there yet, or not completely, when its brew begins. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const logged = useBrewDriver((own) => (driver = own));

  const phase = () => driver.buttons().phase;
  const commands = () =>
    driver.result().toMachine.map(([, command]) => command);

  describe('a Xenia that answers only once the timer runs', () => {
    beforeEach(async () => {
      const machine = new XeniaStub();
      machine.answersAfter = 3000;
      const scale = new RecordedScale();
      await driver.open(anEspresso({ scale, otherMethod: { machine } }));
      await driver.changeMethod();
      // The message that the machine is looked for covers the app, not the scale.
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(1000);
      expect(phase()).withContext('while it is looked for').toBe('running');
      await driver.wait(6000);
    });

    it('stops the timer, so that none of its scripts runs', () => {
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(2);
      expect(commands()).toEqual([]);
      expect(driver.result().messages).toEqual([]);
    });

    it('is still told nothing when the brew then goes on', async () => {
      await driver.press('resume');
      await driver.play(stopAtWeight, { to: 20_000 });
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(22);
      expect(driver.result().flow.weight.length).toBeGreaterThan(190);
      expect(commands()).toEqual([]);
    });
  });

  itKnownWrong(
    'starts a Xenia with its chosen script also when the list of the scripts did not load',
    'the script counts as deleted: it is taken out of the brew, and the next one does not know it any more',
    async () => {
      logged.push(
        'XeniaDevice: Error in getScripts(): TypeError: Failed to fetch',
      );
      const machine = new XeniaStub({ start: 3 });
      machine.silent.add(SCRIPTS);
      await driver.open(anEspresso({ machine }));
      await driver.press('start');
      expect(commands()).toEqual([runScript(3)]);
    },
  );
});

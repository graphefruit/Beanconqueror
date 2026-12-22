import { itKnownWrong } from '../../test-utils/known-wrong';
import { OpenBarista, useBaristaMode } from './barista-mode';
import { SET_BACK } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';

/**
 * When the app tares the scale of a barista shot. Whoever pulls it may put
 * the cup down, lift it or take another one in its first seconds.
 */
describe('The cup of a barista shot', () => {
  const open = useBaristaMode();

  /** How often the scale was tared since the page was opened. */
  const taresOf = ({ driver }: OpenBarista) =>
    driver
      .result()
      .toScale.slice(SET_BACK.length)
      .filter((command) => command === 'TARE').length;
  /** Starts a shot and lets it run until its clock shows `second`. */
  const runUntil = async ({ driver, machine }: OpenBarista, second: number) => {
    machine.pressProgram(1);
    const shown = () => driver.result().brew.brew_time;
    for (let waited = 0; waited < 10_000; waited += 100) {
      await driver.wait(100);
      if (shown() === second) {
        return;
      }
    }
    throw new Error(`The clock shows ${shown()} s, not ${second} s`);
  };

  it('is tared when the shot starts, also with "Tare on start" off', async () => {
    const barista = await open({
      settings: { bluetooth_scale_tare_on_start_timer: false },
    });
    barista.scale.put({ vessel: 84 });
    await barista.driver.wait(500);
    expect(taresOf(barista)).withContext('before the shot').toBe(0);
    await runUntil(barista, 1);
    expect(taresOf(barista)).toBe(1);
    expect(barista.driver.result().flow.weight.at(-1).actual_weight).toBe(0);
  });

  it('is not tared when the scale shows 0 g at the start', async () => {
    const barista = await open();
    await runUntil(barista, 3);
    expect(taresOf(barista)).toBe(0);
  });

  for (const { grams, tares } of [
    { grams: -2, tares: 0 },
    { grams: -2.1, tares: 1 },
    { grams: 100, tares: 0 },
    { grams: 100.1, tares: 1 },
  ]) {
    it(`is ${tares ? 'tared again' : 'left alone'} when the scale comes to show ${grams} g`, async () => {
      const barista = await open();
      await runUntil(barista, 2);
      barista.scale.put({ vessel: grams });
      await barista.driver.wait(1000);
      expect(taresOf(barista)).toBe(tares);
    });
  }

  for (const { grams, tares } of [
    { grams: 0.1, tares: 1 },
    { grams: 0.2, tares: 0 },
  ]) {
    it(`is ${tares ? 'tared again' : 'left alone'} while the scale moves by ${grams} g from reading to reading`, async () => {
      const barista = await open();
      await runUntil(barista, 2);
      for (let reading = 0; reading < 8; reading++) {
        barista.scale.put({ vessel: -50 - reading * grams });
        await barista.driver.wait(100);
      }
      expect(taresOf(barista)).toBe(tares);
    });
  }

  for (const { second, tares } of [
    { second: 6, tares: 1 },
    { second: 7, tares: 0 },
  ]) {
    it(`is ${tares ? 'tared again' : 'left alone'} when it is lifted in second ${second}`, async () => {
      const barista = await open();
      await runUntil(barista, second);
      barista.scale.put({ vessel: -50 });
      await barista.driver.wait(1000);
      expect(taresOf(barista)).toBe(tares);
    });
  }

  it('is left alone before and after a shot, so the scale can weigh something else', async () => {
    const barista = await open();
    const { driver, scale, pull } = barista;
    const taresWhileWeighing = async () => {
      const before = taresOf(barista);
      scale.put({ vessel: 250 });
      await driver.wait(2000);
      scale.put({ vessel: -84 });
      await driver.wait(2000);
      scale.put({ vessel: 0 });
      return taresOf(barista) - before;
    };
    expect(await taresWhileWeighing())
      .withContext('before')
      .toBe(0);
    await pull(1, fastShot);
    expect(await taresWhileWeighing())
      .withContext('after')
      .toBe(0);
  });

  itKnownWrong(
    'ends no shot by being lifted in second 6',
    'the way back to 0 g counts as coffee that rushes in, so the machine is stopped a second later',
    async () => {
      const barista = await open();
      await runUntil(barista, 6);
      barista.scale.put({ vessel: -50 });
      await barista.driver.wait(3000);
      expect(barista.driver.result().toMachine).toEqual([]);
    },
  );
});

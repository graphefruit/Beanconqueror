import type { Measured } from '../brew-session';
import { STEADY_POUR, weighed } from './brew-in-numbers';
import { BrewSessionDriver, TAKES_OVER_LAST } from './brew-session-driver';
import {
  MeticulousStub,
  SanremoStub,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import { importedMachineStub, importShot } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';

/** What a brew hands out of the values that devices have measured; what the form makes of it, is in its brew. */
describe('What devices have measured of a brew', () => {
  let driver: BrewSessionDriver;
  const { test, openEspresso, startEspresso, openPourOver, phase, commands } =
    useBrewSession((own) => (driver = own));

  const at = (seconds: number) => ({ seconds, milliseconds: 0 });
  const aMeticulous = () =>
    new MeticulousStub({
      profiles: { morning: 'Morning' },
      chosen: 'morning',
    });

  test('is the beverage of an espresso and the temperature that its machine is set to', async () => {
    await startEspresso({ machine: new XeniaStub({ celsius: 93.4 }) });
    await driver.play(weighed(8, (second) => 2 * second));
    await driver.press('finish');

    const { brew } = driver.result();
    expect(driver.measured()).toEqual({
      beverage: brew.brew_beverage_quantity,
      temperature: 93.4,
      firstDrip: { seconds: brew.coffee_first_drip_time, milliseconds: 0 },
      time: { seconds: brew.brew_time, milliseconds: 0 },
    });
    expect(brew.brew_beverage_quantity).toBe(15.8);
    expect(brew.brew_temperature).toBe(93.4);
  });

  test('has the amount as soon as the brew has it, also once its machine has told something in between', async () => {
    await startEspresso({ machine: new XeniaStub({ celsius: 93.4 }) });
    await driver.play(
      weighed(8, (second) => 2 * second),
      { to: 5500 },
    );

    const { brew_beverage_quantity: beverage } = driver.result().brew;
    expect(beverage).toBe(10);
    expect(driver.measured()).toEqual({
      beverage,
      temperature: 93.4,
      firstDrip: at(1),
    });
  });

  test('is the water of a pour over, and the coffee on the second cell', async () => {
    const scale = new RecordedScale('scale', { twoCells: true });
    await openPourOver({ scale });
    await driver.press('start');
    scale.put({ secondCell: 12 });
    await driver.play(STEADY_POUR, { to: 5000 });
    await driver.press('finish');

    const { brew } = driver.result();
    expect(driver.measured()).toEqual({
      water: 24.5,
      beverage: 12,
      time: { seconds: 5, milliseconds: 0 },
    });
    expect(brew.brew_quantity).toBe(24.5);
    expect(brew.brew_beverage_quantity).toBe(12);
  });

  test('changes once a second at most, however often a machine that weighs tells a weight', async () => {
    await startEspresso({ machine: aMeticulous(), scale: undefined });
    const seen: Measured[] = [];
    for (let i = 0; i < 200 && phase() === 'running'; i++) {
      await driver.wait(100);
      seen.push(driver.measured());
    }
    const changes = seen.filter((now, i) => now !== seen[i - 1]);
    const { flow } = driver.result();

    expect(flow.weight.length).toBeGreaterThan(100);
    expect(changes.length).toBeGreaterThan(8);
    expect(changes.length).toBeLessThanOrEqual(seen.length / 10 + 1);
  });

  test('has the last weight on the second cell of a scale that says no more, also while the brew runs on', async () => {
    const scale = new RecordedScale('scale', {
      twoCells: true,
      onlyChanges: true,
    });
    await openPourOver({ scale });
    await driver.press('start');
    for (const grams of [3, 3.3]) {
      scale.put({ brew: grams, secondCell: grams });
      await driver.wait(200);
    }
    expect(driver.measured())
      .withContext('the first one of this second')
      .toEqual({ beverage: 3 });

    await driver.wait(2000);
    expect(driver.measured()).toEqual({ beverage: 3.3 });
    expect(phase()).toBe('running');
  });

  describe('when somebody tares the scale with its button', () => {
    let scale: RecordedScale;

    beforeEach(async () => {
      scale = new RecordedScale();
      await openPourOver({ scale });
      await driver.enter('waterQuantity', '250');
    });

    const tareAtScale = () => {
      scale.tareByHand();
      scale.tareEvent.emit();
    };

    it('counts the amount from 0 g again, as the brew does', async () => {
      await driver.press('start');
      await driver.play(STEADY_POUR, { to: 3000 });
      expect(driver.measured()).toEqual({ water: 10 });

      tareAtScale();
      expect(driver.measured()).toEqual({ water: 0 });
      expect(driver.result().brew.brew_quantity).toBe(0);

      await driver.play(STEADY_POUR, { from: 3000, to: 6000 });
      const { brew_quantity: water } = driver.result().brew;
      expect(driver.measured()).toEqual({ water });
      expect(water).toBeGreaterThan(0);
    });

    it('has none before the brew, so that a screen goes on showing the one that was typed', () => {
      tareAtScale();
      expect(driver.measured()).toEqual({});
    });
  });

  test('is nothing of what was weighed before a start that had to wait for the stop of the shot before', async () => {
    const machine = new SanremoStub();
    const scale = new RecordedScale();
    await startEspresso({ machine, scale });
    await driver.wait(5000);
    // The next start waits for a second stop.
    machine.ignoresStops = true;
    await driver.press('finish');
    machine.ignoresStops = false;
    await driver.press('reset');
    await driver.press('start');
    // The brew refuses the weight of a cup, but not so little.
    scale.put({ vessel: 2 });
    await driver.wait(1500);
    expect(commands()).toEqual([START_P1, STOP_P1]);
    expect(driver.measured()).toEqual({ beverage: 2, firstDrip: at(1) });

    await driver.wait(3500);
    expect(commands()).toEqual([START_P1, STOP_P1, STOP_P1, START_P1]);
    expect(driver.measured()).toEqual({});
  });

  it('is nothing of what the scale has weighed in place of a machine that answers after all', async () => {
    const machine = aMeticulous();
    const scale = new RecordedScale();
    await openEspresso({
      machine,
      scale,
      before: { brew_beverage_quantity: 30 },
      settings: TAKES_OVER_LAST,
    });
    // It takes the start all the same, but nobody hears its reports for a while.
    machine.loseConnection();
    machine.stayAway();
    machine.connectsAfter = 6000;
    await driver.press('start');
    scale.put({ vessel: 2 });
    await driver.wait(3000);
    expect(driver.measured()).toEqual({ beverage: 2, firstDrip: at(1) });
    expect(driver.result().brew.brew_beverage_quantity).toBe(2);

    await driver.wait(4000);
    // Its shot has begun by now, so the first drip is none of that either.
    expect(driver.measured()).toEqual({ profile: 'Morning' });
    // Nor does it stand in the form, where only the machine would have replaced it.
    expect(driver.result().brew.brew_beverage_quantity).toBe(30);
    await driver.wait(30_000);
    expect(driver.measured()).toEqual({
      beverage: 36,
      profile: 'Morning',
      firstDrip: at(driver.result().brew.coffee_first_drip_time),
      time: { seconds: 25, milliseconds: 0 },
    });
  });

  it('is that of an imported shot alone once that takes the place of the brew', async () => {
    await openEspresso({ machine: importedMachineStub('GAGGIMATE') });
    await driver.press('timer');
    await driver.play(weighed(8, (second) => 2 * second));
    await driver.press('finish');
    expect(driver.measured().beverage).toBe(15.8);

    await importShot(driver, { ms: 31_000, beverageQuantity: 36.2 });
    expect(driver.result().brew.brew_beverage_quantity).toBe(36.2);
    expect(driver.measured()).toEqual({
      beverage: 36.2,
      time: { seconds: 31, milliseconds: 0 },
    });
  });

  test('is whole once the brew is over, and nothing after its reset', async () => {
    await startEspresso({ machine: aMeticulous(), scale: undefined });
    await driver.wait(35_000);

    const { brew } = driver.result();
    expect(phase()).toBe('done');
    expect(driver.measured()).toEqual({
      beverage: 36,
      profile: 'Morning',
      firstDrip: at(brew.coffee_first_drip_time),
      time: { seconds: brew.brew_time, milliseconds: 0 },
    });
    expect(brew.brew_beverage_quantity).toBe(36);
    expect(brew.pressure_profile).toBe('Morning');

    await driver.press('reset');
    expect(driver.measured()).toEqual({});
  });
});

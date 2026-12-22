import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  brewSessionDriver,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { SanremoStub, START_P1 } from './machine-stubs';
import { RecordedScale } from './recorded-devices';

/**
 * A machine is only offered for an espresso, but the kind of a preparation can
 * be changed after it was connected. What ends an espresso by itself does not
 * end a filter brew then, though it comes from the same machine.
 */
describe('A machine at a filter preparation', () => {
  let driver: BrewSessionDriver;

  beforeEach(() => {
    driver = brewSessionDriver();
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen')
      .toEqual([]);
  });

  it('is recorded until a tap, also once nothing flows any more', async () => {
    await driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.POUR_OVER,
      machine: new SanremoStub(),
      scale: new RecordedScale(),
      settings: ENDS_WHEN_DRY,
      dose: 15,
    });
    await driver.press('start');
    // 250 g within 25 seconds, and nothing for as long.
    await driver.play(weighed(50, (second) => Math.min(250, second * 10)));

    expect(driver.buttons().phase).toBe('running');
    const { brew, toMachine } = driver.result();
    expect(brew.brew_time).toBe(49);
    expect(brew.brew_quantity).toBe(250);
    expect(brew.brew_beverage_quantity).toBe(0);
    expect(toMachine).toEqual([[0, START_P1]]);

    await driver.press('finish');
    expect(driver.buttons().phase).toBe('done');
  });
});

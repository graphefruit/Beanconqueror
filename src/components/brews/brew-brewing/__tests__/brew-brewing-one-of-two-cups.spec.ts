import type { BrewSessionDriver } from '../../../../brew-session/__tests__/brew-session-driver';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import stopAtWeight from '../../../../brew-session/__tests__/recordings/stop-at-weight.json';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices/bluetoothDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';

/** Whole brews in the form with one of the two cups of an espresso on the scale. */
describe('BrewBrewingComponent with one of two cups on the scale', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { openEspresso } = useBrewSession((own) => (driver = own));

  beforeEach(async () => {
    scale = new RecordedScale();
    await openEspresso({
      scale,
      settings: { bluetooth_scale_espresso_just_one_cup: true },
      otherMethod: { style: PREPARATION_STYLE_TYPE.POUR_OVER },
    });
  });

  const brewUntil = async (to: number) => {
    await driver.press('start');
    await driver.play(stopAtWeight, { to });
  };
  const loseScale = () => driver.disconnectScale();
  const scaleComesBack = () => driver.connectScale(scale.connectedAgain());
  const lastWeight = () => driver.result().flow.weight.at(-1).actual_weight;
  const shownWeight = () => driver.result().live.weight;

  it('weighs it twice in an espresso', async () => {
    await driver.weighOneOfTwoCups();
    await brewUntil(20_000);
    expect(lastWeight()).toBe(24.6);
  });

  it('weighs it once in a filter brew that was an espresso when it was chosen', async () => {
    await driver.weighOneOfTwoCups();
    await driver.changeMethod();
    await brewUntil(20_000);
    expect(lastWeight()).toBe(12.3);
  });

  it('weighs it twice also once the scale has come back', async () => {
    await driver.weighOneOfTwoCups();
    await brewUntil(18_000);
    await loseScale();
    await scaleComesBack();
    await driver.play(stopAtWeight, { from: 18_000, to: 20_000 });
    expect(lastWeight()).toBe(24.6);
  });

  it('weighs on as the brew began when the scale comes back, whatever was chosen meanwhile', async () => {
    await brewUntil(18_000);
    await driver.weighOneOfTwoCups();
    await loseScale();
    await scaleComesBack();
    await driver.play(stopAtWeight, { from: 18_000, to: 20_000 });
    expect(lastWeight()).toBe(12.3);
  });

  it('goes by the choice once the brew goes on after a pause', async () => {
    await brewUntil(18_000);
    await driver.press('finish');
    await driver.weighOneOfTwoCups();
    await driver.press('resume');
    await driver.play(stopAtWeight, { from: 18_000, to: 20_000 });
    expect(lastWeight()).toBe(24.6);
  });

  it('shows what is on the scale once a brew was reset at it', async () => {
    await driver.weighOneOfTwoCups();
    await brewUntil(20_000);
    scale.pressButton(SCALE_TIMER_COMMAND.RESET);
    await driver.wait(1000);
    expect(shownWeight()).toBe(0);
    scale.put({ vessel: 20 });
    await driver.wait(200);
    expect(shownWeight()).toBe(20);
  });

  it('shows what is on the scale after the brew, also of one that was away at its end', async () => {
    await driver.weighOneOfTwoCups();
    await brewUntil(20_000);
    await loseScale();
    await driver.press('finish');
    await scaleComesBack();
    await driver.wait(500);
    expect(shownWeight()).toBe(12.3);
  });
});

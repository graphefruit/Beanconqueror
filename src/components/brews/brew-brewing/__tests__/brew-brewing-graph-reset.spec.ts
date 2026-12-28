import { weighed } from '../../../../brew-session/__tests__/brew-in-numbers';
import {
  type BrewSessionDriver,
  type BrewSetup,
} from '../../../../brew-session/__tests__/brew-session-driver';
import { RecordedScale } from '../../../../brew-session/__tests__/recorded-devices';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../../classes/brew/referenceGraph';
import { REFERENCE_GRAPH_TYPE } from '../../../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { STORED_BREW } from '../../../../test-utils/stored-entries';
import { FlowProfileReader } from '../../graph/flow-profile-reader.service';
import { UplotRenderer } from '../../graph/uplot-renderer';

/** What is thrown away with a brew is in the specs of the session. */
describe('The graph of the brew form', () => {
  let driver: BrewSessionDriver;
  const { openEspresso } = useBrewSession((own) => (driver = own));
  let read: jasmine.Spy<FlowProfileReader['read']>;
  const at = { timestamp: '08:00:01.000', brew_time: '1.0' };
  const curve = Object.assign(new BrewFlow(), {
    temperatureFlow: [{ ...at, actual_temperature: 91, old_temperature: 90 }],
  });

  beforeEach(
    () => (read = spyOn(FlowProfileReader.prototype, 'read').and.callThrough()),
  );

  /** A stored brew that is compared with its own graph. */
  const openStored = (differs: Partial<BrewSetup> = {}) =>
    driver.open({
      mode: 'edit',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      storedGraph: curve,
      stored: {
        reference_flow_profile: Object.assign(new ReferenceGraph(), {
          type: REFERENCE_GRAPH_TYPE.BREW,
          uuid: STORED_BREW,
        }),
      },
      ...differs,
    });

  /** Nothing is painted here, so it is a spy already. */
  const drawings = () =>
    (
      UplotRenderer.prototype as unknown as {
        setSeries: jasmine.Spy<UplotRenderer['setSeries']>;
      }
    ).setSeries;
  /** The lines of the graph to compare with, as they were drawn last. */
  const compared = () =>
    drawings()
      .calls.mostRecent()
      .args[0].filter(({ kind }) => kind === 'reference')
      .map(({ id }) => id);

  it('of a stored brew is shown without any device, with the one to compare with', async () => {
    await openStored();
    expect(compared()).toEqual(['temperature']);
  });

  it('is drawn anew once a stored brew was thrown away, with the one to compare with read again', async () => {
    await openStored({ scale: new RecordedScale() });
    read.calls.reset();
    drawings().calls.reset();

    await driver.press('reset');
    expect(read).toHaveBeenCalledTimes(1);
    expect(compared()).toEqual(['temperature']);
  });

  it('is there before the app is uncovered, as the buttons take a moment longer', async () => {
    await openEspresso();
    await driver.press('start');
    await driver.play(weighed(3, (second) => second));
    await driver.press('finish');
    let drawnAt = 0;
    drawings().and.callFake(() => (drawnAt = Date.now()));

    await driver.tap('reset');
    while (driver.isCovered()) {
      await driver.wait(20);
    }
    expect(drawnAt).toBeGreaterThan(0);
    expect(Date.now() - drawnAt).toBeGreaterThanOrEqual(200);
  });

  it('keeps the one to compare with of a new brew, which is stored nowhere yet', async () => {
    await openEspresso({ compareWith: curve });
    await driver.press('start');
    await driver.wait(3000);
    await driver.press('finish');
    drawings().calls.reset();

    await driver.press('reset');
    expect(compared()).toEqual(['temperature']);
    expect(read).not.toHaveBeenCalled();
    expect(driver.result().messages).toEqual([]);
  });

  it('is not drawn any more in a form that is left while the one to compare with is read', async () => {
    let answer: (flow: BrewFlow) => void;
    read.and.returnValues(
      Promise.resolve(curve),
      new Promise((resolve) => (answer = resolve)),
    );
    await openStored({ unanswered: true });
    expect(read).toHaveBeenCalledTimes(2);
    drawings().calls.reset();

    await driver.leave();
    answer(curve);
    await driver.wait(1000);
    expect(drawings()).not.toHaveBeenCalled();
  });

  it('is drawn anew for a device that comes, and stays for one that goes', async () => {
    await openEspresso({ scale: undefined });
    drawings().calls.reset();
    await driver.connectScale(new RecordedScale());
    expect(drawings()).toHaveBeenCalled();

    drawings().calls.reset();
    await driver.disconnectScale();
    expect(drawings()).not.toHaveBeenCalled();
  });

  it('leaves the form with the last weight of a scale that goes while the brew runs', async () => {
    await openEspresso();
    await driver.press('start');
    await driver.play(
      weighed(6, (second) => second * 2),
      { to: 5400 },
    );
    const last = driver.reading().weight;
    expect(last).toBeGreaterThan(driver.measured().beverage);

    await driver.disconnectScale();
    expect(driver.result().brew.brew_beverage_quantity).toBe(last);
    expect(await driver.shown('beverageQuantity')).toBe(String(last));
  });
});

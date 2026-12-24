import { loadUplot } from '../../components/brews/graph/uplot-renderer';
import { LiveViewHarness } from '../../test-utils/live-view-harness';
import type { BrewSessionDriver } from './brew-session-driver';

describe('RenderedBrewDriver', () => {
  let form: LiveViewHarness;
  let driver: BrewSessionDriver;

  beforeAll(() => loadUplot());

  beforeEach(async () => {
    form = new LiveViewHarness();
    ({ driver } = form);
    await form.open();
  });

  afterEach(async () => {
    expect(await form.close()).toEqual([]);
  });

  it('has nothing to close once the live view is gone with the stop', async () => {
    await driver.press('start');
    await driver.press('finish');
    await form.settle();
    expect(driver.liveViewOpen()).toBeFalse();

    await expectAsync(driver.closeLiveView()).toBeResolved();
  });

  it('fails a test that closes the live view where none has opened', async () => {
    await expectAsync(driver.closeLiveView()).toBeRejectedWithError(
      'The live view is not open',
    );
  });
});

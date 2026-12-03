import { expect, test } from '../fixtures';
import { isOpenBrew } from '../support/synthetic-data';
import { VIRTUAL_LIST } from '../support/virtual-list';
import type { PerfTier } from './budgets';
import {
  measureMachineLoad,
  recordedFrames,
  recordFrames,
  report,
  waitUntilSettled,
} from './perf';
import { startWithData, tabBar } from './start';

/**
 * Transitions between screens: from the tap until the next screen is shown and the main thread is
 * quiet, with the frames in between (`recordFrames`). Each new screen with a transition adds a
 * case here. The budgets follow from the first runs on an idle machine; until then the values are
 * only reported. Runs in the nightly run, not on every push.
 */

const TIER: PerfTier = 30_000;

test('switching between the tabs', async ({ page }, testInfo) => {
  const { data } = await startWithData(page, TIER, testInfo);
  const open = data.BREWS.filter((b) => isOpenBrew(data, b));
  const newest = open[open.length - 1];
  const tabs = [
    {
      name: 'Brews',
      selector: `${VIRTUAL_LIST} [id="brew-${newest.config.uuid}"]`,
    },
    { name: 'Beans', selector: `${VIRTUAL_LIST} bean-information` },
    { name: 'Profile', selector: 'app-profile ion-list' },
    { name: 'Home', selector: 'dashboard .card-title-text' },
  ];
  // The first visit builds each list, which large-data.perf.ts measures; here every tab is
  // built already.
  for (const tab of tabs) {
    await tabBar(page)
      .getByRole('tab', { name: tab.name, exact: true })
      .click();
    await waitUntilSettled(page, { selector: tab.selector }, 'input');
  }

  const values: Record<string, number> = {};
  for (const tab of tabs) {
    await recordFrames(page);
    await tabBar(page)
      .getByRole('tab', { name: tab.name, exact: true })
      .click();
    const shown = await waitUntilSettled(
      page,
      { selector: tab.selector },
      'input',
    );
    const frames = await recordedFrames(page, shown);
    await expect(
      tabBar(page).getByRole('tab', { name: tab.name, exact: true }),
    ).toHaveAttribute('aria-selected', 'true');
    values[`to${tab.name}`] = shown.settled;
    values[`to${tab.name}LongestFrame`] = frames.longestFrame;
    values[`to${tab.name}SlowFrames`] = frames.slowFrames;
  }
  await measureMachineLoad(testInfo, 'after');
  report(testInfo, TIER, 'tab switch', values);
});

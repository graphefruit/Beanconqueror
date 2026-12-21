import { expect, test } from '../fixtures';
import { dialogsClosed } from '../support/beans';
import { millCard, openMillCard } from '../support/mills';
import { openFromProfile } from '../support/profile';
import { isOpenBrew } from '../support/synthetic-data';
import { VIRTUAL_LIST } from '../support/virtual-list';
import type { PerfTier } from './budgets';
import {
  HOME_SHOWN,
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
      selector: `${VIRTUAL_LIST} app-brew-card[data-brew="${newest.config.uuid}"]`,
    },
    { name: 'Beans', selector: `${VIRTUAL_LIST} app-bean-card` },
    { name: 'Profile', selector: 'app-profile ion-list' },
    { name: 'Home', selector: HOME_SHOWN.selector },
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

/** The grinder with the most brews; its form and detail read them all. */
function busiestMill(data: Awaited<ReturnType<typeof startWithData>>['data']) {
  const brews = new Map<string, number>();
  for (const brew of data.BREWS) {
    brews.set(brew.mill, (brews.get(brew.mill) ?? 0) + 1);
  }
  const [busiest] = [...brews].sort((a, b) => b[1] - a[1])[0];
  return data.MILL.find((mill) => mill.config.uuid === busiest)!.name;
}

test('opening the grinder form', async ({ page }, testInfo) => {
  const { data } = await startWithData(page, TIER, testInfo);
  // Editing reads the brews of the grinder once; the most used one has the most.
  const name = busiestMill(data);
  await openFromProfile(page, 'Grinders');
  await openMillCard(page, name);

  const values: Record<string, number> = {};
  const ways = {
    add: () => page.getByRole('button', { name: 'Add grinder' }).click(),
    edit: () =>
      millCard(page, name)
        .getByRole('button', { name: 'Edit', exact: true })
        .click(),
  };
  for (const [way, open] of Object.entries(ways)) {
    await recordFrames(page);
    await open();
    const shown = await waitUntilSettled(
      page,
      { selector: 'app-mill-form ion-footer ion-button' },
      'input',
    );
    const frames = await recordedFrames(page, shown);
    values[way] = shown.settled;
    values[`${way}LongestFrame`] = frames.longestFrame;
    values[`${way}SlowFrames`] = frames.slowFrames;
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await dialogsClosed(page);
  }
  await measureMachineLoad(testInfo, 'after');
  report(testInfo, TIER, 'grinder form', values);
});

test('opening the grinder detail', async ({ page }, testInfo) => {
  const { data } = await startWithData(page, TIER, testInfo);
  // The detail sums up the brews of the grinder per bean and preparation when it opens.
  const name = busiestMill(data);
  await openFromProfile(page, 'Grinders');
  await openMillCard(page, name);

  await recordFrames(page);
  await millCard(page, name)
    .getByRole('button', { name: 'Details', exact: true })
    .click();
  const shown = await waitUntilSettled(
    page,
    { selector: 'app-mill-detail-page ion-item[data-field="timer"]' },
    'input',
  );
  const frames = await recordedFrames(page, shown);
  await measureMachineLoad(testInfo, 'after');
  report(testInfo, TIER, 'grinder detail', {
    open: shown.settled,
    openLongestFrame: frames.longestFrame,
    openSlowFrames: frames.slowFrames,
  });
});

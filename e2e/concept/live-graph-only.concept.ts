import { expect, test } from '../fixtures';
import {
  LIVE_APP,
  LIVE_FRAME,
  measureAgainstFrame,
  openLiveView,
  runShot,
  screenKey,
  settle,
} from './live';

/**
 * The maximized graph: the live view with "Graph only" from its sheet "View". The concept draws no
 * frame of this state; head and bar are compared with the shot frame, the graph is measured only.
 */
test('maximized graph ("Graph only") against the shot frame', async ({
  page,
}, testInfo) => {
  await openLiveView(page, testInfo);
  await runShot(page, 24);
  await page.getByRole('button', { name: 'View', exact: true }).click();
  const graphOnly = page.getByRole('switch', { name: 'Graph only' });
  await graphOnly.click();
  await expect(graphOnly).toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(graphOnly).toHaveCount(0);
  await settle(page, ['brew-flow ion-header', 'brew-flow .graph-host']);
  const { app } = await measureAgainstFrame(
    page,
    testInfo,
    'live-graph-only',
    LIVE_APP,
    LIVE_FRAME,
    screenKey(page, 'live-shot'),
  );
  expect(app['measure'], 'graph only hides the measure row').toBeNull();
  expect(app['graph'], 'the graph is measured').not.toBeNull();
});

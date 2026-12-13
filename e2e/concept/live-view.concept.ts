import { expect, test } from '../fixtures';
import {
  LIVE_APP,
  LIVE_FRAME,
  measureAgainstFrame,
  openLiveView,
  runShot,
  runUntilFourValues,
  screenKey,
} from './live';

/** The live view of an espresso brew, before the start and in the shot, against its frames. */

test('live view before the start against the concept frame', async ({
  page,
}, testInfo) => {
  await openLiveView(page, testInfo);
  // The concept draws the state before the start on phones only.
  const key = screenKey(page, 'live-before');
  const { app, frame } = await measureAgainstFrame(
    page,
    testInfo,
    'live-before',
    LIVE_APP,
    LIVE_FRAME,
    key.endsWith('tablet') ? null : key,
  );
  expect(app['head'], 'the app is measured').not.toBeNull();
  // Without a frame only the app is measured.
  expect(
    frame ? frame['head'] : 'no frame',
    'the frame is measured',
  ).not.toBeNull();
});

test('live view in the shot against the concept frame', async ({
  page,
}, testInfo) => {
  await openLiveView(page, testInfo);
  // The frame shows the shot at 0:24 with four values.
  await runShot(page, 24);
  await runUntilFourValues(page);
  const { app, frame } = await measureAgainstFrame(
    page,
    testInfo,
    'live-shot',
    LIVE_APP,
    LIVE_FRAME,
    screenKey(page, 'live-shot'),
  );
  expect(app['graph'], 'the app is measured').not.toBeNull();
  expect(frame?.['graph'], 'the frame is measured').not.toBeNull();
  // The frame names each value on one line, so all values share a line and the graph keeps its
  // place; a name that wraps pushes its value and the graph down.
  const lines = await page.locator(LIVE_APP.cellLabel).evaluateAll((labels) =>
    labels.map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return range.getClientRects().length;
    }),
  );
  expect(lines, 'each name of a value takes one line').toEqual(
    lines.map(() => 1),
  );
  // The weight lines up with the side button of the bar, as in the frame.
  const side = page.locator(LIVE_APP.barSide).first();
  if (await side.isVisible()) {
    const weightX = (await page.locator(LIVE_APP.weight).boundingBox())!.x;
    const sideX = (await side.boundingBox())!.x;
    expect(Math.abs(weightX - sideX), 'weight and bar line up').toBeLessThan(1);
  }
});

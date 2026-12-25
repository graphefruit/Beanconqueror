import { useBaristaMode } from '../../../brew-session/__tests__/barista-mode';
import fastShot from '../../../brew-session/__tests__/recordings/fast-shot.json';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { jsonCopy } from '../../core/read-only';
import { expectKept, KEPT_SHOTS } from './kept-shots';

/**
 * All that is kept of a shot of the barista mode, field by field: its entry, the file of its graph,
 * the lag that its program learns, and what Visualizer gets. When a shot begins and ends is pinned
 * beside the brew session.
 */
describe('The page of the barista mode', () => {
  const open = useBaristaMode();

  for (const shot of KEPT_SHOTS) {
    const keeps = async () => expectKept(await open(shot.setup), shot);
    if (shot.today) {
      itKnownWrong(shot.title, shot.today, keeps);
    } else {
      it(shot.title, keeps);
    }
  }

  it('keeps the graph of a shot as it was recorded, sample by sample', async () => {
    const { driver, machine } = await open();
    machine.pressProgram(1);
    await driver.play(fastShot);
    const { flow, stoppedBy } = driver.result();
    expect(stoppedBy).withContext('it is over').not.toBeNull();
    expect(flow.weight.length).withContext('and not set back yet').toBe(108);

    await driver.wait(3000);
    expect(driver.result().shots.map((shot) => shot.flow)).toEqual([
      jsonCopy(flow),
    ]);
  });
});

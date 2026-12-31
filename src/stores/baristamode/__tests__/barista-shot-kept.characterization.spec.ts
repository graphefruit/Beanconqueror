import { useBaristaMode } from '../../../brew-session/__tests__/barista-mode';
import fastShot from '../../../brew-session/__tests__/recordings/fast-shot.json';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { jsonCopy } from '../../core/read-only';
import { expectKept, KEPT_SHOTS, type KeptShot } from './kept-shots';

/**
 * All that is kept of a shot of the barista mode, field by field: its entry, the file of its graph,
 * the lag that its program learns, and what Visualizer gets. When a shot begins and ends is pinned
 * beside the brew session.
 */
describe('The page of the barista mode', () => {
  const open = useBaristaMode();

  for (const { today, ...shot } of KEPT_SHOTS) {
    const keeps = (kept: KeptShot) => async () =>
      expectKept(await open(shot.setup), kept);
    if (today) {
      const { instead, ...kept } = today;
      itKnownWrong(shot.title, instead, keeps(shot));
      // So that nothing else of such a shot changes unnoticed.
      it(`${shot.title} [today: ${instead}]`, keeps({ ...shot, ...kept }));
    } else {
      it(shot.title, keeps(shot));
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

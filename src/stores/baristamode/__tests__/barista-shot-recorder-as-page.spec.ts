import { TestBed } from '@angular/core/testing';

import { BaristaPage } from '../../../app/baristamode/barista/barista.page';
import { useBaristaMode } from '../../../brew-session/__tests__/barista-mode';
import type { Shot } from '../../../brew-session/brew-session';
import type { MeasureSources } from '../../../brew-session/rules/measure-sources';
import type { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { BaristaShotRecorder } from '../barista-shot-recorder.service';
import { expectKept, KEPT_SHOTS } from './kept-shots';

/** What the page of today does with a shot by itself; it is no part of its face. */
interface TakesShots {
  data: { method_of_preparation: string };
  machine(): SanremoYOUDevice;
  takeShot(shot: Shot): Promise<void>;
}

/** Lets the recorder keep the shots of the page of today in place of what the page does itself. */
function keepWithRecorder(): void {
  const page = BaristaPage.prototype as unknown as TakesShots;
  spyOn(page, 'takeShot').and.callFake(async function (
    this: TakesShots,
    shot: Shot,
  ) {
    await TestBed.inject(BaristaShotRecorder).record(shot, {
      preparation: this.data.method_of_preparation,
      water: this.machine().getActualShotData().counterVol,
      away: (shot.suppliers as MeasureSources).away,
    });
  });
}

/** Goes with the page of today; the one that is built anew passes its shots to the recorder itself. */
describe('In place of the page of the barista mode the recorder', () => {
  beforeEach(keepWithRecorder);
  const open = useBaristaMode();

  for (const shot of KEPT_SHOTS) {
    it(shot.title, async () => {
      await expectKept(await open(shot.setup), shot);
    });
  }
});

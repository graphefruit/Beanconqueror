import { TestBed } from '@angular/core/testing';

import { BaristaPage } from '../../../app/baristamode/barista/barista.page';
import { useBaristaMode } from '../../../brew-session/__tests__/barista-mode';
import type { LagLesson } from '../../../brew-session/rules/lag-lesson';
import { BrewBrewingPreparationDeviceComponent } from '../../../components/brews/brew-brewing-preparation-device/brew-brewing-preparation-device.component';
import type { StopProgram } from '../../preparations/stop-weight-rules';
import { BaristaShotRecorder } from '../barista-shot-recorder.service';
import { expectKept, KEPT_SHOTS } from './kept-shots';

/**
 * Lets the recorder keep the shots of the page of today in place of what the page does itself. It
 * gets what the session of a brew tells of a shot; here that is asked of what runs the brew today.
 */
function keepWithRecorder(): void {
  let lesson: LagLesson | undefined;
  spyOn(
    BrewBrewingPreparationDeviceComponent.prototype,
    'setResidualLagTimeByProgram',
  ).and.callFake((_, taught) => {
    lesson = taught;
    return Promise.resolve();
  });
  spyOn(BaristaPage.prototype, 'lastShotInformation').and.callFake(function (
    this: BaristaPage,
    { brew, flowProfile, shotData, shotWeight, avgFlow, usedProfile, ...ended },
  ) {
    const graph = this.brewBrewing.brewBrewingGraphEl;
    // That of the shot, also once another one is typed for the next.
    const grams = graph.baristaModeTargetWeight ?? ended.desiredWeight;
    void TestBed.inject(BaristaShotRecorder).record(
      {
        measured: {
          time: {
            seconds: brew.brew_time,
            milliseconds: brew.brew_time_milliseconds,
          },
          beverage: shotWeight,
          temperature: brew.brew_temperature,
        },
        flow: flowProfile,
        averageFlow: avgFlow,
        stoppedBy: graph.stoppedBy(),
        program: usedProfile === '' ? undefined : (usedProfile as StopProgram),
        target: grams > 0 ? { grams, by: 'machine' } : undefined,
        machineNotes: [],
        lesson: lesson && { ...lesson, of: 'machine' },
      },
      {
        preparation: brew.method_of_preparation,
        water: shotData.counterVol,
        away: graph.sources().away,
      },
    );
    lesson = undefined;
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

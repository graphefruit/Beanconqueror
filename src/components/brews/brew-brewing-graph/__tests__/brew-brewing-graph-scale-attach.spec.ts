import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type { FlowRecorder } from '../../../../brew-session/flow-recorder';
import { Brew } from '../../../../classes/brew/brew';
import { ScaleType } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

/** Which weights the graph passes on when it attaches to the scale. */
describe('BrewBrewingGraphComponent attached to the scale', () => {
  let component: BrewBrewingGraphComponent;
  let recorder: FlowRecorder;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let scale: SayingScale;
  let setFlowProfile: jasmine.Spy;
  let setFlowSecondProfile: jasmine.Spy;

  beforeEach(() => {
    settings = new Settings();
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    scale = new SayingScale('scale', { twoCells: true });

    const recording = recorderWith();
    recorder = recording.recorder;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        data,
        settings,
        baristamode: false,
        ignoreScaleWeight: false,
        ...recording,
        ...sourcesWith(() => ({
          scale: true,
          twoWeights: true,
          espresso: preparation.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
        })),
        scaleLink: linkScale(scale).link,
        bleManager: { getScale: () => scale },
        uiHelper: Object.create(UIHelper.prototype),
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        brewComponent: {
          timer: { isTimerRunning: () => true },
          getTime: () => 20,
        },
      },
    );
    linkMachineOf(component);
    setFlowProfile = spyOn(component, '__setFlowProfile' as never);
    setFlowSecondProfile = spyOn(component, '__setFlowSecondProfile' as never);
  });

  afterEach(() => component.deattachToWeightChange());

  const weigh = (...weights: number[]) => scale.weigh(...weights);

  describe('while the scale weight is ignored', () => {
    beforeEach(() => Object.assign(component, { ignoreScaleWeight: true }));

    it('records the last weight again, beside the one of the scale', () => {
      recorder.weight(
        { actual: 20, old: 19, smoothed: 20.2, oldSmoothed: 19.4 },
        { style: preparation.style_type, scaleType: ScaleType.DECENT },
      );
      component.attachToScaleWeightChange();

      weigh(50);

      expect(setFlowProfile).toHaveBeenCalledOnceWith(
        {
          actual: 20,
          old: 19,
          smoothed: 20.2,
          oldSmoothed: 19.4,
          notMutatedWeight: 50,
        },
        50,
      );
    });

    it('records nothing before a weight was recorded', () => {
      component.attachToScaleWeightChange();

      weigh(50);

      expect(setFlowProfile).not.toHaveBeenCalled();
    });
  });

  describe('second weight of a filter brew', () => {
    const second = (secondCell: number) => {
      scale.put({ secondCell });
      scale.report();
    };

    beforeEach(() => {
      preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    });

    it('records the second weight unfiltered', () => {
      component.attachToScaleWeightChange();

      second(300);

      expect(setFlowSecondProfile).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ actual: 300 }),
      );
    });

    it('is not read for an espresso', () => {
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      component.attachToScaleWeightChange();

      expect(scale.flowSecondChange.observed).toBeFalse();
    });

    it('records the last second weight again while the scale weight is ignored', () => {
      Object.assign(component, { ignoreScaleWeight: true });
      recorder.secondWeight({
        actual: 120,
        old: 118,
        smoothed: 119,
        oldSmoothed: 117,
      });
      component.attachToScaleWeightChange();

      second(300);

      expect(setFlowSecondProfile).toHaveBeenCalledOnceWith({
        actual: 120,
        old: 118,
        smoothed: 119,
        oldSmoothed: 117,
        notMutatedWeight: 300,
      });
    });
  });
});

import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type { FlowRecorder } from '../../../../brew-session/flow-recorder';
import type { WeightStops } from '../../../../brew-session/weight-stops';
import { Brew } from '../../../../classes/brew/brew';
import { ScaleType } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkMachineOf, type FormMachine } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

/**
 * What the graph does with the weights when it attaches to the scale: which it
 * passes on, and with which target and lag time it asks whether the webhook has
 * to stop the shot.
 */
describe('BrewBrewingGraphComponent attached to the scale', () => {
  let component: BrewBrewingGraphComponent;
  let recorder: FlowRecorder;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let timerRunning: boolean;
  let scale: SayingScale;
  let connected: FormMachine | undefined;
  let setFlowProfile: jasmine.Spy;
  let setFlowSecondProfile: jasmine.Spy;

  beforeEach(() => {
    timerRunning = true;
    settings = new Settings();
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    scale = new SayingScale('scale', { twoCells: true });
    connected = undefined;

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
        webhookFired: false,
        webhookTargetWeight: 0,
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
          timer: { isTimerRunning: () => timerRunning },
          getTime: () => 20,
        },
      },
    );
    linkMachineOf(component, () => connected);
    setFlowProfile = spyOn(component, '__setFlowProfile' as never);
    setFlowSecondProfile = spyOn(component, '__setFlowSecondProfile' as never);
  });

  afterEach(() => component.deattachToWeightChange());

  const weigh = (...weights: number[]) => scale.weigh(...weights);

  /** One that ends its shots by itself. */
  function connectMeticulous(): void {
    const type = PreparationDeviceType.METICULOUS;
    connected = { type, connected: true, driver: {}, params: {} };
    data.preparationDeviceBrew = { type, params: {} };
  }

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

  describe('brew by weight webhook', () => {
    let fetchSpy: jasmine.Spy;
    const settle = () => new Promise((resolve) => setTimeout(resolve));

    beforeEach(() => {
      fetchSpy = spyOn(window, 'fetch').and.callFake(() =>
        Promise.resolve(new Response('', { status: 200 })),
      );
      const cfg = settings.brew_by_weight_webhook;
      cfg.active = true;
      cfg.url = 'https://hooks.example.com/stop';
      cfg.predictiveMode = false;
      Object.assign(component, { webhookTargetWeight: 36 });
    });

    it('calls once when the weight reaches the target', async () => {
      component.attachToScaleWeightChange();

      weigh(35.9);
      expect(component['webhookFired']).toBeFalse();

      weigh(36, 37);
      await settle();

      expect(component['webhookFired']).toBeTrue();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('does not call without a target weight', async () => {
      Object.assign(component, { webhookTargetWeight: 0 });
      component.attachToScaleWeightChange();

      weigh(40);
      await settle();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not call while the timer stands', async () => {
      timerRunning = false;
      component.attachToScaleWeightChange();

      weigh(40);
      await settle();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('predicts with the learned lag time, by default 0.5 s', () => {
      settings.brew_by_weight_webhook.predictiveMode = true;
      settings.brew_by_weight_webhook.learnedLagTime = undefined;
      const { weightStops } = component as unknown as {
        weightStops: WeightStops;
      };
      const isReached = spyOn(weightStops, 'isReached').and.returnValue(false);
      component.attachToScaleWeightChange();

      weigh(30);

      expect(isReached).toHaveBeenCalledOnceWith(30, {
        grams: 36,
        lag: 0.5,
        ahead: true,
      });
      expect(component['webhookFired']).toBeFalse();
    });

    it('does not call when a machine that ends the shot connects after the scale', async () => {
      component.attachToScaleWeightChange();
      connectMeticulous();

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not call while a connected machine ends the shot', async () => {
      // Armed before the machine connected, e.g. a scale reconnecting mid-shot.
      connectMeticulous();
      component.attachToScaleWeightChange();

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});

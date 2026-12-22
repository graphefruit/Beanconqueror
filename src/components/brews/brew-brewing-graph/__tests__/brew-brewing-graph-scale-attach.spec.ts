import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ScaleType } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoShotReference } from '../../../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import { Settings } from '../../../../classes/settings/settings';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

interface ScaleSample {
  actual: number;
  old: number;
  smoothed: number;
  oldSmoothed: number;
  notMutatedWeight: number;
}

/**
 * What the graph does with the scale when it attaches to it: how it prepares
 * the scale, which weights it passes on and with which target and lag time it
 * asks whether a machine or the webhook has to stop the shot.
 */
describe('BrewBrewingGraphComponent attached to the scale', () => {
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let timerRunning: boolean;
  let scale: {
    flowChange: Subject<ScaleSample>;
    flowSecondChange: Subject<ScaleSample>;
    supportsTwoWeights: boolean;
    getWeight: jasmine.Spy;
    getScaleType: () => ScaleType;
    resetSmoothedValue: jasmine.Spy;
    setDoubleWeight: jasmine.Spy;
    setOldWeight: jasmine.Spy;
  };
  let prepDeviceEl: {
    preparationDevice: unknown;
    preparationDeviceConnected: jasmine.Spy;
    getPreparationDeviceType: jasmine.Spy;
  };
  let setFlowProfile: jasmine.Spy;
  let setFlowSecondProfile: jasmine.Spy;
  let calculateBrewByWeight: jasmine.Spy;

  beforeEach(() => {
    timerRunning = true;
    settings = new Settings();
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    scale = {
      flowChange: new Subject(),
      flowSecondChange: new Subject(),
      supportsTwoWeights: false,
      getWeight: jasmine.createSpy('getWeight').and.returnValue(0),
      getScaleType: () => ScaleType.DECENT,
      resetSmoothedValue: jasmine.createSpy('resetSmoothedValue'),
      setDoubleWeight: jasmine.createSpy('setDoubleWeight'),
      setOldWeight: jasmine.createSpy('setOldWeight'),
    };
    prepDeviceEl = {
      preparationDevice: undefined,
      preparationDeviceConnected: jasmine
        .createSpy('preparationDeviceConnected')
        .and.returnValue(false),
      getPreparationDeviceType: jasmine
        .createSpy('getPreparationDeviceType')
        .and.returnValue(PreparationDeviceType.NONE),
    };

    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        settings,
        baristamode: false,
        baristaModeTargetWeight: undefined,
        ignoreScaleWeight: false,
        espressoJustOneCup: false,
        machineStopScriptWasTriggered: false,
        webhookFired: false,
        webhookTargetWeight: 0,
        flow_profile_raw: new BrewFlow(),
        flowProfileShown: signal(false),
        flowProfileTempAll: [],
        flowProfileSecondTempAll: [],
        bleManager: { getScale: () => scale },
        uiHelper: Object.create(UIHelper.prototype),
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        brewComponent: {
          timer: { isTimerRunning: () => timerRunning },
          brewBrewingPreparationDeviceEl: prepDeviceEl,
          getTime: () => 20,
        },
      },
    );
    setFlowProfile = spyOn(component, '__setFlowProfile' as never);
    setFlowSecondProfile = spyOn(component, '__setFlowSecondProfile' as never);
    calculateBrewByWeight = spyOn(
      component,
      'calculateBrewByWeight' as never,
    ).and.returnValue(false as never);
  });

  afterEach(() => component.deattachToWeightChange());

  function weigh(...weights: number[]): void {
    for (const weight of weights) {
      scale.flowChange.next({
        actual: weight,
        old: weight,
        smoothed: weight,
        oldSmoothed: weight,
        notMutatedWeight: weight,
      });
    }
  }

  function connect(
    type: PreparationDeviceType,
    device: object,
    params: object,
  ): void {
    prepDeviceEl.preparationDevice = device;
    prepDeviceEl.preparationDeviceConnected.and.returnValue(true);
    prepDeviceEl.getPreparationDeviceType.and.returnValue(type);
    data.preparationDeviceBrew = { type, params };
  }

  const stopAsked = () =>
    (calculateBrewByWeight.calls.allArgs() as unknown[][]).map((args) =>
      args.slice(0, 4),
    );

  describe('preparing the scale', () => {
    it('resets the smoothing of a scale standing at 0 g or below', () => {
      component.attachToScaleWeightChange();
      expect(scale.resetSmoothedValue).toHaveBeenCalledTimes(1);

      scale.getWeight.and.returnValue(-0.1);
      component.attachToScaleWeightChange();
      expect(scale.resetSmoothedValue).toHaveBeenCalledTimes(2);
    });

    it('keeps the smoothing of a scale with a weight on it', () => {
      scale.getWeight.and.returnValue(0.1);

      component.attachToScaleWeightChange();

      expect(scale.resetSmoothedValue).not.toHaveBeenCalled();
    });

    it('doubles the weight only for one cup of an espresso', () => {
      Object.assign(component, { espressoJustOneCup: true });
      component.attachToScaleWeightChange();
      expect(scale.setDoubleWeight.calls.mostRecent().args).toEqual([true]);

      preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
      component.attachToScaleWeightChange();
      expect(scale.setDoubleWeight.calls.mostRecent().args).toEqual([false]);

      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      Object.assign(component, { espressoJustOneCup: false });
      component.attachToScaleWeightChange();
      expect(scale.setDoubleWeight.calls.mostRecent().args).toEqual([false]);
    });

    it('records each weight once when it attaches again', () => {
      component.attachToScaleWeightChange();
      component.attachToScaleWeightChange();

      weigh(5);

      expect(setFlowProfile).toHaveBeenCalledTimes(1);
    });
  });

  it('sets the scale right where the filter refuses a weight or finds it empty', () => {
    component['flowProfileTempAll'].push({ weight: 18 }, { weight: 20 });
    component.attachToScaleWeightChange();
    scale.resetSmoothedValue.calls.reset();

    weigh(259);
    expect(scale.setOldWeight).toHaveBeenCalledOnceWith(20);
    expect(scale.resetSmoothedValue).not.toHaveBeenCalled();
    expect(setFlowProfile).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ actual: 20, notMutatedWeight: 259 }),
    );

    weigh(0);
    expect(scale.setOldWeight).toHaveBeenCalledTimes(1);
    expect(scale.resetSmoothedValue).toHaveBeenCalledTimes(1);
  });

  describe('while the scale weight is ignored', () => {
    beforeEach(() => Object.assign(component, { ignoreScaleWeight: true }));

    it('records the last weight again with the unchanged weight of the scale', () => {
      component['flowProfileTempAll'].push({
        weight: 20,
        oldWeight: 19,
        smoothedWeight: 20.2,
        oldSmoothedWeight: 19.4,
      });
      component.attachToScaleWeightChange();

      weigh(50);

      expect(setFlowProfile).toHaveBeenCalledOnceWith({
        actual: 20,
        old: 19,
        smoothed: 20.2,
        oldSmoothed: 19.4,
        notMutatedWeight: 50,
      });
    });

    it('records nothing before a weight was recorded', () => {
      component.attachToScaleWeightChange();

      weigh(50);

      expect(setFlowProfile).not.toHaveBeenCalled();
    });
  });

  describe('second weight of a filter brew', () => {
    const second = (weight: number) =>
      scale.flowSecondChange.next({
        actual: weight,
        old: weight,
        smoothed: weight,
        oldSmoothed: weight,
        notMutatedWeight: weight,
      });

    beforeEach(() => {
      scale.supportsTwoWeights = true;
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
      component['flowProfileSecondTempAll'].push({
        weight: 120,
        oldWeight: 118,
        smoothedWeight: 119,
        oldSmoothedWeight: 117,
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

  describe('stopping a machine by weight', () => {
    it('asks with the target, lag time and prediction of a Move 2', () => {
      connect(
        PreparationDeviceType.MOVE2,
        { getResidualLagTime: () => 0.9 },
        { stopAtWeight: 30 },
      );
      component.attachToScaleWeightChange();

      weigh(25);

      expect(stopAsked()).toEqual([[25, 0.9, 30, true]]);
    });

    it('asks with the target, lag time and prediction of a Sanremo YOU', () => {
      preparation.connectedPreparationDevice.customParams = {
        residualLagTime: 1.1,
      };
      connect(
        PreparationDeviceType.SANREMO_YOU,
        {},
        {
          selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
          stopAtWeight: 36,
        },
      );
      component.attachToScaleWeightChange();

      weigh(25);

      expect(stopAsked()).toEqual([[25, 1.1, 36, true]]);
    });

    it('asks a new brew on a Sanremo program with the lag of that program', () => {
      preparation.connectedPreparationDevice.customParams = {
        residualLagTime: 1.1,
        brewResidualLagTimeP2: 0.7,
      };
      connect(
        PreparationDeviceType.SANREMO_YOU,
        {},
        {
          selectedMode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
          stopAtWeight: 40,
        },
      );
      component.attachToScaleWeightChange();

      weigh(25);

      expect(stopAsked()).toEqual([[25, 0.7, 40, true]]);
    });

    it('asks with the lag time of a Xenia and its own choice of prediction', () => {
      connect(
        PreparationDeviceType.XENIA,
        { getResidualLagTime: () => 1 },
        {
          scriptStartId: 1,
          scriptAtWeightReachedNumber: 30,
          brew_by_weight_active: false,
        },
      );
      component.attachToScaleWeightChange();

      weigh(25);

      expect(stopAsked()).toEqual([[25, 1, 30, false]]);
    });

    for (const { how, ahead, stopsAt } of [
      { how: 'at the weight itself', ahead: false, stopsAt: 30 },
      { how: 'as far ahead as it lags', ahead: true, stopsAt: 28 },
    ]) {
      it(`stops a Xenia ${how} when it is set so`, () => {
        const stop: jasmine.Spy = spyOn(
          component,
          'triggerStopShotOnXenia' as never,
        );
        calculateBrewByWeight.and.callThrough();
        connect(
          PreparationDeviceType.XENIA,
          { getResidualLagTime: () => 1.5 },
          {
            scriptStartId: 1,
            scriptAtWeightReachedNumber: 30,
            brew_by_weight_active: ahead,
          },
        );
        // One gram a second, a reading every half of it.
        component['flowNCalculation'] = 2;
        component.flow_profile_raw.realtimeFlow.push({} as never);
        setFlowProfile.and.callFake(({ actual }: ScaleSample) =>
          component.flow_profile_raw.weight.push({
            actual_weight: actual,
          } as never),
        );
        component.attachToScaleWeightChange();

        weigh(26, 26.5, 27, 27.5, 28, 28.5, 29, 29.5, 30, 30.5);

        expect(stop).toHaveBeenCalledOnceWith(stopsAt);
      });
    }

    it('does not ask a Xenia without a start script', () => {
      connect(
        PreparationDeviceType.XENIA,
        { getResidualLagTime: () => 1 },
        { scriptStartId: 0, scriptAtWeightReachedNumber: 30 },
      );
      component.attachToScaleWeightChange();

      weigh(25);

      expect(calculateBrewByWeight).not.toHaveBeenCalled();
    });

    it('stops a Move 2 once and again after the scale attached again', () => {
      const stop = spyOn(component, 'triggerStopShotOnMove2' as never);
      calculateBrewByWeight.and.returnValue(true);
      connect(
        PreparationDeviceType.MOVE2,
        { getResidualLagTime: () => 0.9 },
        { stopAtWeight: 30 },
      );
      component.attachToScaleWeightChange();

      weigh(30, 31);
      expect(stop).toHaveBeenCalledTimes(1);

      component.attachToScaleWeightChange();
      weigh(32);

      expect(stop).toHaveBeenCalledTimes(2);
    });

    describe('with a Sanremo YOU', () => {
      let stop: jasmine.Spy;

      beforeEach(() => {
        stop = spyOn(component, 'triggerStopShotOnSanremoYOU' as never);
        calculateBrewByWeight.and.returnValue(true);
      });

      it('stops once', () => {
        connect(
          PreparationDeviceType.SANREMO_YOU,
          { getResidualLagTime: () => 1.1 },
          {
            selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
            stopAtWeight: 36,
          },
        );
        component.attachToScaleWeightChange();

        weigh(36, 37);

        expect(stop).toHaveBeenCalledTimes(1);
      });

      it('does not stop without a target weight', () => {
        connect(
          PreparationDeviceType.SANREMO_YOU,
          { getResidualLagTime: () => 1.1 },
          {
            selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
            stopAtWeight: 0,
          },
        );
        component.attachToScaleWeightChange();

        weigh(36);

        expect(stop).not.toHaveBeenCalled();
      });
    });

    describe('in barista mode with a Sanremo YOU', () => {
      let groupStatus: number;
      let reference: SanremoShotReference;
      let lagByProgram: jasmine.Spy;

      beforeEach(() => {
        reference = { kind: 'unknown' };
        lagByProgram = jasmine
          .createSpy('getResidualLagTimeByProgram')
          .and.callFake((program: number) => program / 10);
        connect(
          PreparationDeviceType.SANREMO_YOU,
          {
            getResidualLagTime: () => 1.1,
            getResidualLagTimeByProgram: lagByProgram,
            getActualShotData: () => ({ groupStatus }),
            getShotReference: () => reference,
          },
          {
            selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
            stopAtWeight: 50,
            stopAtWeightP1: 36,
            stopAtWeightP2: 40,
            stopAtWeightP3: 44,
            stopAtWeightM: 48,
          },
        );
        Object.assign(component, { baristamode: true });
        // The graph marks the running program in the page; without these
        // elements its silent catch would end the step early.
        for (const program of [1, 2, 3, 4]) {
          const phase = document.createElement('div');
          phase.id = 'statusPhase' + program;
          document.body.appendChild(phase);
        }
      });

      afterEach(() => {
        for (const program of [1, 2, 3, 4]) {
          document.getElementById('statusPhase' + program)?.remove();
        }
      });

      for (const [program, target] of [
        [1, 36],
        [2, 40],
        [3, 44],
        [4, 48],
      ]) {
        it(`takes target and lag time of program ${program}`, () => {
          groupStatus = program;
          component.attachToScaleWeightChange();

          weigh(25);

          expect(lagByProgram).toHaveBeenCalledWith(program);
          expect(stopAsked()).toEqual([[25, program / 10, target, true]]);
          expect(component.baristaModeTargetWeight).toBe(target);
          expect(
            document
              .getElementById('statusPhase' + program)
              .classList.contains('active'),
          ).toBeTrue();
        });
      }

      it('takes no program target for a place BeanConqueror started', () => {
        groupStatus = 1;
        reference = { kind: 'slot', slot: 12 };
        component.attachToScaleWeightChange();

        weigh(25);

        expect(component.baristaModeTargetWeight).toBeUndefined();
        expect(stopAsked()).toEqual([[25, 0.1, undefined, true]]);
      });

      it('keeps the target and lag of the device while no program runs', () => {
        // The one lag the brew form always had.
        preparation.connectedPreparationDevice.customParams = {
          residualLagTime: 1.1,
        };
        groupStatus = 0;
        component.attachToScaleWeightChange();

        weigh(25);

        expect(stopAsked()).toEqual([[25, 1.1, 50, true]]);
        expect(component.baristaModeTargetWeight).toBeUndefined();
      });

      it('forgets the program of the shot before when it attaches again', () => {
        groupStatus = 1;
        Object.assign(component, { baristaModeTargetWeight: 48 });
        component.attachToScaleWeightChange();

        weigh(25);

        expect(component.baristaModeTargetWeight).toBe(36);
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
      component.attachToScaleWeightChange();

      weigh(30);

      expect(stopAsked()).toEqual([[30, 0.5, 36, true]]);
      expect(component['webhookFired']).toBeFalse();
    });

    it('does not call when a machine the app controls connects after the scale', async () => {
      component.attachToScaleWeightChange();
      prepDeviceEl.preparationDeviceConnected.and.returnValue(true);

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not call while the app controls a connected machine', async () => {
      // Armed before the machine connected, e.g. a scale reconnecting mid-shot.
      connect(PreparationDeviceType.METICULOUS, {}, {});
      component.attachToScaleWeightChange();

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});

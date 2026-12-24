import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type { FlowRecorder } from '../../../../brew-session/flow-recorder';
import type {
  BrewMachine,
  MachineListener,
} from '../../../../brew-session/machines/brew-machine';
import { Brew } from '../../../../classes/brew/brew';
import { ScaleType } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoShotReference } from '../../../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import { Settings } from '../../../../classes/settings/settings';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

/**
 * What the graph does with the weights when it attaches to the scale: which it
 * passes on, and with which target and lag time it asks whether a machine or
 * the webhook has to stop the shot.
 */
describe('BrewBrewingGraphComponent attached to the scale', () => {
  let component: BrewBrewingGraphComponent;
  let recorder: FlowRecorder;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let timerRunning: boolean;
  let scale: SayingScale;
  let prepDeviceEl: {
    preparationDevice: unknown;
    preparationDeviceConnected: jasmine.Spy;
    getPreparationDeviceType: jasmine.Spy;
    machineEndsShot: jasmine.Spy;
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
    scale = new SayingScale('scale', { twoCells: true });
    prepDeviceEl = {
      preparationDevice: undefined,
      preparationDeviceConnected: jasmine
        .createSpy('preparationDeviceConnected')
        .and.returnValue(false),
      getPreparationDeviceType: jasmine
        .createSpy('getPreparationDeviceType')
        .and.returnValue(PreparationDeviceType.NONE),
      machineEndsShot: jasmine
        .createSpy('machineEndsShot')
        .and.returnValue(false),
    };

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
        machineStopScriptWasTriggered: false,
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

  const weigh = (...weights: number[]) => scale.weigh(...weights);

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

  const stopAsked = () => calculateBrewByWeight.calls.allArgs() as unknown[][];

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

    it('stops a Move 2 once, also after the scale attached again', () => {
      const stop = spyOn(component, 'stopAtWeight' as never);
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

      expect(stop).toHaveBeenCalledTimes(1);
    });

    it('asks for a machine that is there only after the brew began once the scale attaches again', () => {
      component.attachToScaleWeightChange();
      connect(
        PreparationDeviceType.MOVE2,
        { getResidualLagTime: () => 0.9 },
        { stopAtWeight: 30 },
      );
      weigh(25);
      expect(stopAsked()).toEqual([]);

      component.attachToScaleWeightChange();
      weigh(26);

      expect(stopAsked()).toEqual([[26, 0.9, 30, true]]);
    });

    it('asks for no machine of another method that was chosen after the brew began', () => {
      connect(
        PreparationDeviceType.XENIA,
        { getResidualLagTime: () => 1 },
        { scriptStartId: 1, scriptAtWeightReachedNumber: 30 },
      );
      component.attachToScaleWeightChange();
      connect(
        PreparationDeviceType.MOVE2,
        { getResidualLagTime: () => 0.9 },
        { stopAtWeight: 40 },
      );

      weigh(31);

      expect(stopAsked()).toEqual([]);
    });

    describe('with a Sanremo YOU', () => {
      let stop: jasmine.Spy;

      beforeEach(() => {
        stop = spyOn(component, 'stopAtWeight' as never);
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

      it('does not stop any more once the app only records, and goes on recording', () => {
        settings.bluetooth_scale_espresso_stop_on_no_weight_change = false;
        const params = {
          selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
          stopAtWeight: 36,
        };
        connect(PreparationDeviceType.SANREMO_YOU, {}, params);
        component.attachToScaleWeightChange();

        params.selectedMode = SanremoYOUMode.LISTENING;
        weigh(36);

        expect(calculateBrewByWeight).not.toHaveBeenCalled();
        expect(stop).not.toHaveBeenCalled();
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
        component.scaleLink.holdForRecording();
        for (const program of [1, 2, 3, 4]) {
          const phase = document.createElement('div');
          phase.id = 'statusPhase' + program;
          document.body.appendChild(phase);
        }
      });

      /** The machine tells what it brews, as it does all the time in a shot. */
      const report = () => {
        const graph = component as unknown as {
          machineOfBrew(): BrewMachine;
          machineListener(
            machine: BrewMachine,
            resumed: boolean,
          ): MachineListener;
        };
        graph.machineListener(graph.machineOfBrew(), false).frame({});
      };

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
          report();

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
        report();

        weigh(25);

        expect(component.baristaModeTargetWeight).toBeUndefined();
        expect(stopAsked()).toEqual([]);
      });

      it('asks for nothing while no program runs', () => {
        groupStatus = 0;
        component.attachToScaleWeightChange();
        report();

        weigh(25);

        expect(stopAsked()).toEqual([]);
        expect(component.baristaModeTargetWeight).toBeUndefined();
      });

      it('keeps the program that began the shot when it attaches again while another one runs', () => {
        for (groupStatus of [1, 2]) {
          component.attachToScaleWeightChange();
          report();
        }

        weigh(25);

        expect(stopAsked()).toEqual([[25, 0.1, 36, true]]);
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

    it('does not call when a machine that ends the shot connects after the scale', async () => {
      component.attachToScaleWeightChange();
      prepDeviceEl.machineEndsShot.and.returnValue(true);

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not call while a connected machine ends the shot', async () => {
      // Armed before the machine connected, e.g. a scale reconnecting mid-shot.
      connect(PreparationDeviceType.METICULOUS, {}, {});
      prepDeviceEl.machineEndsShot.and.returnValue(true);
      component.attachToScaleWeightChange();

      weigh(40);
      await settle();

      expect(component['webhookFired']).toBeFalse();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});

import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type { StopCause } from '../../../../brew-session/rules/machine-stop-rules';
import type { ScaleLink } from '../../../../brew-session/scale-link';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoShotData } from '../../../../classes/preparationDevice/sanremo/sanremoShotData';
import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { Settings } from '../../../../classes/settings/settings';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';
import { recorderWith } from './recorder-with';

describe('BrewBrewingGraphComponent final weight to YOUmod', () => {
  let component: {
    scaleLink: ScaleLink;
    machineStopScriptWasTriggered: boolean;
    timerPaused: (cause: StopCause) => Promise<void>;
  };
  let stopActualShot: jasmine.Spy;
  let sendYoumodFinalWeight: jasmine.Spy;
  let scale: SayingScale | undefined;
  let linked: ReturnType<typeof linkScale>;
  let params: { selectedMode: SanremoYOUMode };

  beforeEach(() => {
    jasmine.clock().install();
    stopActualShot = jasmine
      .createSpy('stopActualShot')
      .and.resolveTo('confirmed');
    sendYoumodFinalWeight = jasmine.createSpy('sendYoumodFinalWeight');
    const reference = { kind: 'program', program: 1 };
    const device = {
      stopActualShot,
      sendYoumodFinalWeight,
      getShotReference: () => reference,
      getActualShotData: () => new SanremoShotData(),
    } as unknown as SanremoYOUDevice;
    scale = new SayingScale();
    linked = linkScale(scale);
    linked.link.read({ weight: () => undefined });
    scale.weigh(36.2);
    params = { selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING };
    const section = {
      preparationDevice: device,
      preparationDeviceConnected: () => true,
      getPreparationDeviceType: () => PreparationDeviceType.SANREMO_YOU,
      brewMachine: () => ({
        type: PreparationDeviceType.SANREMO_YOU,
        choice: params,
      }),
    };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype) as object,
      {
        awaitsShot: signal(false),
        baristamode: false,
        machineStopScriptWasTriggered: false,
        ...recorderWith(),
        brewComponent: {
          timer: jasmine.createSpyObj('Timer', ['reset', 'pauseTimer']),
          brewBrewingPreparationDeviceEl: section,
          preparationDeviceSection: () => section,
        },
        data: {
          preparationDeviceBrew: { params },
          brew_beverage_quantity: 36.2,
        },
        platform: { is: () => true },
        settings: new Settings(),
        scaleLink: linked.link,
        bleManager: { getScale: () => scale },
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
        speakBrewEnd: () => undefined,
        updateChart: () => undefined,
        deattachToWeightChange: () => undefined,
        deattachToFlowChange: () => undefined,
      },
    ) as unknown as typeof component;
    linkSensorsOf(component);
  });

  afterEach(() => {
    component.scaleLink.dispose();
    jasmine.clock().uninstall();
  });

  /** The scale handler that paused the timer records its weight afterwards. */
  async function pause(cause: StopCause) {
    await component.timerPaused(cause);
    jasmine.clock().tick(0);
  }

  it('hands over the weight the scale handler that stopped the shot records after the pause', async () => {
    component.machineStopScriptWasTriggered = true;
    const paused = component.timerPaused('weightReached');
    (
      component as unknown as { data: { brew_beverage_quantity: number } }
    ).data.brew_beverage_quantity = 38.1;
    await paused;
    expect(sendYoumodFinalWeight).not.toHaveBeenCalled();
    jasmine.clock().tick(0);
    expect(sendYoumodFinalWeight).toHaveBeenCalledOnceWith(38.1);
  });

  it('hands over the recorded weight when the pause button stopped the shot', async () => {
    await pause('button');
    expect(stopActualShot).toHaveBeenCalled();
    expect(sendYoumodFinalWeight).toHaveBeenCalledOnceWith(36.2);
  });

  for (const cause of ['weightReached', 'flowEnded'] as const) {
    it(`hands over the recorded weight when the weight stop ended the shot (${cause})`, async () => {
      component.machineStopScriptWasTriggered = true;
      await pause(cause);
      expect(sendYoumodFinalWeight).toHaveBeenCalledOnceWith(36.2);
    });
  }

  it('hands over nothing when the machine ended the shot itself', async () => {
    await pause('machineEnded');
    expect(sendYoumodFinalWeight).not.toHaveBeenCalled();
  });

  it('hands over nothing while the app only listens', async () => {
    params.selectedMode = SanremoYOUMode.LISTENING;
    await pause('button');
    expect(sendYoumodFinalWeight).not.toHaveBeenCalled();
  });

  it('hands over nothing with a scale that has sent no weight since it connected', async () => {
    linked.connect(null);
    linked.connect(new SayingScale());
    await pause('button');
    expect(stopActualShot).toHaveBeenCalled();
    expect(sendYoumodFinalWeight).not.toHaveBeenCalled();
  });

  it('hands over nothing without a scale', async () => {
    scale = undefined;
    linked.connect(null);
    await pause('button');
    expect(stopActualShot).toHaveBeenCalled();
    expect(sendYoumodFinalWeight).not.toHaveBeenCalled();
  });
});

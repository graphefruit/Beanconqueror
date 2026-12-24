import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

describe('BrewBrewingGraphComponent reset while editing', () => {
  useRunningClock();

  const STORED_PATH = 'brews/brew-1_flow_profile.json';
  let component: BrewBrewingGraphComponent;
  let uiFileHelper: jasmine.SpyObj<any>;
  let bleManager: jasmine.SpyObj<any>;
  let connectScale: () => void;
  let readReference: jasmine.Spy;
  let redrawGraph: jasmine.Spy;

  function recordedFlow(): BrewFlow {
    const flow = new BrewFlow();
    flow.weight.push({ actual_weight: 12 } as any);
    return flow;
  }

  beforeEach(() => {
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', [
      'deleteInternalFile',
      'replaceInternalFileFromText',
    ]);
    uiFileHelper.deleteInternalFile.and.resolveTo();
    bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', [
      'getScale',
    ]);
    bleManager.getScale.and.returnValue(null);
    const { link, connect } = linkScale(null);
    connectScale = () => {
      const scale = new SayingScale();
      bleManager.getScale.and.returnValue(scale);
      connect(scale);
    };

    const data = new Brew();
    data.config.uuid = 'brew-1';
    data.flow_profile = STORED_PATH;

    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        isEdit: true,
        data,
        ...recorderWith(recordedFlow()),
        ...sourcesWith(() => ({ scale: bleManager.getScale() !== null })),
        uiFileHelper,
        bleManager,
        scaleLink: link,
        connectedMachine: () => undefined,
        brewComponent: {},
        settings: {},
        uiAlert: jasmine.createSpyObj('UIAlert', {
          showLoadingSpinner: Promise.resolve(),
          hideLoadingSpinner: Promise.resolve(),
        }),
      },
    );
    for (const method of [
      'deattachToWeightChange',
      'deattachToFlowChange',
      'deattachToTextToSpeedChange',
      'attachToFlowChange',
    ] as const) {
      spyOn(component, method).and.stub();
    }
    linkSensorsOf(component);
    linkMachineOf(component);
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    readReference = spyOn<any>(
      component,
      'readReferenceFlowProfile',
    ).and.resolveTo();
  });

  it('keeps the stored file when a connected scale resets the graph', async () => {
    connectScale();

    await component.timerReset(undefined);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(uiFileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
    // The form no longer refers to the graph, so saving removes it.
    expect(component.data.flow_profile).toBe('');
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
    expect(redrawGraph).toHaveBeenCalledOnceWith();
    expect(component.hasFlowProfile()).toBeFalse();
  });

  it('keeps file and reference when nothing is connected', async () => {
    await component.timerReset(undefined);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.data.flow_profile).toBe(STORED_PATH);
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
  });

  it('leaves a new brew without a file untouched', async () => {
    connectScale();
    component.isEdit = false;
    component.data.flow_profile = '';

    await component.timerReset(undefined);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.data.flow_profile).toBe('');
    expect(readReference).not.toHaveBeenCalled();
  });

  it('clears blooming and first drip, also in barista mode without a scale', async () => {
    const bloomingField = jasmine.createSpyObj('TimerComponent', ['initTimer']);
    const firstDripField = jasmine.createSpyObj('TimerComponent', [
      'initTimer',
    ]);
    Object.assign(component, {
      baristamode: true,
      brewComponent: {
        brewCoffeeBloomingTime: bloomingField,
        brewFirstDripTime: firstDripField,
      },
    });
    component.data.coffee_blooming_time = 10;
    component.data.coffee_blooming_time_milliseconds = 300;
    component.data.coffee_first_drip_time = 7;
    component.data.coffee_first_drip_time_milliseconds = 200;

    await component.timerReset(undefined);

    expect(component.data.coffee_blooming_time).toBe(0);
    expect(component.data.coffee_blooming_time_milliseconds).toBe(0);
    expect(component.data.coffee_first_drip_time).toBe(0);
    expect(component.data.coffee_first_drip_time_milliseconds).toBe(0);
    expect(bloomingField.initTimer).toHaveBeenCalledTimes(1);
    expect(firstDripField.initTimer).toHaveBeenCalledTimes(1);
  });
});

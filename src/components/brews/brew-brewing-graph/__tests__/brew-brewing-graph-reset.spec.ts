import { signal, type WritableSignal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { useRunningClock } from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent reset while editing', () => {
  useRunningClock();

  const STORED_PATH = 'brews/brew-1_flow_profile.json';
  let component: BrewBrewingGraphComponent;
  let uiFileHelper: jasmine.SpyObj<any>;
  let bleManager: jasmine.SpyObj<any>;
  let scale: jasmine.SpyObj<any>;
  let readReference: jasmine.Spy;
  let redrawGraph: jasmine.Spy;
  let flowProfileShown: WritableSignal<boolean>;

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
      'getPressureDevice',
      'getTemperatureDevice',
    ]);
    bleManager.getScale.and.returnValue(null);
    bleManager.getPressureDevice.and.returnValue(null);
    bleManager.getTemperatureDevice.and.returnValue(null);
    scale = jasmine.createSpyObj('BluetoothScale', [
      'tare',
      'setTimer',
      'getWeight',
    ]);

    flowProfileShown = signal(true);
    const data = new Brew();
    data.config.uuid = 'brew-1';
    data.flow_profile = STORED_PATH;

    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        isEdit: true,
        data,
        flow_profile_raw: recordedFlow(),
        flowProfileShown,
        uiFileHelper,
        bleManager,
        brewComponent: {},
        settings: { bluetooth_command_delay: 0 },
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
    redrawGraph = spyOn(component, 'redrawGraph').and.stub();
    readReference = spyOn<any>(
      component,
      'readReferenceFlowProfile',
    ).and.resolveTo();
  });

  it('keeps the stored file when a connected scale resets the graph', async () => {
    bleManager.getScale.and.returnValue(scale);

    await component.timerReset(undefined);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(uiFileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
    // The form no longer refers to the graph, so saving removes it.
    expect(component.data.flow_profile).toBe('');
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
    expect(redrawGraph).toHaveBeenCalledOnceWith();
    expect(flowProfileShown()).toBeFalse();
  });

  it('tares the scale and stops and resets its timer', async () => {
    bleManager.getScale.and.returnValue(scale);

    await component.timerReset(undefined);

    expect(scale.tare).toHaveBeenCalledTimes(1);
    expect(scale.setTimer.calls.allArgs()).toEqual([
      [SCALE_TIMER_COMMAND.STOP],
      [SCALE_TIMER_COMMAND.RESET],
    ]);
  });

  it('keeps file and reference when nothing is connected', async () => {
    await component.timerReset(undefined);

    expect(uiFileHelper.deleteInternalFile).not.toHaveBeenCalled();
    expect(component.data.flow_profile).toBe(STORED_PATH);
    expect(component.flow_profile_raw).toEqual(new BrewFlow());
  });

  it('leaves a new brew without a file untouched', async () => {
    bleManager.getScale.and.returnValue(scale);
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

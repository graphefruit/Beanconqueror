import { signal } from '@angular/core';

import { linkScale } from '../../../../brew-session/__tests__/linked-scale';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

/** A paused timer: the graph's clock runs on, so the pause is kept with the brew. */
describe('BrewBrewingGraphComponent timer pause', () => {
  let component: BrewBrewingGraphComponent;
  let brew: {
    brew_time: number;
    brew_time_milliseconds: number;
    coffee_blooming_time?: number;
    coffee_first_drip_time?: number;
    getPreparation: () => { style_type: PREPARATION_STYLE_TYPE };
  };
  let now: number;

  beforeEach(() => {
    brew = {
      brew_time: 0,
      brew_time_milliseconds: 0,
      getPreparation: () => ({ style_type: PREPARATION_STYLE_TYPE.POUR_OVER }),
    };
    now = 1_000_000;
    spyOn(Date, 'now').and.callFake(() => now);
    const bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
      getScale: null,
    });
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        recording: true,
        ...recorderWith(),
        ...sourcesWith(),
        bleManager,
        scaleLink: linkScale(null).link,
        settings: { brew_milliseconds: true },
        platform: { is: () => true },
        // The brew's time, as the form writes it on every tick of the timer.
        data: brew,
        brewComponent: {},
      },
    );
    linkSensorsOf(component);
    linkMachineOf(component);
    const stubs = component as unknown as Record<
      'speakBrewEnd' | 'updateChart',
      () => void
    >;
    spyOn(stubs, 'speakBrewEnd').and.stub();
    spyOn(stubs, 'updateChart').and.stub();
  });

  it('keeps where the timer paused and for how long', async () => {
    brew.brew_time = 12;
    brew.brew_time_milliseconds = 300;
    await component.timerPaused('button');
    now += 4500;
    await component.timerResumed('button');

    const pause = { start: 12.3, duration: 4.5 };
    expect(component.flow_profile_raw.pauses).toEqual([pause]);
    expect(
      (component as unknown as { liveBuffer: FlowSeriesBuffer }).liveBuffer
        .pauses,
    ).toEqual([pause]);
  });

  it('takes whole seconds when the brew records no milliseconds', async () => {
    Object.assign(component, { settings: { brew_milliseconds: false } });
    brew.brew_time = 12;
    brew.brew_time_milliseconds = 300;
    await component.timerPaused('button');
    now += 2000;
    await component.timerResumed('button');
    // A drip tapped in second 12 after the resume lies after the pause.
    expect(component.flow_profile_raw.pauses).toEqual([
      { start: 11.999, duration: 2 },
    ]);
  });

  it('keeps a whole-second mark set before the pause in its second before it', async () => {
    Object.assign(component, { settings: { brew_milliseconds: false } });
    brew.brew_time = 12;
    brew.coffee_first_drip_time = 12;
    await component.timerPaused('button');
    now += 2000;
    await component.timerResumed('button');
    expect(component.flow_profile_raw.pauses).toEqual([
      { start: 12, duration: 2 },
    ]);
  });

  it('keeps no pause for a timer that was not running or never resumes', async () => {
    Object.assign(component, { recording: false });
    await component.timerPaused('flowEnded');
    await component.timerResumed('button');
    expect(component.flow_profile_raw.pauses).toBeUndefined();

    Object.assign(component, { recording: true });
    await component.timerPaused('button');
    expect(component.flow_profile_raw.pauses).toBeUndefined();
  });

  it('ends the wait for a machine also in the graph of an older brew, whose file lacks the second weight', async () => {
    Object.assign(component, {
      ...recorderWith({ weight: [] } as BrewFlow),
      awaitsShot: signal(true),
      brewComponent: { checkChanges: () => undefined },
    });
    await expectAsync(component.timerPaused('button')).toBeResolved();
    expect(component.awaitsShot()).toBeFalse();
  });

  it('goes on also in the graph of an older brew, whose file lacks the pressure', async () => {
    Object.assign(component, recorderWith({ weight: [] } as BrewFlow));
    await expectAsync(component.timerResumed('button')).toBeResolved();
  });

  it('drops the pauses of the run before on reset, also without samples', async () => {
    await component.timerPaused('button');
    await component.timerResumed('button');
    await component.timerReset(undefined);
    expect(component.flow_profile_raw.pauses).toBeUndefined();
    expect(
      (component as unknown as { liveBuffer: FlowSeriesBuffer }).liveBuffer
        .pauses,
    ).toEqual([]);
  });
});

import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import {
  DELAY,
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * A scale, pressure or temperature reading starts the brew. The readings
 * arrive outside Angular's zone; the start must not need the zone, and the
 * form is marked to be checked once the start is done.
 */
describe('BrewBrewingGraphComponent automatic start', () => {
  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let timerStartPressed: jasmine.Spy;
  let markForCheck: jasmine.Spy;
  let uiLog: jasmine.SpyObj<{ error: (...args: unknown[]) => void }>;
  let running: boolean;

  const pressureChange = new Subject<{ actual: number; old: number }>();
  const temperatureChange = new Subject<{ actual: number; old: number }>();
  let scale: SayingScale;

  beforeEach(() => {
    running = false;
    scale = new SayingScale();
    settings = new Settings();
    settings.bluetooth_scale_listening_threshold_start = 1;
    settings.pressure_threshold_active = true;
    settings.pressure_threshold_bar = 1;
    settings.temperature_threshold_active = true;
    settings.temperature_threshold_temp = 80;
    settings.bluetooth_scale_tare_on_start_timer = true;

    timerStartPressed = jasmine
      .createSpy('timerStartPressed')
      .and.resolveTo(undefined);
    markForCheck = jasmine.createSpy('markForCheck');
    uiLog = jasmine.createSpyObj('UILog', ['error']);

    // No NgZone: the start runs without it.
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        settings,
        data: {
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
          }),
        },
        scaleLink: linkScale(scale).link,
        bleManager: {
          getScale: () => scale,
          getPressureDevice: () => ({ pressureChange, updateZero: () => 0 }),
          getTemperatureDevice: () => ({ temperatureChange }),
        },
        brewComponent: {
          timerStartPressed,
          timer: {
            isTimerRunning: () => running,
            resetWithoutEmit: () => Promise.resolve(),
          },
        },
        uiHelper: Object.create(UIHelper.prototype),
        uiAlert: jasmine.createSpyObj('UIAlert', {
          showLoadingSpinner: Promise.resolve(),
          hideLoadingSpinner: Promise.resolve(),
        }),
        uiToast: jasmine.createSpyObj('UIToast', ['showInfoToast']),
        uiLog,
        changeDetectorRef: { markForCheck },
        silenceTimers: { scale: undefined, pressure: undefined },
      },
    );
    for (const method of [
      'resetRecording',
      'startSilenceWatch',
      'endSilenceWatch',
    ] as const) {
      Object.assign(component, { [method]: () => Promise.resolve() });
    }
  });

  afterEach(() => {
    component['scaleLink'].dispose();
    component.deattachToPressureChange();
    component.deattachToTemperatureChange();
  });

  const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  /** The scale has had its time for a command by then. */
  const afterCommand = () => settle(2 * DELAY);

  it('starts once when the scale reaches the threshold', async () => {
    await component.startListeningToScaleChange(undefined);
    scale.weigh(0.4);
    expect(timerStartPressed).not.toHaveBeenCalled();

    scale.weigh(1.2, 2);
    await settle();

    expect(timerStartPressed).toHaveBeenCalledOnceWith('AUTO_LISTEN_SCALE');
    expect(markForCheck).toHaveBeenCalled();
  });

  it('clears the bloom time and the first drip of an edited brew with the wait, which records it anew', async () => {
    const times = { coffee_blooming_time: 8, coffee_first_drip_time: 6 };
    for (const isEdit of [false, true]) {
      Object.assign(component, { isEdit });
      Object.assign(component.data, times);

      await component.startListeningToScaleChange(undefined);

      const { coffee_blooming_time, coffee_first_drip_time } = component.data;
      expect({ coffee_blooming_time, coffee_first_drip_time })
        .withContext(isEdit ? 'edited' : 'new')
        .toEqual(
          isEdit
            ? { coffee_blooming_time: 0, coffee_first_drip_time: 0 }
            : times,
        );
    }
  });

  it('marks the form only once the start is done', async () => {
    let finish: () => void = () => undefined;
    timerStartPressed.and.returnValue(
      new Promise<void>((resolve) => (finish = resolve)),
    );
    await component.startListeningToScaleChange(undefined);
    markForCheck.calls.reset();

    scale.weigh(5);
    await settle();
    expect(markForCheck).not.toHaveBeenCalled();

    finish();
    await settle();
    expect(markForCheck).toHaveBeenCalledTimes(1);
  });

  it('starts on pressure, tares the scale and stops listening to it', async () => {
    await component.startListeningToScaleChange(undefined);
    scale.weigh(0.3);
    component.attachToPressureChange();

    pressureChange.next({ actual: 1.5, old: 0 });
    pressureChange.next({ actual: 2, old: 1.5 });
    scale.weigh(5);
    await settle();

    expect(scale.commands).toEqual(['TARE']);
    expect(timerStartPressed).toHaveBeenCalledOnceWith('AUTO_START_PRESSURE');
    expect(markForCheck).toHaveBeenCalled();
  });

  it('starts on temperature after taring a loaded scale', async () => {
    scale.weigh(3);
    component.attachToTemperatureChange();

    temperatureChange.next({ actual: 70, old: 0 });
    expect(timerStartPressed).not.toHaveBeenCalled();
    temperatureChange.next({ actual: 85, old: 70 });
    temperatureChange.next({ actual: 90, old: 85 });
    await afterCommand();

    expect(scale.commands).toEqual(['TARE']);
    expect(timerStartPressed).toHaveBeenCalledOnceWith(
      'AUTO_START_TEMPERATURE',
    );
    expect(markForCheck).toHaveBeenCalled();
  });

  it('says after the tare for a tap that there is no brew when it is left while the message about it goes', async () => {
    Object.assign(component, {
      uiAlert: {
        showLoadingSpinner: () => Promise.resolve(),
        hideLoadingSpinner: () => {
          component.destroy();
          return Promise.resolve();
        },
      },
    });
    Object.assign(component.brewComponent, { checkChanges: () => undefined });
    scale.weigh(250);

    const open = component.timerStartPressed(undefined);
    await afterCommand();
    scale.weigh(0, 0, 0);

    expect(await open).toBeFalse();
  });

  it('leaves a running brew alone', async () => {
    running = true;
    component.attachToTemperatureChange();
    spyOn<any>(component, '__setTemperatureFlow').and.stub();

    temperatureChange.next({ actual: 90, old: 0 });
    await settle();

    expect(timerStartPressed).not.toHaveBeenCalled();
  });

  it('logs a start that failed and still marks the form', async () => {
    timerStartPressed.and.rejectWith(new Error('no timer'));
    component.attachToTemperatureChange();

    temperatureChange.next({ actual: 90, old: 0 });
    await settle();

    expect(uiLog.error).toHaveBeenCalledWith(
      'Brew - Automatic start failed',
      jasmine.any(Error),
    );
    expect(markForCheck).toHaveBeenCalled();
  });
});

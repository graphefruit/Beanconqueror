import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

describe('BrewBrewingGraphComponent start button of the scale', () => {
  let graph: BrewBrewingGraphComponent;
  let brewing: BrewBrewingComponent;
  let timerEvent: Subject<unknown>;
  let scale: { timerEvent: Subject<unknown>; setTimer: jasmine.Spy };
  let tareEvent: Subject<void>;
  let styleType: PREPARATION_STYLE_TYPE;
  let publishRatio: jasmine.Spy;
  let timer: {
    timer: { hasStarted: boolean };
    running: boolean;
    isTimerRunning: () => boolean;
    startTimer: jasmine.Spy;
    pauseTimer: jasmine.Spy;
    resumeTimer: jasmine.Spy;
  };
  let speech: jasmine.Spy;
  let recording: jasmine.Spy;
  let uiAlert: jasmine.SpyObj<{
    showLoadingSpinner: () => Promise<void>;
    hideLoadingSpinner: () => Promise<void>;
    showMessage: () => Promise<void>;
  }>;

  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const press = (command?: SCALE_TIMER_COMMAND) =>
    timerEvent.next(command === undefined ? undefined : { command });

  beforeEach(async () => {
    timerEvent = new Subject();
    scale = {
      timerEvent,
      setTimer: jasmine.createSpy('setTimer'),
    };
    tareEvent = new Subject();
    styleType = PREPARATION_STYLE_TYPE.ESPRESSO;
    Object.assign(scale, { tareEvent, tare: () => undefined });
    timer = {
      timer: { hasStarted: false },
      running: false,
      isTimerRunning: () => timer.running,
      startTimer: jasmine.createSpy('startTimer').and.callFake(() => {
        timer.running = true;
        timer.timer.hasStarted = true;
      }),
      pauseTimer: jasmine.createSpy('pauseTimer').and.callFake(() => {
        timer.running = false;
      }),
      resumeTimer: jasmine.createSpy('resumeTimer').and.callFake(() => {
        timer.running = true;
      }),
    };
    speech = jasmine.createSpy('speakInFull');
    uiAlert = jasmine.createSpyObj('UIAlert', {
      showLoadingSpinner: Promise.resolve(),
      hideLoadingSpinner: Promise.resolve(),
      showMessage: Promise.resolve(),
    });
    const settings = {
      text_to_speech_active: true,
      text_to_speech_brew_start_end: true,
      bluetooth_scale_tare_on_start_timer: true,
      brew_timer_start_delay_active: true,
      brew_timer_start_delay_time: 3,
    };
    brewing = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data: { brew_time: 0 },
      measured: new Set(),
      beforeWeighed: new Map(),
      settings,
      timer,
      uiAlert,
      scaleRecording: signal(false),
    });
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      ...recorderWith(),
      awaitsShot: signal(false),
      brewComponent: brewing,
      bleManager: {
        getScale: () => scale,
        getPressureDevice: () => null,
        getTemperatureDevice: () => null,
      },
      data: {
        brew_beverage_quantity: 0,
        brew_quantity: 0,
        brew_time: 0,
        getPreparation: () => ({ style_type: styleType }),
      },
      settings,
      uiHelper: { toFixedIfNecessary: (value: number) => value },
      platform: { is: () => true },
      textToSpeech: { speakInFull: speech },
      translate: { instant: (key: string) => key },
      uiAlert,
      webhookFired: true,
      changeDetectorRef: { markForCheck: () => undefined },
    });
    Object.assign(brewing, { brewBrewingGraphEl: graph });
    spyOn(brewing, 'checkChanges').and.stub();
    publishRatio = spyOn(brewing, 'publishBrewRatio').and.stub();
    for (const method of [
      'deattachToWeightChange',
      'deattachToScaleEvents',
      'attachToFlowChange',
      'attachToTextToSpeechChange',
      'updateChart',
    ] as const) {
      spyOn(graph, method).and.stub();
    }
    recording = spyOn(graph, 'attachToScaleWeightChange').and.stub();
    await graph['__connectSmartScale'](false);
  });

  afterEach(() => graph.deattachToTextToSpeedChange());

  it('records and announces the brew like the start button of the app', async () => {
    press(SCALE_TIMER_COMMAND.START);
    await settle();

    expect(recording).toHaveBeenCalledTimes(1);
    expect(speech).toHaveBeenCalledOnceWith('TEXT_TO_SPEECH.BREW_STARTED');
    expect(graph['webhookFired']).toBeFalse();
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
  });

  describe('brew by weight webhook', () => {
    beforeEach(() => {
      Object.assign(graph.settings, {
        brew_by_weight_webhook: {
          active: true,
          url: 'http://192.168.1.50/relay/0?turn=off',
          defaultTargetWeight: 36,
        },
      });
    });

    it('stops a new brew at the default target weight', async () => {
      press(SCALE_TIMER_COMMAND.START);
      await settle();

      expect(graph['webhookTargetWeight']).toBe(36);
    });

    it('stays out of the barista mode', async () => {
      graph.baristamode = true;
      graph.data.brew_beverage_quantity = 40;

      press(SCALE_TIMER_COMMAND.START);
      await settle();

      expect(graph['webhookTargetWeight']).toBe(0);
    });
  });

  it('starts at once and leaves the scale alone, its timer runs already', async () => {
    press(SCALE_TIMER_COMMAND.START);
    await settle();

    // Neither the start delay nor taring holds the timer back.
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
    expect(scale.setTimer).not.toHaveBeenCalled();
  });

  it('starts as well when the scale does not say which button it was', async () => {
    press();
    await settle();

    expect(recording).toHaveBeenCalledTimes(1);
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
  });

  it('records again when the scale resumes the brew', async () => {
    timer.timer.hasStarted = true;

    press(SCALE_TIMER_COMMAND.START);
    await settle();

    expect(timer.resumeTimer).toHaveBeenCalledTimes(1);
    expect(timer.startTimer).not.toHaveBeenCalled();
    expect(recording).toHaveBeenCalledTimes(1);
    expect(scale.setTimer).not.toHaveBeenCalled();
  });

  // A stop pauses the brew, tells the machine to stop and may count down to
  // save it: without a running timer it would do so with an empty brew.
  it('stops only a running timer with the stop button of the scale', async () => {
    press(SCALE_TIMER_COMMAND.STOP);
    expect(timer.pauseTimer).not.toHaveBeenCalled();

    press(SCALE_TIMER_COMMAND.START);
    await settle();
    press(SCALE_TIMER_COMMAND.STOP);
    expect(timer.pauseTimer).toHaveBeenCalledTimes(1);

    press(SCALE_TIMER_COMMAND.STOP);
    expect(timer.pauseTimer).toHaveBeenCalledTimes(1);
  });

  it('ignores the start the scale reports back after the app started', async () => {
    Object.assign(brewing.settings, { brew_timer_start_delay_active: false });
    await brewing.timerStartPressed(undefined);

    press(SCALE_TIMER_COMMAND.START);
    await settle();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.START);
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
    expect(recording).toHaveBeenCalledTimes(1);
  });

  it('starts once when the scale is pressed while the app still starts', async () => {
    let finishTaring: () => void;
    const appTaring = spyOn(graph, 'timerStartPressed').and.returnValue(
      new Promise<void>((resolve) => (finishTaring = resolve)),
    );
    Object.assign(brewing.settings, { brew_timer_start_delay_active: false });
    const appStart = brewing.timerStartPressed(undefined);

    press(SCALE_TIMER_COMMAND.START);
    await settle();
    finishTaring();
    await appStart;

    expect(appTaring).toHaveBeenCalledTimes(1);
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
    expect(recording).toHaveBeenCalledTimes(1);
  });

  it('publishes the ratio when the scale is tared before the start', () => {
    graph.data.brew_beverage_quantity = 36;

    tareEvent.next();

    expect(graph.data.brew_beverage_quantity).toBe(0);
    expect(publishRatio).toHaveBeenCalledTimes(1);
  });

  it('publishes the ratio of the second weight of a filter brew', () => {
    styleType = PREPARATION_STYLE_TYPE.POUR_OVER;
    // The form and its graph have the same brew.
    Object.assign(brewing, { data: graph.data });

    graph['__setScaleSecondWeight'](250);

    expect(graph.data.brew_beverage_quantity).toBe(250);
    expect(publishRatio).toHaveBeenCalledTimes(1);
  });

  it('can start again once a start has finished', async () => {
    Object.assign(brewing.settings, { brew_timer_start_delay_active: false });
    await brewing.timerStartPressed(undefined);
    timer.running = false;
    timer.timer.hasStarted = false;

    await brewing.timerStartPressed(undefined);

    expect(timer.startTimer).toHaveBeenCalledTimes(2);
  });
});

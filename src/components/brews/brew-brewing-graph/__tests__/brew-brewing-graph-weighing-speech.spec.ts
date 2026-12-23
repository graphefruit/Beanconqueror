import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import type { FlowRecorder } from '../../../../brew-session/flow-recorder';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { CoveredText } from '../covered-text';
import { recorderWith } from './recorder-with';

describe('BrewBrewingGraphComponent spoken scale weight', () => {
  let component: BrewBrewingGraphComponent;
  let recorder: FlowRecorder;
  let textToSpeech: jasmine.SpyObj<TextToSpeechService>;
  let scale: jasmine.SpyObj<{
    getWeight: () => number;
    setTimer: () => void;
    tare: () => void;
  }>;
  let timer: { hasStarted: boolean; running: boolean };

  function create(settings: object = {}, withScale = true) {
    textToSpeech = jasmine.createSpyObj<TextToSpeechService>(
      'TextToSpeechService',
      ['speak', 'speakInFull', 'end'],
    );
    scale = jasmine.createSpyObj('BluetoothScale', [
      'getWeight',
      'setTimer',
      'tare',
    ]);
    scale.getWeight.and.returnValue(18.26);
    timer = { hasStarted: false, running: false };
    const bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
      getScale: withScale ? scale : null,
      getPressureDevice: null,
      getTemperatureDevice: null,
    });
    const recording = recorderWith();
    recorder = recording.recorder;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        textToSpeech,
        bleManager,
        formText: new CoveredText(),
        ...recording,
        brewComponent: {
          timer: {
            timer,
            isTimerRunning: () => timer.running,
          },
        },
        platform: { is: () => true },
        translate: { instant: (key: string) => key },
        changeDetectorRef: { markForCheck: () => undefined },
        uiAlert: jasmine.createSpyObj('UIAlert', {
          showLoadingSpinner: Promise.resolve(),
          hideLoadingSpinner: Promise.resolve(),
        }),
        data: {
          brew_time: 0,
          getPreparation: () => ({
            style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
          }),
        },
        settings: {
          language: 'de',
          bluetooth_command_delay: 0,
          text_to_speech_active: true,
          text_to_speech_weight: true,
          text_to_speech_brew_time: true,
          text_to_speech_brew_start_end: false,
          text_to_speech_whole_grams: false,
          text_to_speech_interval_rate: 500,
          ...settings,
        },
      },
    );
    for (const method of [
      'attachToScaleWeightChange',
      'attachToFlowChange',
      'deattachToWeightChange',
      'deattachToFlowChange',
      'deattachToPressureChange',
      'redrawGraph',
      'updateChart',
    ] as const) {
      spyOn(component, method).and.stub();
    }
  }

  const said = () => textToSpeech.speak.calls.allArgs().map(([text]) => text);

  beforeEach(() => installFakeClock());

  afterEach(() => {
    component.deattachToTextToSpeedChange();
    uninstallFakeClock();
  });

  it('says the scale weight with tenths in the app language', async () => {
    create();

    component.attachToTextToSpeechChange();
    await advance(500);
    scale.getWeight.and.returnValue(18.04);
    await advance(500);

    expect(said()).toEqual(['18,3', '18']);
  });

  it('starts once the scale is connected', async () => {
    create();
    Object.assign(scale, {
      timerEvent: new Subject(),
      tareEvent: new Subject(),
    });
    spyOn(component, 'deattachToScaleEvents').and.stub();

    void component['__connectSmartScale'](false);
    await advance(500);

    expect(said()).toEqual(['18,3']);
  });

  it('says the brew weight again when the scale reconnects during the brew', async () => {
    create();
    Object.assign(scale, {
      timerEvent: new Subject(),
      tareEvent: new Subject(),
    });
    spyOn(component, 'deattachToScaleEvents').and.stub();
    scale.getWeight.and.returnValue(31.46);
    void component.timerStarted(undefined);
    timer.hasStarted = true;
    timer.running = true;

    component.deattachToTextToSpeedChange();
    void component['__connectSmartScale'](false);
    await advance(500);

    expect(said()).toEqual(['31,5']);
  });

  it('says the shown weight while the brew runs, also when the graph froze it', async () => {
    create();
    recorder.weight(
      { actual: 0 },
      { style: PREPARATION_STYLE_TYPE.POUR_OVER, scaleType: undefined },
    );
    scale.getWeight.and.returnValue(60.24);
    void component.timerStarted(undefined);
    timer.hasStarted = true;
    timer.running = true;
    await advance(500);

    expect(said()).toEqual(['60,2']);
  });

  it('says the weight when the scale started the timer', async () => {
    create();
    Object.assign(scale, {
      timerEvent: new Subject(),
      tareEvent: new Subject(),
    });
    spyOn(component, 'deattachToScaleEvents').and.stub();
    void component['__connectSmartScale'](false);
    timer.hasStarted = true;
    timer.running = true;
    scale.getWeight.and.returnValue(42.04);
    await advance(500);

    expect(said()).toEqual(['42']);
  });

  it('says whole grams when chosen', async () => {
    create({ language: 'en', text_to_speech_whole_grams: true });

    component.attachToTextToSpeechChange();
    await advance(500);

    expect(said()).toEqual(['18']);
  });

  it('says nothing without a scale or without spoken weight', async () => {
    for (const [settings, withScale] of [
      [{}, false],
      [{ text_to_speech_active: false }, true],
      [{ text_to_speech_weight: false }, true],
    ] as const) {
      create(settings, withScale);

      component.attachToTextToSpeechChange();
      await advance(5000);

      expect(textToSpeech.speak.calls.count())
        .withContext(JSON.stringify({ settings, withScale }))
        .toBe(0);
    }
  });

  it('says nothing once the brew has started, also while it is paused', async () => {
    create();
    timer.hasStarted = true;

    component.attachToTextToSpeechChange();
    await advance(5000);

    expect(textToSpeech.speak.calls.count()).toBe(0);
  });

  it('goes on through the brew start, saying the brew weight with tenths too', async () => {
    create();
    component.attachToTextToSpeechChange();
    await advance(500);

    void component.timerStarted(undefined);
    timer.hasStarted = true;
    timer.running = true;
    scale.getWeight.and.returnValue(31.46);
    await advance(1000);

    expect(said()).toEqual(['18,3', '31,5', '31,5']);
  });

  it('is silent while paused and says the brew weight again on resume', async () => {
    create();
    scale.getWeight.and.returnValue(31.46);
    void component.timerStarted(undefined);
    timer.hasStarted = true;
    timer.running = true;
    await advance(500);

    timer.running = false;
    void component.timerPaused(undefined);
    await advance(1000);
    timer.running = true;
    void component.timerResumed(undefined);
    await advance(500);

    expect(said()).toEqual(['31,5', '31,5']);
  });

  it('says the weight again when the scale button resumes a paused brew', async () => {
    create();
    void component.timerStarted(undefined);
    timer.hasStarted = true;
    timer.running = true;
    scale.getWeight.and.returnValue(31.46);
    await advance(500);

    timer.running = false;
    void component.timerPaused(undefined);
    await advance(1000);
    // The scale button only restarts the timer; timerResumed is not called.
    timer.running = true;
    scale.getWeight.and.returnValue(40.02);
    await advance(500);

    expect(said()).toEqual(['31,5', '40']);
  });

  it('starts again after a reset', async () => {
    create();
    void component.timerStarted(undefined);
    timer.hasStarted = true;
    await advance(500);
    textToSpeech.speak.calls.reset();

    void component.timerReset(undefined);
    timer.hasStarted = false;
    await advance(200);
    await advance(500);

    expect(said()).toEqual(['18,3']);
  });

  it('ends with the component', async () => {
    create();
    component.attachToTextToSpeechChange();

    component.ngOnDestroy();
    await advance(5000);

    expect(textToSpeech.speak.calls.count()).toBe(0);
  });
});

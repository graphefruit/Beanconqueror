import { signal } from '@angular/core';

import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { linkSensorsOf } from './link-sensors-of';
import { linkMachineOf } from './machine-of-form';
import { recorderWith } from './recorder-with';
import { sourcesWith } from './sources-with';

describe('BrewBrewingGraphComponent spoken scale values', () => {
  let component: BrewBrewingGraphComponent;
  let textToSpeech: jasmine.SpyObj<TextToSpeechService>;
  let scale: SayingScale;

  function create(
    settings: object,
    styleType = PREPARATION_STYLE_TYPE.POUR_OVER,
  ) {
    textToSpeech = jasmine.createSpyObj<TextToSpeechService>(
      'TextToSpeechService',
      ['speak', 'speakInFull', 'end'],
    );
    scale = new SayingScale();
    scale.weigh(18.46);
    const bleManager = jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
      getScale: scale,
    });
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        awaitsShot: signal(false),
        textToSpeech,
        bleManager,
        scaleLink: linkScale(scale).link,
        brewComponent: { rearmFirstDrip: () => undefined },
        platform: { is: () => true },
        translate: { instant: (key: string) => key },
        data: {
          brew_time: 12,
          getPreparation: () => ({ style_type: styleType }),
        },
        ...recorderWith(),
        ...sourcesWith(() => ({ scale: true })),
        settings: {
          text_to_speech_active: true,
          text_to_speech_weight: true,
          text_to_speech_brew_time: true,
          text_to_speech_brew_start_end: true,
          text_to_speech_whole_grams: false,
          text_to_speech_interval_rate: 500,
          ...settings,
        },
      },
    );
    for (const method of [
      'deattachToWeightChange',
      'deattachToFlowChange',
      'updateChart',
    ] as const) {
      spyOn(component, method).and.stub();
    }
    linkSensorsOf(component);
    linkMachineOf(component);
  }

  const withoutDevices = () =>
    Object.assign(component, {
      scaleLink: linkScale(null).link,
      bleManager: jasmine.createSpyObj('CoffeeBluetoothDevicesService', {
        getScale: null,
      }),
    });

  beforeEach(() => installFakeClock());

  afterEach(() => {
    component.deattachToTextToSpeedChange();
    component.scaleLink.dispose();
    uninstallFakeClock();
  });

  it('says the brew weight with tenths, for every preparation', async () => {
    for (const styleType of [
      PREPARATION_STYLE_TYPE.POUR_OVER,
      PREPARATION_STYLE_TYPE.ESPRESSO,
    ]) {
      create({}, styleType);

      component.attachToTextToSpeechChange();
      await advance(1000);

      expect(textToSpeech.speak.calls.allArgs())
        .withContext(styleType)
        .toEqual([['18.5'], ['18.5']]);
      component.deattachToTextToSpeedChange();
    }
  });

  it('says the brew weight in whole grams when chosen', async () => {
    for (const styleType of [
      PREPARATION_STYLE_TYPE.POUR_OVER,
      PREPARATION_STYLE_TYPE.ESPRESSO,
    ]) {
      create({ text_to_speech_whole_grams: true }, styleType);

      component.attachToTextToSpeechChange();
      await advance(500);

      expect(textToSpeech.speak.calls.allArgs())
        .withContext(styleType)
        .toEqual([['18']]);
      component.deattachToTextToSpeedChange();
    }
  });

  it('says the weight only, as the brew time is said from the timer', async () => {
    create({});

    component.attachToTextToSpeechChange();
    await advance(1000);

    expect(textToSpeech.speak.calls.count()).toBe(2);
    expect(textToSpeech.speakInFull.calls.count()).toBe(0);
  });

  it('says no weight when its switch is off', async () => {
    create({ text_to_speech_weight: false });

    component.attachToTextToSpeechChange();
    await advance(5000);

    expect(textToSpeech.speak.calls.count()).toBe(0);
  });

  it('announces the brew start without a scale, unless its switch is off', async () => {
    for (const startAndEnd of [true, false]) {
      create({ text_to_speech_brew_start_end: startAndEnd });
      withoutDevices();

      await component.timerStarted('button');

      expect(textToSpeech.speakInFull.calls.allArgs())
        .withContext(`start and end ${startAndEnd}`)
        .toEqual(startAndEnd ? [['TEXT_TO_SPEECH.BREW_STARTED']] : []);
    }
  });

  it('announces the brew end with the scale values', async () => {
    create({});

    await component.timerPaused('button');

    expect(scale.commands).toEqual(['STOP']);
    expect(textToSpeech.speak.calls.allArgs()).toEqual([
      ['TEXT_TO_SPEECH.BREW_ENDED', true],
    ]);
  });

  it('announces the brew end without a scale', async () => {
    create({});
    withoutDevices();

    await component.timerPaused('button');

    expect(textToSpeech.speak.calls.allArgs()).toEqual([
      ['TEXT_TO_SPEECH.BREW_ENDED', true],
    ]);
  });

  it('only stops what is said at the brew end when its switch is off', async () => {
    create({ text_to_speech_brew_start_end: false });

    await component.timerPaused('button');

    expect(textToSpeech.speak.calls.count()).toBe(0);
    expect(textToSpeech.end.calls.count()).toBe(1);
  });
});

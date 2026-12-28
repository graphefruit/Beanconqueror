import { SayingScale } from '../../../../brew-session/__tests__/linked-scale';
import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { graphOn } from './graph-on';

describe('BrewBrewingGraphComponent spoken scale values', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let textToSpeech: jasmine.SpyObj<TextToSpeechService>;
  let scale: SayingScale;

  function create(
    settings: object,
    styleType = PREPARATION_STYLE_TYPE.POUR_OVER,
    hasBluetooth = true,
  ) {
    textToSpeech = jasmine.createSpyObj<TextToSpeechService>(
      'TextToSpeechService',
      ['speak', 'speakInFull', 'end'],
    );
    scale = new SayingScale();
    scale.weigh(18.46);
    hand?.run.dispose();
    hand = new SessionByHand({
      hasBluetooth,
      settings: {
        language: 'en',
        bluetooth_scale_maximize_on_start_timer: false,
        text_to_speech_active: true,
        text_to_speech_weight: true,
        text_to_speech_brew_time: true,
        text_to_speech_brew_start_end: true,
        text_to_speech_whole_grams: false,
        text_to_speech_interval_rate: 500,
        ...settings,
      },
    });
    hand.choose({ style: styleType });
    hand.connect(scale);
    component = graphOn(hand, {
      textToSpeech,
      bleManager: { getScale: () => hand.devices.scale() },
      brewComponent: { rearmFirstDrip: () => undefined },
      platform: { is: () => true },
      translate: { instant: (key: string) => key },
      data: { getPreparation: () => ({ style_type: styleType }) },
    });
    spyOn(component, 'updateChart').and.stub();
  }

  /** The brew runs, and stops. */
  const brew = () => {
    hand.run.progress.begins('button');
    hand.run.clock.start();
    hand.run.stop('button');
  };

  beforeEach(() => installFakeClock());

  afterEach(() => {
    component.deattachToTextToSpeedChange();
    hand.run.dispose();
    hand = undefined;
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

  it('says whole grams of the weight that is shown when chosen, 18.5 g here', async () => {
    for (const styleType of [
      PREPARATION_STYLE_TYPE.POUR_OVER,
      PREPARATION_STYLE_TYPE.ESPRESSO,
    ]) {
      create({ text_to_speech_whole_grams: true }, styleType);

      component.attachToTextToSpeechChange();
      await advance(500);

      expect(textToSpeech.speak.calls.allArgs())
        .withContext(styleType)
        .toEqual([['19']]);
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

  it('says a weight that is made up in a browser as often as any other', async () => {
    create({}, PREPARATION_STYLE_TYPE.POUR_OVER, false);
    hand.connect(null);

    await hand.run.start('button');
    await advance(1000);

    // The voice is due just before the fifth and the tenth one.
    const { weight } = hand.run.parts.recorder.flow;
    expect(textToSpeech.speak.calls.allArgs()).toEqual([
      [weight[3].actual_weight.toString()],
      [weight[8].actual_weight.toString()],
    ]);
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
      hand.connect(null);

      await hand.run.start('button');

      expect(textToSpeech.speakInFull.calls.allArgs())
        .withContext(`start and end ${startAndEnd}`)
        .toEqual(startAndEnd ? [['TEXT_TO_SPEECH.BREW_STARTED']] : []);
    }
  });

  it('announces the brew end with the scale values', () => {
    create({});

    brew();

    expect(scale.commands).toEqual(['STOP']);
    expect(textToSpeech.speak.calls.allArgs()).toEqual([
      ['TEXT_TO_SPEECH.BREW_ENDED', true],
    ]);
  });

  it('announces the brew end without a scale', () => {
    create({});
    hand.connect(null);

    brew();

    expect(textToSpeech.speak.calls.allArgs()).toEqual([
      ['TEXT_TO_SPEECH.BREW_ENDED', true],
    ]);
  });

  it('only stops what is said at the brew end when its switch is off', () => {
    create({ text_to_speech_brew_start_end: false });

    brew();

    expect(textToSpeech.speak.calls.count()).toBe(0);
    expect(textToSpeech.end.calls.count()).toBe(1);
  });
});

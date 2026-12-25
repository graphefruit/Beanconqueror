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

describe('BrewBrewingGraphComponent spoken scale weight', () => {
  let hand: SessionByHand;
  let component: BrewBrewingGraphComponent;
  let textToSpeech: jasmine.SpyObj<TextToSpeechService>;
  let scale: SayingScale;

  function create(settings: object = {}, withScale = true) {
    textToSpeech = jasmine.createSpyObj<TextToSpeechService>(
      'TextToSpeechService',
      ['speak', 'speakInFull', 'end'],
    );
    scale = new SayingScale();
    scale.weigh(18.26);
    hand?.run.dispose();
    hand = new SessionByHand({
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
    });
    hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER });
    hand.connect(withScale ? scale : null);
    component = graphOn(hand, {
      textToSpeech,
      bleManager: { getScale: () => hand.devices.scale() },
      brewComponent: {
        maximizeFlowGraph: () => undefined,
        takeMeasured: () => undefined,
        rearmFirstDrip: () => undefined,
        checkChanges: () => undefined,
      },
      platform: { is: () => true },
      translate: { instant: (key: string) => key },
      changeDetectorRef: { markForCheck: () => undefined },
      uiAlert: jasmine.createSpyObj('UIAlert', {
        showLoadingSpinner: Promise.resolve(),
        hideLoadingSpinner: Promise.resolve(),
      }),
      data: {},
    });
    for (const method of ['redrawGraph', 'updateChart'] as const) {
      spyOn(component, method).and.stub();
    }
    // The brew takes its weights by hand, see brew().
    spyOn(hand.run.parts.readingPath, 'recordScale').and.stub();
  }

  const said = () => textToSpeech.speak.calls.allArgs().map(([text]) => text);
  /** The scale shows that much, and the brew takes it over. */
  const brew = (grams: number) => {
    scale.weigh(grams);
    hand.run.parts.recorder.weight(
      { actual: grams },
      { style: PREPARATION_STYLE_TYPE.POUR_OVER, scaleType: undefined },
    );
  };

  beforeEach(() => installFakeClock());

  afterEach(() => {
    component.deattachToTextToSpeedChange();
    hand.run.dispose();
    hand = undefined;
    uninstallFakeClock();
  });

  it('says the scale weight with tenths in the app language', async () => {
    create();

    component.attachToTextToSpeechChange();
    await advance(500);
    scale.weigh(18.04);
    await advance(500);

    expect(said()).toEqual(['18,3', '18']);
  });

  it('says the weight that counts for the brew while it runs, not another one the scale shows', async () => {
    create();
    void component.timerStarted('button');
    hand.run.clock.start();
    await advance(500);
    expect(said()).withContext('before the first one').toEqual([]);

    brew(31.46);
    scale.weigh(60.24);
    await advance(500);

    expect(said()).toEqual(['31,5']);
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
    hand.run.clock.start();
    hand.run.clock.pause();

    component.attachToTextToSpeechChange();
    await advance(5000);

    expect(textToSpeech.speak.calls.count()).toBe(0);
  });

  it('goes on through the brew start, saying the brew weight with tenths too', async () => {
    create();
    component.attachToTextToSpeechChange();
    await advance(500);

    void component.timerStarted('button');
    hand.run.clock.start();
    brew(31.46);
    await advance(1000);

    expect(said()).toEqual(['18,3', '31,5', '31,5']);
  });

  it('is silent while paused and says the brew weight again on resume', async () => {
    create();
    void component.timerStarted('button');
    hand.run.clock.start();
    brew(31.46);
    await advance(500);

    hand.run.clock.pause();
    void component.timerPaused('button');
    await advance(1000);
    void component.timerResumed('button');
    hand.run.clock.resume();
    await advance(500);

    expect(said()).toEqual(['31,5', '31,5']);
  });

  it('says the weight again when the scale button resumes a paused brew', async () => {
    create();
    void component.timerStarted('button');
    hand.run.clock.start();
    brew(31.46);
    await advance(500);

    hand.run.clock.pause();
    void component.timerPaused('button');
    await advance(1000);
    // The scale button only restarts the timer; timerResumed is not called.
    hand.run.clock.resume();
    brew(40.02);
    await advance(500);

    expect(said()).toEqual(['31,5', '40']);
  });

  it('starts again after a reset', async () => {
    create();
    void component.timerStarted('button');
    hand.run.clock.start();
    hand.run.clock.pause();
    await advance(500);
    textToSpeech.speak.calls.reset();

    void component.timerReset();
    hand.run.clock.reset();
    await advance(200);
    scale.weigh(18.26);
    await advance(500);

    expect(said()).toEqual(['18,3']);
  });

  it('ends with the component, which no start brings back', async () => {
    create();
    component.attachToTextToSpeechChange();

    component.ngOnDestroy();
    void component.timerStarted('button');
    await advance(5000);

    expect(textToSpeech.speak.calls.count()).toBe(0);
  });
});

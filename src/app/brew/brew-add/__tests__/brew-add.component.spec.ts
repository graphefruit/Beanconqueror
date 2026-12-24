import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import { BrewAddComponent } from '../brew-add.component';

describe('BrewAddComponent VoiceOver Magic Tap', () => {
  let component: BrewAddComponent;
  let timer: jasmine.SpyObj<any>;
  let brewing: jasmine.SpyObj<any>;
  let modal: HTMLElement;
  let textToSpeech: jasmine.SpyObj<any>;
  let scale: ReturnType<typeof linkScale>;
  /** Grams that the brew has taken over. */
  let taken: number | undefined;
  let awaitsShot: boolean;

  beforeEach(() => {
    const element = document.createElement('brew-add');
    modal = document.createElement('ion-modal');
    modal.appendChild(element);
    timer = jasmine.createSpyObj('timer', [
      'isTimerRunning',
      'getSeconds',
      'resetWithoutEmit',
      'pauseTimer',
      'status',
    ]);
    timer.status.and.returnValue({ started: false });
    timer.isTimerRunning.and.returnValue(false);
    timer.getSeconds.and.returnValue(0);
    brewing = jasmine.createSpyObj('brewing', [
      'barButtons',
      'barPressed',
      'timerReset',
      'timerStartPressed',
    ]);
    brewing.timer = timer;
    brewing.barButtons.and.returnValue({ main: 'start' });
    awaitsShot = false;
    scale = linkScale(null);
    taken = undefined;
    brewing.brewBrewingGraphEl = {
      awaitsShot: () => awaitsShot,
      flow_profile_raw: { weight: [], pressureFlow: [], temperatureFlow: [] },
      weighedByScale: () => scale.link.weighs(),
      weightOfBrew: () => taken,
    };
    brewing.timerReset.and.resolveTo();
    brewing.timerStartPressed.and.callFake(() => {
      timer.isTimerRunning.and.returnValue(true);
      return Promise.resolve();
    });
    textToSpeech = jasmine.createSpyObj('textToSpeech', ['speakInFull']);
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      magicTapActive: true,
      magicTapBusy: false,
      elementRef: { nativeElement: element },
      modalController: { getTop: () => Promise.resolve(modal) },
      brewBrewing: brewing,
      textToSpeech,
      translate: {
        instant: (key: string, params?: Record<string, string>) =>
          [key, ...Object.values(params ?? {})].join(' '),
      },
      settings: { language: 'de', text_to_speech_whole_grams: false },
    });
  });

  /** A scale is connected that shows 99 g, but only `grams` count for the brew. */
  function weigh(grams?: number): void {
    const connected = new SayingScale();
    connected.weigh(99);
    scale.connect(connected);
    taken = grams;
  }

  it('uses the normal start path for a zero-time timer', async () => {
    await component.handleVoiceOverMagicTap();

    expect(brewing.timerStartPressed).toHaveBeenCalledOnceWith('button');
    expect(timer.resetWithoutEmit).not.toHaveBeenCalled();
    expect(brewing.timerReset).not.toHaveBeenCalled();
  });

  it('is "Start now" in the wait for the first weight, as the main button is', async () => {
    brewing.barButtons.and.returnValue({ main: 'startNow' });

    await component.handleVoiceOverMagicTap();

    expect(brewing.timerStartPressed).toHaveBeenCalledOnceWith('startNow');
  });

  it('leaves a time the timer shows to the start, as the bar does', async () => {
    timer.getSeconds.and.returnValue(42);

    await component.handleVoiceOverMagicTap();

    expect(timer.resetWithoutEmit).not.toHaveBeenCalled();
    expect(brewing.timerReset).not.toHaveBeenCalled();
    expect(brewing.timerStartPressed).toHaveBeenCalledOnceWith('button');
    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED',
    );
  });

  it('leaves it to the wait for the machine to say what to do there', async () => {
    brewing.timerStartPressed.and.callFake(() => {
      timer.isTimerRunning.and.returnValue(true);
      awaitsShot = true;
      return Promise.resolve();
    });

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('stops waiting for the machine as the bar does, without an end of the brew', async () => {
    timer.isTimerRunning.and.returnValue(true);
    awaitsShot = true;

    await component.handleVoiceOverMagicTap();

    expect(brewing.barPressed).toHaveBeenCalledOnceWith('stopWaiting');
    expect(timer.pauseTimer).not.toHaveBeenCalled();
    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('stops a running timer and says when', async () => {
    timer.isTimerRunning.and.returnValue(true);
    timer.getSeconds.and.returnValue(42);

    await component.handleVoiceOverMagicTap();

    expect(timer.pauseTimer).toHaveBeenCalledOnceWith('button');
    expect(timer.resetWithoutEmit).not.toHaveBeenCalled();
    expect(brewing.timerStartPressed).not.toHaveBeenCalled();
    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED 0:42',
    );
  });

  it('says the weight with tenths when a scale is connected', async () => {
    timer.isTimerRunning.and.returnValue(true);
    timer.getSeconds.and.returnValue(42);
    weigh(18.34);

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED_WITH_WEIGHT 0:42 18,3',
    );
  });

  it('says the time alone when the brew has no weight yet', async () => {
    timer.isTimerRunning.and.returnValue(true);
    weigh();

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED 0:00',
    );
  });

  it('says whole grams at the stop when they are chosen', async () => {
    timer.isTimerRunning.and.returnValue(true);
    timer.getSeconds.and.returnValue(42);
    weigh(36.6);
    component.settings.text_to_speech_whole_grams = true;

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED_WITH_WEIGHT 0:42 37',
    );
  });

  it('says that the brew started', async () => {
    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED',
    );
  });

  for (const unsaved of ['time', 'graph'] as const) {
    it(`leaves a finished brew alone and says to reset it first (${unsaved})`, async () => {
      timer.getSeconds.and.returnValue(42);
      if (unsaved === 'time') {
        timer.status.and.returnValue({ started: true });
      } else {
        brewing.brewBrewingGraphEl.flow_profile_raw.weight = [{}, {}];
      }

      await component.handleVoiceOverMagicTap();

      expect(timer.resetWithoutEmit).not.toHaveBeenCalled();
      expect(brewing.timerReset).not.toHaveBeenCalled();
      expect(brewing.timerStartPressed).not.toHaveBeenCalled();
      expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
        'TEXT_TO_SPEECH.MAGIC_TAP_RESET_FIRST 0:42',
      );
    });
  }

  it('says nothing when the timer did not start', async () => {
    brewing.timerStartPressed.and.resolveTo();

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('ignores repeated gestures while a start is pending', async () => {
    await Promise.all([
      component.handleVoiceOverMagicTap(),
      component.handleVoiceOverMagicTap(),
    ]);

    expect(brewing.timerStartPressed).toHaveBeenCalledTimes(1);
  });

  it('does not start behind another modal', async () => {
    modal.replaceChildren(document.createElement('div'));

    await component.handleVoiceOverMagicTap();

    expect(brewing.timerStartPressed).not.toHaveBeenCalled();
  });

  it('does not start behind an alert', async () => {
    const alert = document.createElement('div');
    spyOn(document, 'querySelectorAll').and.returnValue([alert] as any);

    await component.handleVoiceOverMagicTap();

    expect(brewing.timerStartPressed).not.toHaveBeenCalled();
  });

  it('does not start after leaving the brew-add view', async () => {
    const action = component.handleVoiceOverMagicTap();
    Object.assign(component, { magicTapActive: false });
    await action;

    expect(brewing.timerStartPressed).not.toHaveBeenCalled();
  });

  it('releases the busy guard when starting fails', async () => {
    const error = new Error('start failed');
    brewing.timerStartPressed.and.rejectWith(error);
    await expectAsync(component.handleVoiceOverMagicTap()).toBeRejectedWith(
      error,
    );
    brewing.timerStartPressed.and.resolveTo();

    await component.handleVoiceOverMagicTap();

    expect(brewing.timerStartPressed).toHaveBeenCalledTimes(2);
  });
});

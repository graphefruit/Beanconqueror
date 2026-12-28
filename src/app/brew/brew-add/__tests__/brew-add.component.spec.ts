import {
  linkScale,
  SayingScale,
} from '../../../../brew-session/__tests__/linked-scale';
import type {
  BrewAction,
  BrewState,
} from '../../../../brew-session/brew-session';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewAddComponent } from '../brew-add.component';

describe('BrewAddComponent VoiceOver Magic Tap', () => {
  let component: BrewAddComponent;
  /** What the clock of the brew shows. */
  let clock: { running: boolean; started: boolean; seconds: number };
  let phase: BrewState['phase'];
  let offered: readonly BrewAction[];
  let brewing: jasmine.SpyObj<any>;
  let modal: HTMLElement;
  let textToSpeech: jasmine.SpyObj<any>;
  let scale: ReturnType<typeof linkScale>;
  /** Grams that the brew has taken over. */
  let taken: number | undefined;
  let awaitsShot: boolean;
  /** The brew that stands there has stopped, though its clock may not know it. */
  let isOver: boolean;

  beforeEach(() => {
    const element = document.createElement('brew-add');
    modal = document.createElement('ion-modal');
    modal.appendChild(element);
    clock = { running: false, started: false, seconds: 0 };
    phase = 'before';
    offered = ['start', 'reset'];
    brewing = jasmine.createSpyObj('brewing', ['barPressed', 'press']);
    brewing.timer = {};
    // What it asks for goes on to press().
    brewing.pressStart = (onStart?: () => void) =>
      BrewBrewingComponent.prototype.pressStart.call(brewing, onStart);
    brewing.isOver = () => isOver;
    brewing.session = () => ({
      clock: { status: () => clock, seconds: () => clock.seconds },
      offers: () => new Set(offered),
      progress: { awaitsShot: () => awaitsShot },
      state: () => ({ phase }),
      readings: { latest: () => ({ counted: taken }) },
    });
    awaitsShot = false;
    isOver = false;
    scale = linkScale(null);
    taken = undefined;
    brewing.brewBrewingGraphEl = {
      flow_profile_raw: { weight: [], pressureFlow: [], temperatureFlow: [] },
      weighedByScale: () => scale.link.weighs(),
    };
    // The brew begins with it.
    brewing.press.and.callFake((_action: BrewAction, onStart?: () => void) =>
      onStart?.(),
    );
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

  it('asks for the start as the bar does', async () => {
    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledOnceWith(
      'start',
      jasmine.any(Function),
    );
  });

  it('is "Start now" in the wait for the first weight, as the main button is', async () => {
    phase = 'waiting';
    offered = ['startNow', 'stopWaiting', 'reset'];

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledOnceWith(
      'startNow',
      jasmine.any(Function),
    );
  });

  it('leaves a time the timer shows to the start, as the bar does', async () => {
    clock.seconds = 42;

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledOnceWith(
      'start',
      jasmine.any(Function),
    );
    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED',
    );
  });

  it('waits for the machine where the bar offers that, which says itself what to do there', async () => {
    offered = ['waitForMachine', 'reset'];
    brewing.press.and.stub();

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledOnceWith(
      'waitForMachine',
      jasmine.any(Function),
    );
    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('leaves a start alone that gets ready', async () => {
    phase = 'starting';
    offered = ['stopWaiting', 'reset'];

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).not.toHaveBeenCalled();
    expect(brewing.barPressed).not.toHaveBeenCalled();
  });

  it('stops waiting for the machine as the bar does, without an end of the brew', async () => {
    clock.running = true;
    awaitsShot = true;

    await component.handleVoiceOverMagicTap();

    expect(brewing.barPressed).toHaveBeenCalledOnceWith('stopWaiting');
    expect(brewing.press).not.toHaveBeenCalled();
    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('stops a running timer and says when', async () => {
    clock.running = true;
    clock.seconds = 42;

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledOnceWith('finish');
    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED 0:42',
    );
  });

  it('says the weight with tenths when a scale is connected', async () => {
    clock.running = true;
    clock.seconds = 42;
    weigh(18.34);

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED_WITH_WEIGHT 0:42 18,3',
    );
  });

  it('says the time alone when the brew has no weight yet', async () => {
    clock.running = true;
    weigh();

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
      'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED 0:00',
    );
  });

  it('says whole grams at the stop when they are chosen', async () => {
    clock.running = true;
    clock.seconds = 42;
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

  for (const unsaved of ['time', 'graph', 'shot that is back'] as const) {
    it(`leaves a finished brew alone and says to reset it first (${unsaved})`, async () => {
      clock.seconds = 42;
      if (unsaved === 'time') {
        clock.started = true;
      } else if (unsaved === 'shot that is back') {
        isOver = true;
      } else {
        brewing.brewBrewingGraphEl.flow_profile_raw.weight = [{}, {}];
      }

      await component.handleVoiceOverMagicTap();

      expect(brewing.press).not.toHaveBeenCalled();
      expect(textToSpeech.speakInFull).toHaveBeenCalledOnceWith(
        'TEXT_TO_SPEECH.MAGIC_TAP_RESET_FIRST 0:42',
      );
    });
  }

  it('says nothing as long as the brew does not begin', async () => {
    brewing.press.and.stub();

    await component.handleVoiceOverMagicTap();

    expect(textToSpeech.speakInFull).not.toHaveBeenCalled();
  });

  it('ignores repeated gestures while a start is pending', async () => {
    await Promise.all([
      component.handleVoiceOverMagicTap(),
      component.handleVoiceOverMagicTap(),
    ]);

    expect(brewing.press).toHaveBeenCalledTimes(1);
  });

  it('does not start behind another modal', async () => {
    modal.replaceChildren(document.createElement('div'));

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).not.toHaveBeenCalled();
  });

  it('does not start behind an alert', async () => {
    const alert = document.createElement('div');
    spyOn(document, 'querySelectorAll').and.returnValue([alert] as any);

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).not.toHaveBeenCalled();
  });

  it('does not start after leaving the brew-add view', async () => {
    const action = component.handleVoiceOverMagicTap();
    Object.assign(component, { magicTapActive: false });
    await action;

    expect(brewing.press).not.toHaveBeenCalled();
  });

  it('releases the busy guard when starting fails', async () => {
    const error = new Error('start failed');
    brewing.press.and.throwError(error);
    await expectAsync(component.handleVoiceOverMagicTap()).toBeRejectedWith(
      error,
    );
    brewing.press.and.stub();

    await component.handleVoiceOverMagicTap();

    expect(brewing.press).toHaveBeenCalledTimes(2);
  });
});

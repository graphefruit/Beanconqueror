import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import { SessionByHand } from '../../../brew-session/__tests__/session-by-hand';
import {
  BARISTA_SERIES,
  BREW_FORM,
  type BrewMode,
} from '../../../brew-session/brew-modes';
import type { BrewEvent } from '../../../brew-session/brew-session';
import type { FormerFormOptions } from '../../../brew-session/former-form';
import { DEVICE_SILENCE_MS } from '../../../brew-session/rules/deviceSilenceHint';
import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  SCREEN_READER,
  ScreenReaderSource,
} from '../../../services/a11y/screen-reader-state.service';
import { HapticService } from '../../../services/hapticService/haptic.service';
import {
  NATIVE_SPEECH,
  NativeSpeech,
  TextToSpeechService,
} from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import { BrewFeedback } from '../brew-feedback';

describe('BrewFeedback', () => {
  const settings = signal(new Settings());
  let announce: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let vibrate: jasmine.Spy;
  let warn: jasmine.Spy;

  beforeEach(() => {
    announce = jasmine.createSpy('announce');
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage');
    vibrate = jasmine.createSpy('vibrate');
    warn = jasmine.createSpy('warn');
    settings.set(
      Object.assign(new Settings(), {
        text_to_speech_active: true,
        text_to_speech_whole_grams: false,
        language: 'de',
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings } },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UILog, useValue: { warn } },
        { provide: Announcer, useValue: { announce } },
        { provide: HapticService, useValue: { vibrate } },
        {
          provide: Platform,
          useValue: { is: () => false, platforms: () => ['android'] },
        },
      ],
    });
  });

  describe('of a brew', () => {
    let hand: SessionByHand;

    useFakeClock();
    beforeEach(() => {
      TestBed.overrideProvider(TextToSpeechService, {
        useValue: jasmine.createSpyObj('TextToSpeechService', ['end']),
      });
    });
    afterEach(async () => {
      hand.run.dispose();
      await advance();
    });

    function follow(
      different: Partial<Settings> = {},
      mode: BrewMode = BREW_FORM,
      cover?: FormerFormOptions['cover'],
    ): void {
      settings.set(Object.assign(new Settings(), different));
      hand = new SessionByHand({
        mode,
        settings: {
          bluetooth_command_delay: 0,
          bluetooth_scale_listening_threshold_active: true,
          bluetooth_scale_listening_threshold_start: 1,
        },
        cover,
      });
      TestBed.inject(BrewFeedback).follow(hand.run, mode);
    }
    const tell = (event: BrewEvent) => hand.run.progress.tell(event);

    const FELT = {
      haptic_feedback_active: true,
      haptic_feedback_brew_started: true,
      haptic_feedback_brew_stopped: true,
      haptic_feedback_tare: true,
    };

    it('is felt at its start and its end and as the app tares, but not in the wait', () => {
      follow(FELT);
      hand.run.progress.waits('machine');
      expect(vibrate).not.toHaveBeenCalled();
      hand.run.progress.begins();
      expect(vibrate).toHaveBeenCalledTimes(1);
      hand.run.progress.stops();
      expect(vibrate).toHaveBeenCalledTimes(2);
      tell({ kind: 'tared', by: 'app' });
      expect(vibrate).toHaveBeenCalledTimes(3);
      tell({ kind: 'tared', by: 'scale' });
      expect(vibrate).toHaveBeenCalledTimes(3);
    });

    it('is felt at its end alone in a series', () => {
      follow(FELT, BARISTA_SERIES);
      hand.run.progress.begins('machine');
      expect(vibrate).not.toHaveBeenCalled();
      hand.run.progress.stops();
      expect(vibrate).toHaveBeenCalledTimes(1);
    });

    it('says why its start is refused', () => {
      follow();
      tell({ kind: 'startRefused', why: 'lockedByDevice' });
      tell({ kind: 'startRefused', why: 'lockedByMachine' });
      expect(showMessage.calls.allArgs().map(([key]) => key as string)).toEqual(
        [
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
        ],
      );
    });

    it('says what to do in the wait for its machine, and what that has to say', () => {
      follow();
      hand.run.progress.waits('machine');
      tell({ kind: 'notice', key: 'in short', tone: 'toast' });
      tell({ kind: 'notice', key: 'at length', tone: 'dialog' });
      expect(showInfoToast.calls.allArgs()).toEqual([
        ['BREW_BAR.WAITING'],
        ['in short'],
      ]);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'at length',
        undefined,
        undefined,
        true,
      );
    });

    it('says a first drip that the scale has found, and none that somebody has tapped', () => {
      follow();
      const at = { seconds: 6, milliseconds: 0 };
      tell({ kind: 'marked', mark: 'firstDrip', at, by: 'user' });
      expect(announce).not.toHaveBeenCalled();
      tell({ kind: 'marked', mark: 'firstDrip', at, by: 'scale' });
      expect(announce).toHaveBeenCalledOnceWith('LIVE.FIRST_DRIP');
    });

    it('says once that the first weight is waited for, as the scale is ready for it', async () => {
      follow();
      hand.connect(new RecordedScale());
      void hand.run.waitForScale();
      void hand.run.waitForScale();
      TestBed.tick();
      expect(showInfoToast).not.toHaveBeenCalled();

      await advance(1000);
      TestBed.tick();
      TestBed.tick();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'SMART_SCALE_LISTENING_STARTED',
      );
    });

    it('does not say so where the wait was given up by then', async () => {
      follow();
      hand.connect(new RecordedScale());
      void hand.run.waitForScale();
      hand.run.stopWaiting();
      await advance(1000);
      TestBed.tick();
      expect(showInfoToast).not.toHaveBeenCalled();
    });

    it('says nothing of a wait that has failed, which is over then', async () => {
      follow({}, BREW_FORM, () => Promise.reject(new Error('no message')));
      hand.connect(new RecordedScale());
      hand.run.press('waitForScale');
      await advance(1000);
      TestBed.tick();
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(hand.run.state()).toEqual({ phase: 'before' });
      expect(hand.happened).toContain('Brew - Wait for the scale failed');
    });

    it('says that its scale sends nothing, and notes the name of that for the log', async () => {
      follow();
      hand.connect(new RecordedScale('LUNAR-123'));
      hand.run.parts.readingPath.showScale();
      await advance(DEVICE_SILENCE_MS);

      expect(announce).toHaveBeenCalledOnceWith(
        'DEVICE_SILENCE_HINT.SCALE',
        'polite',
        'device-silence-scale',
      );
      expect(warn.calls.mostRecent().args[0]).toContain('LUNAR-123');
    });

    it('is told of no more once it is left', () => {
      follow(FELT);
      hand.run.dispose();
      hand.run.progress.begins('button');
      TestBed.tick();
      expect(vibrate).not.toHaveBeenCalled();
    });
  });

  describe('says a weight that goes from the scale into a field', () => {
    let speech: jasmine.SpyObj<TextToSpeechService>;

    beforeEach(() => {
      speech = jasmine.createSpyObj('TextToSpeechService', ['speakInFull']);
      TestBed.overrideProvider(TextToSpeechService, { useValue: speech });
    });

    const said = (grams: number, into?: string) => {
      TestBed.inject(BrewFeedback).weightTaken(grams, into);
      return speech.speakInFull.calls.allArgs().flat();
    };
    const set = (different: Partial<Settings>) =>
      settings.update((before) =>
        Object.assign(new Settings(), before, different),
      );

    it('with tenths and the decimal comma of German', () => {
      expect(said(18.27)).toEqual(['BREW_FLOW_WEIGHT 18,3']);
    });

    it('with a decimal point in English', () => {
      set({ language: 'en' });
      expect(said(18.3)).toEqual(['BREW_FLOW_WEIGHT 18.3']);
    });

    it('in whole grams when they are chosen', () => {
      set({ text_to_speech_whole_grams: true });
      expect(said(18.27)).toEqual(['BREW_FLOW_WEIGHT 18']);
    });

    it('with the name of its field', () => {
      expect(said(9, 'Kenya:')).toEqual(['Kenya: 9']);
    });

    it('not while the voice is off', () => {
      set({ text_to_speech_active: false });
      expect(said(18.27)).toEqual([]);
    });
  });

  describe('with the voice of the phone', () => {
    useFakeClock();

    it('says the taken weight after the live weight still said, without stopping the voice', async () => {
      const native = jasmine.createSpyObj<NativeSpeech>('TextToSpeech', [
        'speak',
        'stop',
        'isLanguageSupported',
      ]);
      native.speak.and.callFake(
        () => new Promise<void>((done) => setTimeout(done, 1000)),
      );
      native.stop.and.resolveTo();
      native.isLanguageSupported.and.resolveTo({ supported: true });
      const screenReader = jasmine.createSpyObj<ScreenReaderSource>(
        'ScreenReader',
        ['speak', 'isEnabled', 'addListener'],
      );
      screenReader.isEnabled.and.resolveTo({ value: false });
      screenReader.addListener.and.resolveTo({
        remove: () => Promise.resolve(),
      });
      spyOn(UISettingsStorage, 'getInstance').and.returnValue({
        getSettings: () => new Settings(),
      } as UISettingsStorage);
      TestBed.configureTestingModule({
        providers: [
          { provide: NATIVE_SPEECH, useValue: native },
          { provide: SCREEN_READER, useValue: screenReader },
          {
            provide: Platform,
            useValue: {
              is: (name: string) => name === 'android',
              resume: new Subject<void>(),
            },
          },
        ],
      });
      const speech = TestBed.inject(TextToSpeechService);
      await advance();

      // The live weight before the brew is still said when the button is pressed.
      speech.speak('18,3');
      await advance(200);
      TestBed.inject(BrewFeedback).weightTaken(18.27);
      speech.speak('18,3');
      await advance(3000);

      expect(native.stop).not.toHaveBeenCalled();
      expect(native.speak.calls.allArgs().map(([o]) => o.text)).toEqual([
        '18,3',
        'BREW_FLOW_WEIGHT 18,3',
      ]);
    });
  });
});

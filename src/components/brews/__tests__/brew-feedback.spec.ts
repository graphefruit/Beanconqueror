import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  SCREEN_READER,
  ScreenReaderSource,
} from '../../../services/a11y/screen-reader-state.service';
import {
  NATIVE_SPEECH,
  NativeSpeech,
  TextToSpeechService,
} from '../../../services/textToSpeech/text-to-speech.service';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import { BrewFeedback } from '../brew-feedback';

describe('BrewFeedback', () => {
  const settings = signal(new Settings());

  beforeEach(() => {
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
      ],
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
          { provide: Announcer, useValue: { announce: () => true } },
          { provide: UILog, useValue: { warn: () => undefined } },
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

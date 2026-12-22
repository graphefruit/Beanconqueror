import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { QueueStrategy } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';
import { StateChangeListener } from '@capacitor/screen-reader';
import { Subject } from 'rxjs';

import { Settings } from '../../../classes/settings/settings';
import {
  advance,
  drainMicrotasks,
  flushTimers,
  useFakeClock,
} from '../../../test-utils/fake-clock';
import { Announcer } from '../../a11y/announcer.service';
import {
  SCREEN_READER,
  ScreenReaderSource,
} from '../../a11y/screen-reader-state.service';
import { UILog } from '../../uiLog';
import { UISettingsStorage } from '../../uiSettingsStorage';
import {
  NATIVE_SPEECH,
  nativeSpeakingLimitMs,
  NativeSpeech,
  screenReaderSpeakingMs,
  TextToSpeechService,
} from '../text-to-speech.service';

describe('TextToSpeechService', () => {
  let stateChange: StateChangeListener | undefined;
  let screenReader: jasmine.SpyObj<ScreenReaderSource>;
  let native: jasmine.SpyObj<NativeSpeech>;
  let announcer: jasmine.SpyObj<Announcer>;
  let uiLog: jasmine.SpyObj<UILog>;
  let speakSynthesis: jasmine.Spy;
  let cancelSynthesis: jasmine.Spy;
  let settings: Settings;

  useFakeClock();

  interface Setup {
    screenReaderOn?: boolean;
    platform?: string;
    /** Whether the app runs natively, with the speech plugin. */
    nativeApp?: boolean;
    languageSupported?: () => Promise<{ supported: boolean }>;
    nativeSpeak?: () => Promise<void>;
    /** Announces through the app's real live region into this CDK announcer. */
    liveAnnouncer?: LiveAnnouncer;
  }

  async function create({
    screenReaderOn = false,
    platform = 'ios',
    nativeApp = true,
    languageSupported = () => Promise.resolve({ supported: true }),
    nativeSpeak = () => Promise.resolve(),
    liveAnnouncer,
  }: Setup = {}): Promise<TextToSpeechService> {
    stateChange = undefined;
    screenReader = jasmine.createSpyObj<ScreenReaderSource>('ScreenReader', [
      'speak',
      'isEnabled',
      'addListener',
    ]);
    screenReader.isEnabled.and.resolveTo({ value: screenReaderOn });
    screenReader.speak.and.resolveTo();
    screenReader.addListener.and.callFake(
      (_event: string, listener: StateChangeListener) => {
        stateChange = listener;
        return Promise.resolve({ remove: () => Promise.resolve() });
      },
    );
    native = jasmine.createSpyObj<NativeSpeech>('TextToSpeech', [
      'speak',
      'stop',
      'isLanguageSupported',
    ]);
    native.speak.and.callFake(nativeSpeak);
    native.stop.and.resolveTo();
    native.isLanguageSupported.and.callFake(languageSupported);
    announcer = jasmine.createSpyObj<Announcer>('Announcer', ['announce']);
    uiLog = jasmine.createSpyObj<UILog>('UILog', ['warn', 'error']);
    settings = new Settings();
    settings.text_to_speech_rate = 1.5;
    settings.text_to_speech_pitch = 1.5;
    settings.language = 'de';
    spyOn(UISettingsStorage, 'getInstance').and.returnValue({
      getSettings: () => settings,
    } as UISettingsStorage);
    speakSynthesis = spyOn(window.speechSynthesis, 'speak');
    cancelSynthesis = spyOn(window.speechSynthesis, 'cancel');
    TestBed.configureTestingModule({
      providers: [
        { provide: SCREEN_READER, useValue: screenReader },
        { provide: NATIVE_SPEECH, useValue: nativeApp ? native : null },
        liveAnnouncer
          ? { provide: LiveAnnouncer, useValue: liveAnnouncer }
          : { provide: Announcer, useValue: announcer },
        { provide: UILog, useValue: uiLog },
        {
          provide: Platform,
          useValue: {
            is: (name: string) => name === platform,
            resume: new Subject<void>(),
          },
        },
      ],
    });
    const service = TestBed.inject(TextToSpeechService);
    await drainMicrotasks();
    return service;
  }

  function spokenNatively(): string[] {
    return native.speak.calls.allArgs().map(([options]) => options.text);
  }

  function spokenBySynthesis(): SpeechSynthesisUtterance[] {
    return speakSynthesis.calls
      .allArgs()
      .map(([utterance]) => utterance as SpeechSynthesisUtterance);
  }

  describe('values coming faster than the voice speaks them', () => {
    /** Like the plugin: a value is done once it has been said, here after 1 s. */
    const slowVoice = () => new Promise<void>((done) => setTimeout(done, 1000));

    for (const platform of ['ios', 'android']) {
      it(`says each value in full, then the newest one, on ${platform}`, async () => {
        const service = await create({ platform, nativeSpeak: slowVoice });
        for (const value of ['182.5', '28', '1072', '1.2', '0.1', '203.5']) {
          service.speak(value);
          await advance(250);
        }
        await advance(5000);

        // 182.5 is done after 1 s, when 1.2 is the newest; then 203.5.
        expect(spokenNatively()).toEqual(['182.5', '1.2', '203.5']);
      });
    }

    it('keeps the order when the voice of the language is slow to answer', async () => {
      const service = await create({
        nativeSpeak: slowVoice,
        languageSupported: () =>
          new Promise((done) =>
            setTimeout(() => done({ supported: true }), 900),
          ),
      });
      for (const value of ['182.5', '28', '0.1', '203.5']) {
        service.speak(value);
        await advance(250);
      }
      await advance(5000);

      expect(spokenNatively()).toEqual(['182.5', '203.5']);
    });

    it('does not repeat an unchanged value', async () => {
      const service = await create({ nativeSpeak: slowVoice });
      service.speak('18');
      await advance(1100);
      service.speak('18');
      await advance(1100);
      service.speak('19');
      await advance(1100);

      expect(spokenNatively()).toEqual(['18', '19']);
    });

    it('says the time in full before the next weight', async () => {
      const service = await create({ nativeSpeak: slowVoice });
      service.speak('20');
      await advance(100);
      service.speakInFull('Time 5');
      service.speak('21');
      await advance(5000);

      expect(spokenNatively()).toEqual(['20', 'Time 5', '21']);
    });

    it('says only the newest time and weight once the voice is free, taking turns', async () => {
      const service = await create({ nativeSpeak: slowVoice });
      service.speakTime('Time 1');
      for (const time of ['1.25', '1.5', '1.75']) {
        await advance(250);
        service.speakTime(`Time ${time}`);
        service.speak(time);
      }
      service.speakInFull('Brew started');
      await advance(5000);

      expect(spokenNatively()).toEqual([
        'Time 1',
        '1.75',
        'Time 1.75',
        'Brew started',
      ]);
    });

    it('says every test number in order', async () => {
      const service = await create({ nativeSpeak: slowVoice });
      service.speakInFull('182.5', '28', '0.1');
      await advance(5000);

      expect(spokenNatively()).toEqual(['182.5', '28', '0.1']);
    });

    it('speaks on when the plugin never says it is done', async () => {
      const service = await create({
        nativeSpeak: () => new Promise<void>(() => undefined),
      });
      service.speak('18');
      await advance(100);
      service.speak('19');
      await advance(nativeSpeakingLimitMs('18', 1.5) - 101);

      expect(spokenNatively()).toEqual(['18']);

      await advance(1);
      expect(spokenNatively()).toEqual(['18', '19']);
      expect(uiLog.warn.calls.count()).toBe(1);
      await advance(nativeSpeakingLimitMs('19', 1.5));
    });
  });

  describe('time and weight both due every quarter second', () => {
    interface Utterance {
      text: string;
      at: number;
    }

    /** How long a voice takes to say a value, about a second for a time. */
    const speakingMs = (text: string) => 300 + 90 * text.length;

    /** The utterances a later one cut off before they were said in full. */
    function cutOff(utterances: Utterance[]): string[] {
      return utterances
        .filter(
          ({ text, at }, i) =>
            i + 1 < utterances.length &&
            utterances[i + 1].at - at < speakingMs(text),
        )
        .map(({ text }) => text);
    }

    /** What started within the first `ms` of the brew. */
    function startedWithin(utterances: Utterance[], start: number, ms: number) {
      return utterances
        .filter(({ at }) => at - start <= ms)
        .map(({ text }) => text);
    }

    /** The timer and the scale report a new value every 0.25 s for 6 s. */
    async function brew(service: TextToSpeechService): Promise<number> {
      const start = Date.now();
      for (let ms = 250; ms <= 6000; ms += 250) {
        service.speakTime(`Time ${ms / 1000}`);
        service.speak(String(18 + ms / 1000));
        await advance(250);
      }
      await advance(10_000);
      return start;
    }

    const texts = (utterances: Utterance[]) => utterances.map((u) => u.text);
    const times = (said: string[]) => said.filter((t) => t.startsWith('Time'));
    const weights = (said: string[]) =>
      said.filter((t) => !t.startsWith('Time'));

    it('lets VoiceOver say both in full, taking turns', async () => {
      const service = await create({ screenReaderOn: true });
      const utterances: Utterance[] = [];
      // VoiceOver cuts off what it says for every new announcement.
      screenReader.speak.and.callFake(({ value }) => {
        utterances.push({ text: value, at: Date.now() });
        return Promise.resolve();
      });

      const start = await brew(service);

      expect(cutOff(utterances)).toEqual([]);
      const early = startedWithin(utterances, start, 3000);
      expect(times(early).length).toBeGreaterThan(0);
      expect(weights(early).length).toBeGreaterThan(0);
      expect(times(texts(utterances)).length).toBeGreaterThan(1);
      expect(weights(texts(utterances)).length).toBeGreaterThan(1);
    });

    it('lets TalkBack say both in full from the live region, taking turns', async () => {
      const utterances: Utterance[] = [];
      // The CDK writes the message 100 ms after it is handed over; TalkBack
      // cuts off what it says for every assertive message written.
      const liveAnnouncer = {
        announce: (message: string) =>
          new Promise<void>((done) =>
            setTimeout(() => {
              utterances.push({ text: message, at: Date.now() });
              done();
            }, 100),
          ),
      } as unknown as LiveAnnouncer;
      const service = await create({
        screenReaderOn: true,
        platform: 'android',
        liveAnnouncer,
      });

      const start = await brew(service);

      expect(cutOff(utterances)).toEqual([]);
      const early = startedWithin(utterances, start, 3000);
      expect(times(early).length).toBeGreaterThan(0);
      expect(weights(early).length).toBeGreaterThan(0);
      expect(times(texts(utterances)).length).toBeGreaterThan(1);
      expect(weights(texts(utterances)).length).toBeGreaterThan(1);
    });

    it('lets its own voice say both, taking turns', async () => {
      const utterances: Utterance[] = [];
      const service = await create();
      // Its own voice says a value to its end before it takes the next.
      native.speak.and.callFake(({ text }) => {
        utterances.push({ text, at: Date.now() });
        return new Promise<void>((done) => setTimeout(done, speakingMs(text)));
      });

      const start = await brew(service);

      expect(cutOff(utterances)).toEqual([]);
      const early = startedWithin(utterances, start, 3000);
      expect(times(early).length).toBeGreaterThan(0);
      expect(weights(early).length).toBeGreaterThan(0);
    });
  });

  it('gives a screen reader at least 1.2 s for a value, longer for a long one', () => {
    expect(screenReaderSpeakingMs('18.5')).toBe(1200);
    expect(screenReaderSpeakingMs('Zeit 5.25')).toBe(1400);
    expect(screenReaderSpeakingMs('Brühbeginn')).toBe(1500);
  });

  it('allows a slow voice longer for a value', () => {
    expect(nativeSpeakingLimitMs('Time 83', 1)).toBe(3700);
    expect(nativeSpeakingLimitMs('Time 83', 0.1)).toBe(10000);
    expect(nativeSpeakingLimitMs('Time 83', 3.5)).toBe(3700);
  });

  describe('while no screen reader is on', () => {
    it('speaks natively on iOS in the app language, as loud and fast as before', async () => {
      const service = await create();

      service.speak('18.5');
      await drainMicrotasks();

      expect(native.speak).toHaveBeenCalledOnceWith({
        text: '18.5',
        lang: 'de',
        rate: 3.5,
        pitch: 1.5,
        queueStrategy: QueueStrategy.Flush,
      });
      expect(native.isLanguageSupported).toHaveBeenCalledOnceWith({
        lang: 'de',
      });
      expect(speakSynthesis).not.toHaveBeenCalled();
      expect(screenReader.speak).not.toHaveBeenCalled();
    });

    it('speaks natively on Android with the rate and pitch of the settings', async () => {
      const service = await create({ platform: 'android' });
      settings.language = 'zh_TW';
      settings.text_to_speech_pitch = 3;

      service.speak('18.5');
      await drainMicrotasks();

      expect(native.speak).toHaveBeenCalledOnceWith({
        text: '18.5',
        lang: 'zh-TW',
        rate: 1.5,
        pitch: 2,
        queueStrategy: QueueStrategy.Flush,
      });
      expect(announcer.announce.calls.count()).toBe(0);
    });

    it('speaks as the settings of a backup imported since say', async () => {
      const service = await create({ platform: 'android' });
      // Importing a backup puts another settings instance in place.
      settings = new Settings();
      settings.language = 'it';
      settings.text_to_speech_rate = 0.8;
      settings.text_to_speech_pitch = 0.9;

      service.speak('18.5');
      await drainMicrotasks();

      expect(native.speak).toHaveBeenCalledOnceWith({
        text: '18.5',
        lang: 'it',
        rate: 0.8,
        pitch: 0.9,
        queueStrategy: QueueStrategy.Flush,
      });
    });

    it('asks for the voice of the app language once it is there', async () => {
      const service = await create();

      service.speak('1');
      await drainMicrotasks();
      service.speak('2');
      await drainMicrotasks();

      expect(native.isLanguageSupported).toHaveBeenCalledTimes(1);
      expect(spokenNatively()).toEqual(['1', '2']);
    });

    it('speaks in the system language when the app language has no voice', async () => {
      const service = await create({
        languageSupported: () => Promise.resolve({ supported: false }),
      });

      service.speak('18.5');
      await drainMicrotasks();

      expect(native.speak.calls.mostRecent().args[0].lang).toBe(
        navigator.language,
      );
    });

    it('speaks in the system language when the voices cannot be read', async () => {
      const service = await create({
        languageSupported: () => Promise.reject(new Error('Not ready')),
      });

      service.speak('18.5');
      await drainMicrotasks();

      expect(native.speak.calls.mostRecent().args[0].lang).toBe(
        navigator.language,
      );
    });

    it('stays silent and logs once when the plugin cannot speak', async () => {
      const failure = new Error('This language is not supported.');
      const service = await create({
        nativeSpeak: () => Promise.reject(failure),
      });

      expect(() => {
        service.speak('1');
        service.speak('2');
      }).not.toThrow();
      await drainMicrotasks();

      expect(native.speak).toHaveBeenCalledTimes(2);
      expect(uiLog.warn.calls.allArgs()).toEqual([
        ['Text to speech failed', failure],
      ]);
    });

    it('stops through the plugin and drops a value still waiting', async () => {
      const service = await create();

      service.speak('18.5');
      service.end();
      await drainMicrotasks();

      expect(native.stop).toHaveBeenCalledTimes(1);
      expect(native.speak).not.toHaveBeenCalled();
    });

    it('stops what is spoken before an end announcement', async () => {
      const service = await create();

      service.speak('Brew end', true);
      await drainMicrotasks();

      expect(native.stop).toHaveBeenCalledTimes(1);
      expect(spokenNatively()).toEqual(['Brew end']);
    });

    it('stays silent when stopping fails', async () => {
      const service = await create();
      native.stop.and.rejectWith(new Error('Not yet initialized'));

      expect(() => service.end()).not.toThrow();
      await drainMicrotasks();
    });

    it('falls back to speech synthesis in the browser', async () => {
      const service = await create({ nativeApp: false });

      service.speak('18.5');
      service.end();

      const [utterance] = spokenBySynthesis();
      expect(utterance.text).toBe('18.5');
      expect(utterance.rate).toBe(1.5);
      expect(utterance.pitch).toBe(1.5);
      expect(cancelSynthesis).toHaveBeenCalledTimes(1);
      expect(native.speak).not.toHaveBeenCalled();
    });
  });

  it('lets VoiceOver speak while it is on, in its own voice and rate', async () => {
    const service = await create({ screenReaderOn: true });

    service.speak('18.5');
    service.speak('Brew end', true);
    await drainMicrotasks();

    expect(screenReader.speak.calls.allArgs()).toEqual([
      [{ value: '18.5' }],
      [{ value: 'Brew end' }],
    ]);
    expect(native.speak).not.toHaveBeenCalled();
    expect(announcer.announce.calls.count()).toBe(0);
    await flushTimers();
  });

  it('lets TalkBack read the values from the live region, the latest first', async () => {
    const service = await create({ screenReaderOn: true, platform: 'android' });

    service.speak('18.5');
    await drainMicrotasks();

    expect(announcer.announce.calls.allArgs()).toEqual([
      ['18.5', 'assertive', 'weight'],
    ]);
    expect(screenReader.speak).not.toHaveBeenCalled();
    expect(native.speak).not.toHaveBeenCalled();
    await flushTimers();
  });

  for (const platform of ['ios', 'android']) {
    it(`lets the screen reader finish the time before the next weight on ${platform}`, async () => {
      const service = await create({ screenReaderOn: true, platform });
      const heard = () =>
        platform === 'ios'
          ? screenReader.speak.calls.allArgs().map(([{ value }]) => value)
          : announcer.announce.calls.allArgs().map(([text]) => text);

      service.speakInFull('Time 83');
      service.speak('18.5');
      await advance(screenReaderSpeakingMs('Time 83') - 1);
      service.speak('18.6');

      expect(heard()).toEqual(['Time 83']);
      await advance(1);
      expect(heard()).toEqual(['Time 83', '18.6']);
      await advance(screenReaderSpeakingMs('18.6'));
    });
  }

  it('hands TalkBack only the newest time once it had time for the last', async () => {
    const service = await create({ screenReaderOn: true, platform: 'android' });

    service.speakTime('Time 5');
    service.speakTime('Time 5.25');
    service.speakTime('Time 5.5');
    await drainMicrotasks();

    expect(announcer.announce.calls.allArgs()).toEqual([
      ['Time 5', 'assertive', 'time'],
    ]);
    await advance(screenReaderSpeakingMs('Time 5'));
    expect(announcer.announce.calls.allArgs()).toEqual([
      ['Time 5', 'assertive', 'time'],
      ['Time 5.5', 'assertive', 'time'],
    ]);
    await advance(screenReaderSpeakingMs('Time 5.5'));
  });

  it('speaks the time with its own voice while no screen reader is on', async () => {
    const service = await create();

    service.speakInFull('Time 83');
    service.speak('18.5');
    await drainMicrotasks();

    expect(spokenNatively()).toEqual(['Time 83', '18.5']);
  });

  it('stays silent when VoiceOver cannot speak', async () => {
    const service = await create({ screenReaderOn: true });
    screenReader.speak.and.rejectWith(new Error('No value provided'));

    expect(() => service.speak('18.5')).not.toThrow();
    await drainMicrotasks();

    expect(screenReader.speak).toHaveBeenCalledTimes(1);
    expect(native.speak).not.toHaveBeenCalled();
    await flushTimers();
  });

  for (const platform of ['ios', 'android']) {
    it(`follows the screen reader being turned on and off during a brew on ${platform}`, async () => {
      const service = await create({ platform });
      service.speak('10');
      await drainMicrotasks();

      stateChange({ value: true });
      service.speak('11');
      stateChange({ value: false });
      service.speak('12');
      await advance(screenReaderSpeakingMs('11'));

      expect(spokenNatively()).toEqual(['10', '12']);
      // What its own voice still had to say stops once the screen reader takes over.
      expect(native.stop).toHaveBeenCalledTimes(1);
      if (platform === 'ios') {
        expect(screenReader.speak.calls.allArgs()).toEqual([[{ value: '11' }]]);
      } else {
        expect(announcer.announce.calls.allArgs()).toEqual([
          ['11', 'assertive', 'weight'],
        ]);
      }
    });
  }

  it('says nothing where the app offers no speech, such as a desktop browser', async () => {
    const service = await create({ platform: 'desktop', nativeApp: false });

    service.speak('18.5');
    service.speakInFull('Time 83');
    service.end();
    await drainMicrotasks();

    expect(service.available).toBeFalse();
    expect(speakSynthesis).not.toHaveBeenCalled();
    expect(cancelSynthesis).not.toHaveBeenCalled();
  });
});

describe('NATIVE_SPEECH', () => {
  it('is not used on the web', () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);

    expect(TestBed.inject(NATIVE_SPEECH)).toBeNull();
  });

  it('offers only the used plugin methods on a device', () => {
    spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);

    expect(Object.keys(TestBed.inject(NATIVE_SPEECH))).toEqual([
      'speak',
      'stop',
      'isLanguageSupported',
    ]);
  });
});

import { Provider } from '@angular/core';

import {
  SCREEN_READER,
  ScreenReaderSource,
} from '../../services/a11y/screen-reader-state.service';
import { HapticService } from '../../services/hapticService/haptic.service';
import {
  NATIVE_SPEECH,
  NativeSpeech,
} from '../../services/textToSpeech/text-to-speech.service';
import { UIHelper } from '../../services/uiHelper';

const done = () => Promise.resolve();

/**
 * What the phone does around a brew when the app asks for it: it vibrates,
 * speaks and keeps its screen on. An iPhone with VoiceOver speaks in the voice
 * of that instead of its own.
 */
export class BrewPhone {
  /** How often it has vibrated. */
  public vibrations = 0;
  /** What it has said aloud, in order. */
  public readonly spoken: string[] = [];
  /** What it is saying at this moment, which takes it `speaksFor` milliseconds. */
  public saying: string | undefined;
  public speaksFor = 0;
  private untilSaid: ReturnType<typeof setTimeout> | undefined;
  /** The screen does not go dark by itself. */
  public screenStaysOn = false;

  public constructor(private readonly voiceOver = false) {}

  public get platforms(): string[] {
    return ['capacitor', this.voiceOver ? 'ios' : 'android'];
  }

  public providers(): Provider[] {
    spyOn(UIHelper.prototype, 'deviceKeepAwake').and.callFake(() => {
      this.screenStaysOn = true;
    });
    spyOn(UIHelper.prototype, 'deviceAllowSleepAgain').and.callFake(() => {
      this.screenStaysOn = false;
    });
    return [
      {
        provide: HapticService,
        useValue: { vibrate: () => Promise.resolve(++this.vibrations) },
      },
      { provide: NATIVE_SPEECH, useValue: this.voice() },
      {
        provide: SCREEN_READER,
        useValue: this.voiceOver ? this.screenReader() : null,
      },
    ];
  }

  private voice(): NativeSpeech {
    return {
      speak: ({ text }) => this.say(text),
      stop: () => {
        clearTimeout(this.untilSaid);
        this.saying = undefined;
        return done();
      },
      isLanguageSupported: () => Promise.resolve({ supported: true }),
    };
  }

  private screenReader(): ScreenReaderSource {
    return {
      isEnabled: () => Promise.resolve({ value: true }),
      addListener: () => Promise.resolve({ remove: done }),
      speak: ({ value }) => this.say(value),
    };
  }

  private say(text: string): Promise<void> {
    this.spoken.push(text);
    if (this.speaksFor === 0) {
      return done();
    }
    this.saying = text;
    return new Promise((said) => {
      this.untilSaid = setTimeout(() => {
        this.saying = undefined;
        said();
      }, this.speaksFor);
    });
  }
}

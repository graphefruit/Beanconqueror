import { Provider } from '@angular/core';

import { SCREEN_READER } from '../../services/a11y/screen-reader-state.service';
import { HapticService } from '../../services/hapticService/haptic.service';
import {
  NATIVE_SPEECH,
  NativeSpeech,
} from '../../services/textToSpeech/text-to-speech.service';
import { UIHelper } from '../../services/uiHelper';

const done = () => Promise.resolve();

/**
 * What the phone does around a brew when the app asks for it: it vibrates,
 * speaks and keeps its screen on. A test only gets told of it.
 */
export class BrewPhone {
  /** How often it has vibrated. */
  public vibrations = 0;
  /** What it has said aloud, in order. */
  public readonly spoken: string[] = [];
  /** The screen does not go dark by itself. */
  public screenStaysOn = false;

  /** Call it before a page is created; its spies end with the test. */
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
      { provide: SCREEN_READER, useValue: null },
    ];
  }

  private voice(): NativeSpeech {
    return {
      speak: ({ text }) => {
        this.spoken.push(text);
        return done();
      },
      stop: done,
      isLanguageSupported: () => Promise.resolve({ supported: true }),
    };
  }
}

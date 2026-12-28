import { inject, Service } from '@angular/core';

import type { BrewSession } from '../../brew-session/brew-session';
import { appText } from '../../services/i18n/app-language';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BrewVoice } from './brew-voice';

/** Tells the user of a brew, whatever screen shows it. */
@Service()
export class BrewFeedback {
  private readonly speech = inject(TextToSpeechService);
  private readonly text = appText();
  private readonly settings = inject(SettingsStore).settings;

  /** To call once for a session, right after it was opened. It ends with the session. */
  public follow(session: BrewSession): void {
    const { settings, speech, text } = this;
    new BrewVoice(session, { settings, speech, text });
  }

  /**
   * A weight went from the scale into a field. It is said after the live weight that is still
   * being said, not by stopping that: on Android a weight taken while the voice spoke was not heard.
   */
  public weightTaken(
    grams: number,
    into: string = this.text('BREW_FLOW_WEIGHT'),
  ): void {
    const {
      language,
      text_to_speech_active: speaks,
      text_to_speech_whole_grams: areWhole,
    } = this.settings();
    if (speaks) {
      const weight = spokenWeight(
        grams,
        spokenWeightDecimals(areWhole),
        language,
      );
      this.speech.speakInFull(`${into} ${weight}`);
    }
  }
}

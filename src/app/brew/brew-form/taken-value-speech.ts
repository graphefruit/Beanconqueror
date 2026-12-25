import { inject, Injectable } from '@angular/core';

import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import type { FieldView } from '../../../stores/brews/field-view';
import { BrewFormFacts } from './brew-form-facts';
import { BrewFormSources } from './brew-form-sources';

/** Says a value that a device has handed over: the focus stays on the key that was tapped. */
@Injectable()
export class TakenValueSpeech {
  private readonly announcer = inject(Announcer);
  private readonly speech = inject(TextToSpeechService);
  private readonly facts = inject(BrewFormFacts);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly translated = appText();

  /** To a screen reader; `note` is what else there is to know, such as what was taken off. */
  public say(view: FieldView, note?: string): void {
    const value = this.sentence(view, view.text);
    this.announcer.announce(note ? `${value}, ${note}` : value);
  }

  /** A weight, also aloud where somebody has the app speak. */
  public sayWeight(view: FieldView): void {
    const { text_to_speech_active: isOn, text_to_speech_whole_grams: whole } =
      this.settings();
    if (!isOn || !this.speech.available) {
      this.say(view);
      return;
    }
    const { language } = this.facts.words();
    const weight = spokenWeight(
      view.number,
      spokenWeightDecimals(whole),
      language,
    );
    // Through a screen reader where one is on.
    this.speech.speakInFull(this.sentence(view, weight));
  }

  private sentence({ label, unitSaid = '' }: FieldView, text: string): string {
    return this.translated('A11Y.CELL_VALUE', {
      label: this.translated(label),
      value: `${text} ${unitSaid}`,
    });
  }
}

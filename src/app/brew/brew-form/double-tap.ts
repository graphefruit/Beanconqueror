import {
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  Injector,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Capacitor } from '@capacitor/core';
import { fromEvent } from 'rxjs';

import type { BrewEvent, Shot } from '../../../brew-session/brew-session';
import { VoiceOverMagicTap } from '../../../native/voice-over-magic-tap-plugin';
import { pluginMethods } from '../../../services/capacitorPlugin/plugin-methods';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UILog } from '../../../services/uiLog';
import { clockText } from '../../../stores/core/clock-text';
import { BrewFormActions } from './brew-form-actions';
import { BrewFormBar } from './brew-form-bar';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { keyTold } from './key-told';

/** Tells the iPhone to hand the double tap over; null elsewhere, as no other phone has it. */
export const DOUBLE_TAP_SWITCH = new InjectionToken<Pick<
  typeof VoiceOverMagicTap,
  'setEnabled'
> | null>('DOUBLE_TAP_SWITCH', {
  providedIn: 'root',
  factory: () =>
    Capacitor.getPlatform() === 'ios'
      ? pluginMethods(VoiceOverMagicTap, 'setEnabled')
      : null,
});

/** Whoever taps so soon after the end of a brew wanted to end it, not to save it. */
const JUST_ENDED_MS = 3000;

/** What a press on the main key can lead to: with one of these the brew has answered it. */
const ANSWERS: ReadonlySet<BrewEvent['kind']> = new Set([
  'waiting',
  'started',
  'startRefused',
  'reset',
  'stopped',
]);

/**
 * The double tap with two fingers of VoiceOver: wherever the focus is, it does what the main key
 * of the bar does, and says what has come of it. Made in the injection context of the page.
 */
export class DoubleTap {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly phone = inject(DOUBLE_TAP_SWITCH);
  private readonly session = inject(BREW_SESSION);
  private readonly bar = inject(BrewFormBar);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly speech = inject(TextToSpeechService);
  private readonly log = inject(UILog);
  private readonly text = appText();
  private readonly language = appLanguage();

  /** The session has not answered yet. */
  private isPressed = false;
  private endedAt = -Infinity;

  /** From now on until the page closes. */
  public begin(): void {
    this.switchAtPhone(true);
    this.destroyRef.onDestroy(() => this.switchAtPhone(false));
    fromEvent(window, 'voiceOverMagicTap')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.tapped());
    this.session.events$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.hear(event));
  }

  private switchAtPhone(enabled: boolean): void {
    this.phone
      ?.setEnabled({ enabled })
      .catch((error: unknown) =>
        this.log.error('Could not update VoiceOver Magic Tap', error),
      );
  }

  private tapped(): void {
    const { main, held } = this.bar.buttons();
    const told = keyTold(main);
    if (!told || held || this.isOutOfReach()) {
      return;
    }
    const state = this.session.state();
    if (state.phase === 'done' && Date.now() - this.endedAt < JUST_ENDED_MS) {
      this.sayEnd(state.shot);
      return;
    }
    this.isPressed = told.do === 'press';
    // Fetched late: the actions need the duties of the page, and those need this.
    this.injector.get(BrewFormActions).run(told);
  }

  /** Something lies over the form, or its brew is being saved. */
  private isOutOfReach(): boolean {
    const bar = this.page.querySelector('app-form-foot') ?? this.page;
    return bar.closest('[inert]') !== null;
  }

  private hear(event: BrewEvent): void {
    if (event.kind === 'stopped') {
      this.endedAt = Date.now();
    }
    if (!this.isPressed || !ANSWERS.has(event.kind)) {
      return;
    }
    this.isPressed = false;
    if (event.kind === 'started') {
      this.speech.speakInFull(
        this.text('TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED'),
      );
    } else if (event.kind === 'stopped') {
      this.sayEnd(event.shot);
    }
  }

  private sayEnd({ measured }: Shot): void {
    const time = clockText(measured.time?.seconds ?? 0);
    // An espresso has no water that was weighed, and a filter can have both.
    const grams = measured.water ?? measured.beverage;
    this.speech.speakInFull(
      grams === undefined
        ? this.text('TEXT_TO_SPEECH.MAGIC_TAP_STOPPED', { time })
        : this.text('TEXT_TO_SPEECH.MAGIC_TAP_STOPPED_WITH_WEIGHT', {
            time,
            weight: this.spoken(grams),
          }),
    );
  }

  private spoken(grams: number): string {
    const { text_to_speech_whole_grams: areWhole } = this.settings();
    return spokenWeight(grams, spokenWeightDecimals(areWhole), this.language());
  }
}

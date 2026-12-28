import {
  computed,
  effect,
  inject,
  Injector,
  Service,
  untracked,
} from '@angular/core';

import { Platform } from '@ionic/angular';

import { BREW_FORM, type BrewMode } from '../../brew-session/brew-modes';
import type { BrewEvent, BrewSession } from '../../brew-session/brew-session';
import { DEVICE_SILENCE_MS } from '../../brew-session/rules/deviceSilenceHint';
import { Announcer } from '../../services/a11y/announcer.service';
import { HapticService } from '../../services/hapticService/haptic.service';
import { appText } from '../../services/i18n/app-language';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { UINotice } from '../../services/uiNotice.service';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BrewVoice } from './brew-voice';

/** Why a start is refused. */
const START_LOCKED = {
  lockedByDevice: 'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION',
  lockedByMachine:
    'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
};

/** Which vibration the settings switch on by themselves. */
type Felt = 'brew_started' | 'brew_stopped' | 'tare';

/**
 * Tells the user what happens to a brew, whatever screen shows it: it speaks, vibrates, shows
 * messages and gives a screen reader what nobody sees.
 */
@Service()
export class BrewFeedback {
  private readonly alert = inject(UIAlert);
  private readonly announcer = inject(Announcer);
  private readonly haptics = inject(HapticService);
  private readonly injector = inject(Injector);
  private readonly log = inject(UILog);
  private readonly notices = inject(UINotice);
  private readonly platform = inject(Platform);
  private readonly settings = inject(SettingsStore).settings;
  private readonly speech = inject(TextToSpeechService);
  private readonly text = appText();

  /**
   * To call once for a session, right after it was opened. It ends with the session.
   *
   * @param mode the one that the session was opened with
   */
  public follow(
    session: BrewSession,
    mode: Pick<BrewMode, 'shots'> = BREW_FORM,
  ): void {
    const { settings, speech, text } = this;
    const isSeries = mode.shots === 'series';
    const listening = this.tellOfListening(session);
    session.events$.subscribe({
      next: (event) => this.hear(event, isSeries),
      complete: () => listening.destroy(),
    });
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

  private hear(event: BrewEvent, isSeries: boolean): void {
    switch (event.kind) {
      case 'waiting':
        if (event.for === 'machine') {
          this.notices.show('BREW_BAR.WAITING', 'toast');
        }
        break;
      case 'started':
        // Whoever starts one of a series stands at its machine.
        if (!isSeries) {
          this.feel('brew_started');
        }
        break;
      case 'stopped':
        this.feel('brew_stopped');
        break;
      case 'tared':
        if (event.by === 'app') {
          this.feel('tare');
        }
        break;
      case 'marked':
        if (event.by === 'scale') {
          this.announcer.announce(this.text('LIVE.FIRST_DRIP'));
        }
        break;
      case 'startRefused':
        void this.alert.showMessage(
          START_LOCKED[event.why],
          'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_TITLE',
          undefined,
          true,
        );
        break;
      case 'silent':
        this.tellSilence(event);
        break;
      case 'notice':
        this.notices.show(event.key, event.tone);
        break;
    }
  }

  private feel(what: Felt): void {
    const settings = this.settings();
    if (
      settings.haptic_feedback_active &&
      settings[`haptic_feedback_${what}`]
    ) {
      void this.haptics.vibrate();
    }
  }

  /** The wait for the first weight is told as the scale is ready for it, not with the tap. */
  private tellOfListening({ busy, state }: BrewSession) {
    const listens = computed(() => {
      const now = state();
      return now.phase === 'waiting' && now.for === 'scale' && busy() === null;
    });
    return effect(
      () => {
        if (listens()) {
          untracked(() =>
            this.notices.show('SMART_SCALE_LISTENING_STARTED', 'toast'),
          );
        }
      },
      { injector: this.injector },
    );
  }

  /** Said once; the hint itself stands on the screen until the first value comes. */
  private tellSilence({
    device,
    hint,
    name,
  }: Extract<BrewEvent, { kind: 'silent' }>): void {
    this.log.warn(
      `Device silence - ${device} "${name}" sent no value within ${DEVICE_SILENCE_MS} ms on ${this.platform.platforms().join(',')}`,
    );
    this.announcer.announce(
      this.text(hint),
      'polite',
      `device-silence-${device}`,
    );
  }
}

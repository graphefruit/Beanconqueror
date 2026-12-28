import type { BrewEvent, BrewSession } from '../../brew-session/brew-session';
import { countsFromZero } from '../../brew-session/rules/start-rules';
import type { ClockTime } from '../../brew-session/rules/timer-status';
import type { AppText } from '../../interfaces/i18n/appText';
import type { ISettings } from '../../interfaces/settings/iSettings';
import {
  brewTimeToSay,
  spokenBrewValues,
  spokenWeight,
  spokenWeightDecimals,
} from '../../services/textToSpeech/speech-options';
import type { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';

/** What the voice needs of the app. */
export interface BrewVoiceOptions {
  readonly speech: Pick<
    TextToSpeechService,
    'end' | 'speak' | 'speakInFull' | 'speakTime'
  >;
  readonly text: AppText;
  readonly settings: () => Pick<
    ISettings,
    | 'brew_milliseconds'
    | 'language'
    | 'text_to_speech_active'
    | 'text_to_speech_brew_start_end'
    | 'text_to_speech_brew_time'
    | 'text_to_speech_brew_time_interval'
    | 'text_to_speech_interval_rate'
    | 'text_to_speech_weight'
    | 'text_to_speech_whole_grams'
  >;
}

/**
 * Says what happens to a brew: its start and its end, its time and again and again its weight, as
 * far as the settings want each of them. It is silent as soon as the session ends.
 */
export class BrewVoice {
  private weighing: ReturnType<typeof setInterval> | undefined;
  /** The multiple of its interval that the time has reached last. */
  private timeStep: number | undefined;

  constructor(
    private readonly session: Pick<
      BrewSession,
      'clock' | 'events$' | 'readings' | 'state'
    >,
    private readonly options: BrewVoiceOptions,
  ) {
    // One that is there already is tared before it is read, and until then its weight is none of now.
    if (session.readings.latest().onScale === undefined) {
      this.sayWeights();
    }
    const hears = session.readings.changes$.subscribe(() => {
      if (this.weighing === undefined) {
        this.sayWeights();
      }
    });
    hears.add(session.clock.ticks$.subscribe(() => this.sayTime()));
    session.events$.subscribe({
      next: (event) => this.hear(event),
      complete: () => {
        hears.unsubscribe();
        this.end();
      },
    });
  }

  private hear(event: BrewEvent): void {
    switch (event.kind) {
      case 'waiting':
        if (event.for === 'machine') {
          this.sayWeights();
        }
        break;
      case 'started':
        this.sayStart();
        this.countTimeFrom(event);
        if (event.waitedFor !== 'machine') {
          this.sayWeights();
        }
        break;
      case 'countsAnew':
        this.countTimeFrom(event);
        break;
      case 'resumed':
        this.countTimeFrom(event);
        this.sayWeights();
        break;
      case 'reset':
        this.sayWeights();
        break;
      case 'stopped':
        this.sayEnd();
        break;
    }
  }

  private sayStart(): void {
    const { speech, text } = this.options;
    if (this.says().startAndEnd) {
      speech.speakInFull(text('TEXT_TO_SPEECH.BREW_STARTED'));
    }
  }

  /** What is still said or waits is of the brew that ran. */
  private sayEnd(): void {
    const { settings, speech, text } = this.options;
    if (this.says().startAndEnd) {
      speech.speak(text('TEXT_TO_SPEECH.BREW_ENDED'), true);
    } else if (settings().text_to_speech_active) {
      speech.end();
    }
  }

  /** For the first time after a whole interval. */
  private sayWeights(): void {
    clearInterval(this.weighing);
    this.weighing = this.says().weight
      ? setInterval(
          () => this.sayWeight(),
          this.options.settings().text_to_speech_interval_rate,
        )
      : undefined;
  }

  private sayWeight(): void {
    const { settings, speech } = this.options;
    const { language, text_to_speech_whole_grams: areWhole } = settings();
    const grams = this.weightToSay();
    if (grams !== undefined) {
      speech.speak(
        spokenWeight(grams, spokenWeightDecimals(areWhole), language),
      );
    }
  }

  /**
   * Before the brew the weight on the scale, as beans are weighed there, also beside a machine
   * that weighs the brew itself; then the one that counts for the brew. Undefined in a pause,
   * while the shot is still to come and while nothing that weighs is in reach.
   */
  private weightToSay(): number | undefined {
    const { clock, readings } = this.session;
    const { running, started } = clock.status();
    const { counted, onScale } = readings.latest();
    if (!started) {
      return onScale;
    }
    return running ? counted : undefined;
  }

  /** The clock runs from there, so its next multiple of the interval is one to say. */
  private countTimeFrom(event: BrewEvent): void {
    const from = countsFromZero(event)
      ? { seconds: 0, milliseconds: 0 }
      : this.session.clock.now();
    this.timeStep = this.timeToSay(from, undefined).step;
  }

  /** From the ticks of the clock, so the time that is said is the one that is shown. */
  private sayTime(): void {
    const { clock, state } = this.session;
    if (
      !this.says().time ||
      !clock.status().running ||
      state().phase === 'waiting'
    ) {
      return;
    }
    const { step, say } = this.timeToSay(clock.now(), this.timeStep);
    this.timeStep = step;
    if (say !== undefined) {
      const { speech, text } = this.options;
      speech.speakTime(`${text('TEXT_TO_SPEECH.TIME')} ${say}`);
    }
  }

  private timeToSay(
    { milliseconds, seconds }: ClockTime,
    lastStep: number | undefined,
  ): ReturnType<typeof brewTimeToSay> {
    const {
      brew_milliseconds: showsMilliseconds,
      text_to_speech_brew_time_interval: interval,
    } = this.options.settings();
    return brewTimeToSay(
      lastStep,
      seconds * 1000 + (showsMilliseconds ? milliseconds : 0),
      interval,
      showsMilliseconds === true,
    );
  }

  private says(): ReturnType<typeof spokenBrewValues> {
    return spokenBrewValues(this.options.settings());
  }

  private end(): void {
    clearInterval(this.weighing);
    const { settings, speech } = this.options;
    if (settings().text_to_speech_active) {
      speech.end();
    }
  }
}

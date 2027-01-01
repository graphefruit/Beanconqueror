import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';

import type {
  BrewAction,
  BrewReading,
  BrewState,
} from '../../../../brew-session/brew-session';
import type { MeasureSources } from '../../../../brew-session/rules/measure-sources';
import type { ClockTime } from '../../../../brew-session/rules/timer-status';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import type { SenderNames } from '../../../../stores/brews/device-line-rules';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import {
  isWeightIgnored,
  liveBarShare,
  liveTimeText,
  readingOfShot,
  type BrewTarget,
  type LivePlate,
} from '../../../../stores/brews/live-view-rules';
import { msDigitsOf } from '../../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { SentenceComponent } from '../../../ui/sentence/sentence.component';
import { NoteLineComponent } from '../../note-line/note-line.component';
import { oncePerFrame } from '../readings/frame-writer';
import { ReadingComponent } from '../readings/reading.component';
import { ReadingsComponent } from '../readings/readings.component';
import type { ShownCurve } from './plate-places';
import { plateView } from './plate-view';
import { TargetBarComponent } from './target-bar.component';

/** What can be done at a number of the plate. */
export type PlateAction = Extract<
  BrewAction,
  'ignoreWeight' | 'countWeight' | 'zeroPressure'
>;

const NONE: ReadonlySet<BrewAction> = new Set();

/**
 * The numbers of a brew, before it, while it runs and right after it: weight and time as
 * large as they go, the way to the target, and up to four smaller values. It lies on the dark
 * head of the live view and of the barista mode, which gives it its edges, and is as wide as
 * that; where it is given more height, its rows part.
 *
 * Whoever shows it hands over each reading with write() and the time with writeTime(). They go
 * into the page with the next frame, past every signal, and move nothing but the digits: each
 * large number has a place that is as wide from the start as it will get.
 */
@Component({
  selector: 'app-live-plate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NoteLineComponent,
    ReadingComponent,
    ReadingsComponent,
    SentenceComponent,
    TargetBarComponent,
  ],
  templateUrl: './live-plate.component.html',
  styleUrl: './live-plate.component.scss',
})
export class LivePlateComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly text = appText();
  private readonly language = appLanguage();

  /** Which numbers stand where, see livePlate(). */
  public readonly layout = input.required<LivePlate>();
  public readonly sources = input.required<MeasureSources>();
  public readonly state = input.required<BrewState>();
  /** What the bar leads to, see brewTarget(). */
  public readonly target = input<BrewTarget | null>(null);
  /** Grams, 0 as long as nobody has entered one; undefined for a brew without a dose. */
  public readonly dose = input<number>();
  /**
   * Grams of the shot once it is over, as measured or as corrected since; livePlate() is given
   * them as well. Number, bar and ratio go by them then, and not by what lies on the scale.
   */
  public readonly result = input<number>();
  /** Who sends the values, see sourceNames(). */
  public readonly names = input<SenderNames>({});
  /** The lines of the chart below, whose colours stand beside the names. */
  public readonly curves = input<readonly ShownCurve[]>([]);
  /** What is wrong with the devices, see deviceWarnings(). */
  public readonly warnings = input<readonly DeviceWarning[]>([]);
  /** Weight and time alone, as one line for the title of a view that has no room for more. */
  public readonly brief = input(false);
  /** What the brew session offers; of it the plate has the keys that belong to a number. */
  public readonly offers = input(NONE);
  public readonly pressed = output<PlateAction>();

  private readonly msDigits = computed(() => msDigitsOf(this.settings()));
  private readonly startsAt = computed(
    () => this.settings().bluetooth_scale_listening_threshold_start,
  );
  private readonly canIgnore = computed(
    () => this.settings().bluetooth_scale_ignore_weight_button_active,
  );
  protected readonly view = computed(() =>
    plateView(
      {
        layout: this.layout(),
        sources: this.sources(),
        state: this.state(),
        offers: this.offers(),
        target: this.target(),
        dose: this.dose(),
        names: this.names(),
        curves: this.curves(),
        warnings: this.warnings(),
        startsAt: this.startsAt(),
        canIgnore: this.canIgnore(),
        msDigits: this.msDigits(),
      },
      { t: this.text, language: this.language() },
    ),
  );
  protected readonly timePlace = computed(() =>
    this.view().large.find(({ value }) => value === 'time'),
  );
  protected readonly readingFacts = computed(() => ({
    dose: this.dose(),
    weightIgnored: isWeightIgnored(this.state()),
  }));

  private readonly shownLarge = viewChildren(ReadingComponent);
  private readonly shownSmall = viewChild(ReadingsComponent);
  private readonly bar = viewChild(TargetBarComponent);
  private reading: BrewReading = { seconds: 0 };
  private time: ClockTime = { seconds: 0, milliseconds: 0 };
  private readonly destroyRef = inject(DestroyRef);
  private readonly showReadingSoon = oncePerFrame(
    () => this.showReading(),
    this.destroyRef,
  );
  private readonly showTimeSoon = oncePerFrame(
    () => this.showTime(),
    this.destroyRef,
  );

  constructor() {
    // The numbers are new places in the page, or something that they follow from is another.
    afterRenderEffect(() => {
      this.shownLarge();
      this.view();
      this.readingFacts();
      this.result();
      untracked(() => {
        this.showReading();
        this.showTime();
      });
    });
  }

  /** Goes into the page with the next frame, unless a newer one has come by then. */
  public write(reading: BrewReading): void {
    this.reading = reading;
    this.showReadingSoon();
  }

  /** The same for the time, which can tick a hundred times a second. */
  public writeTime(time: ClockTime): void {
    this.time = time;
    this.showTimeSoon();
  }

  /** Both at once, as the plate comes into sight: with the next frame it would be too late. */
  public show(reading: BrewReading, time: ClockTime): void {
    this.reading = reading;
    this.time = time;
    this.showReading();
    this.showTime();
  }

  private showReading(): void {
    const target = this.target();
    const reading =
      this.state().phase === 'done'
        ? readingOfShot(this.reading, this.result())
        : this.reading;
    for (const shown of this.shownLarge()) {
      shown.show(reading, this.readingFacts());
    }
    this.shownSmall()?.show(reading);
    this.bar()?.fill(target ? liveBarShare(target, reading) : 0);
  }

  private showTime(): void {
    const text = liveTimeText(this.time, this.msDigits(), this.language());
    this.shownLarge()
      .find((shown) => shown.place().value === 'time')
      ?.write(text);
  }
}

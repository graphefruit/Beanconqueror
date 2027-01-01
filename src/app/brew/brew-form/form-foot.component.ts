import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import {
  NoteLineComponent,
  type NoteAction,
} from '../../../components/brews/note-line/note-line.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import type {
  BrewBarAction,
  BrewBarButtons,
  BrewBarMark,
  SaveProgress,
} from '../../../interfaces/brew/brew-bar';
import { sentenceOf, type Sentence } from '../../../interfaces/i18n/sentence';
import { appText } from '../../../services/i18n/app-language';
import { MARK_FIELDS } from './brew-form-bar';
import { keyTold } from './key-told';
import type { Told } from './told';

/** The bar of the form, and the line that counts down to a brew that saves itself. */
@Component({
  selector: 'app-form-foot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewBarComponent, NoteLineComponent],
  host: { '[style.--bq-sentence-figure-pad]': 'lost()' },
  styleUrl: './form-foot.component.scss',
  template: `
    @if (countdown() !== undefined) {
      <app-note-line
        inverted
        tone="plain"
        [text]="countdownText()"
        [shorter]="[countdownShort()]"
        [actions]="notYet()"
        (acted)="told.emit({ do: 'notYet' })"
      />
    }
    <app-brew-bar
      round
      [buttons]="bar()"
      [clock]="clock()"
      [progress]="progress()"
      (pressed)="press($event)"
      (corrected)="correct($event)"
    />
  `,
})
export class FormFootComponent {
  public readonly bar = input.required<BrewBarButtons>();
  /** The time of the brew that runs, "0:24". */
  public readonly clock = input('0:00');
  /** Seconds until the brew saves itself; undefined while nothing is counted. */
  public readonly countdown = input<number>();
  /** What has come of a tap on "Save". */
  public readonly progress = input<SaveProgress>();
  public readonly told = output<Told>();

  private readonly text = appText();
  protected readonly countdownText = computed(() =>
    this.counted('BREW_SAVE.COUNTDOWN'),
  );
  protected readonly countdownShort = computed(() =>
    this.counted('BREW_SAVE.COUNTDOWN_SHORT'),
  );
  /** As many digits as it has begun with. */
  private readonly digits = linkedSignal<number | undefined, number>({
    source: this.countdown,
    computation: (seconds, before) =>
      seconds === undefined
        ? 0
        : Math.max(`${seconds}`.length, before?.value ?? 0),
  });
  /** The room of a digit that has gone, or all behind it would move from 10 to 9. */
  protected readonly lost = computed(
    () => `${this.digits() - `${this.countdown()}`.length}ch`,
  );
  protected readonly notYet = computed<NoteAction[]>(() => [
    {
      press: 'notYet',
      text: this.text('BREW_SAVE.NOT_YET'),
      said: this.text('BREW_SAVE.NOT_YET_SAID'),
    },
  ]);

  private counted(key: string): Sentence {
    const number = `${this.countdown()}`;
    return sentenceOf(this.text, key, { seconds: { number, unit: '' } });
  }

  protected press(key: BrewBarAction): void {
    const told = keyTold(key);
    if (told) {
      this.told.emit(told);
    }
  }

  protected correct(mark: BrewBarMark): void {
    this.told.emit({ do: 'open', sheet: 'mark', field: MARK_FIELDS[mark] });
  }
}

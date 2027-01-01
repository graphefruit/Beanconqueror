import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { Sentence, sentenceText } from '../../../interfaces/i18n/sentence';
import { SentenceComponent } from '../sentence/sentence.component';

/**
 * A row that shows a setting with its chosen value and opens the choice
 * (a sheet, a centred dialog on tablets) instead of a select. It is named
 * "Label, value", so the value is heard with the setting, and says that it
 * opens a dialog. Placed in an ion-item of a card of rows. At most one
 * button (`action`) may follow at the end, reached after the row; it moves
 * below the row where both do not fit beside each other.
 *
 * With `strong` its name leads, with its quiet line right below and a sign
 * before both, and the value is a small word at the end that says how it
 * stands: "Control · P1, the app stops at 36 g · connected". It is heard as
 * shown, line and all. Such a row fills a card, or stands `flush` below a title; in a
 * section of a form (`.bq-form-section > .bq-rows`) it has the measures of its rows.
 */
@Component({
  selector: 'app-choice-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, SentenceComponent],
  host: {
    '[class.with-action]': '!!action()',
    '[class.strong]': 'strong()',
    '[class.flush]': 'flush()',
    '[class.warn]': 'warn()',
  },
  template: `
    <button
      type="button"
      class="choice"
      aria-haspopup="dialog"
      [id]="controlId()"
      [attr.aria-label]="name()"
      [attr.aria-describedby]="describedBy()"
      (click)="opened.emit()"
    >
      @if (strong()) {
        @if (sign()) {
          <ion-icon class="sign" aria-hidden="true" [name]="sign()" />
        }
        <span class="words">
          <app-sentence class="label" [text]="label()" />
          @if (description()) {
            &ngsp;<app-sentence class="description" [text]="description()" />
          }
        </span>
        &ngsp;
        <span class="end">
          @if (valueLabel()) {
            <span class="value">{{ valueLabel() }}</span>
          }
          <ng-container [ngTemplateOutlet]="arrow" />
        </span>
      } @else {
        <span class="text"
          ><span class="label">{{ labelText() }}</span
          >&ngsp;<span class="value" [class.code]="code()">{{
            valueLabel()
          }}</span></span
        >
        <ng-container [ngTemplateOutlet]="arrow" />
      }
    </button>
    @if (action(); as label) {
      <button
        type="button"
        class="act bq-outline-pill bq-outline-pill-key"
        [attr.aria-label]="actionName() || null"
        (click)="act.emit()"
      >
        {{ label }}
      </button>
    }
    <!-- Below the button, so the text shown on it is its name (label in name). -->
    @if (descriptionId()) {
      <span class="description" [id]="descriptionId()">{{
        descriptionText()
      }}</span>
    }
    <ng-template #arrow>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </ng-template>
  `,
  styleUrl: './choice-row.component.scss',
})
export class ChoiceRowComponent {
  /** Name of the setting, e.g. "Date format". */
  public readonly label = input.required<Sentence>();
  /**
   * The chosen value as shown, e.g. "YYYY-MM-DD"; of a strong row how it stands,
   * e.g. "connected", and nothing there when empty.
   */
  public readonly valueLabel = input.required<string>();
  /** Id of the button, which a jump from the settings search focuses. */
  public readonly controlId = input.required<string>();
  /** Led by its name, see above. */
  public readonly strong = input(false, { transform: booleanAttribute });
  /** A strong row below a title: its words stand at the edge of what is around it. */
  public readonly flush = input(false, { transform: booleanAttribute });
  /** The sign of a strong row; none when empty. */
  public readonly icon = input('');
  /** How a strong row stands is a problem: in the colour of a warning, whose sign it has then. */
  public readonly warn = input(false);
  /** The value is typed exactly as shown, e.g. a model name: in a monospace font. */
  public readonly code = input(false);
  /** A quiet line under the name. */
  public readonly description = input<Sentence>('');
  /** Id of a further text that describes the row, e.g. a warning below it. */
  public readonly describedFrom = input<string | null>(null);
  /**
   * The name when the shown text reads badly aloud ("Portion 1 · 25 g");
   * it keeps the shown words, so speech input still finds the row.
   */
  public readonly said = input('');
  /** The row was tapped: the page opens the choice. */
  public readonly opened = output();
  /** The one button at the end of the row, e.g. "Brew"; none when empty. */
  public readonly action = input('');
  /** Its name for a screen reader, with what it acts on: "Brew, Portion 2, K1-2". */
  public readonly actionName = input('');
  /** The button at the end was tapped. */
  public readonly act = output();

  protected readonly sign = computed(() =>
    this.warn() ? 'warning-outline' : this.icon(),
  );
  protected readonly labelText = computed(() => sentenceText(this.label()));
  protected readonly descriptionText = computed(() =>
    sentenceText(this.description()),
  );
  protected readonly name = computed(
    () =>
      this.said() ||
      (this.strong()
        ? this.shownWords()
        : `${this.labelText()}, ${this.valueLabel()}`),
  );
  /** Only the line below the button has one: in a strong row it is a part of the name. */
  protected readonly descriptionId = computed(() =>
    this.descriptionText() && !this.strong()
      ? `${this.controlId()}-description`
      : null,
  );
  protected readonly describedBy = computed(
    () =>
      [this.descriptionId(), this.describedFrom()]
        .filter((id) => id !== null)
        .join(' ') || null,
  );

  public constructor() {
    addIcons({ warningOutline });
  }

  /** All that a strong row shows, a comma for each dot. */
  private shownWords(): string {
    return [this.labelText(), this.descriptionText(), this.valueLabel()]
      .filter((text) => text !== '')
      .join(', ')
      .replaceAll(' · ', ', ');
  }
}

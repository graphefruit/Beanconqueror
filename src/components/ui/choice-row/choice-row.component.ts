import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

/**
 * A row that shows a setting with its chosen value and opens the choice
 * (a sheet, a centred dialog on tablets) instead of a select. It is named
 * "Label, value", so the value is heard with the setting, and says that it
 * opens a dialog. Placed in an ion-item of a card of rows. At most one
 * button (`action`) may follow at the end, reached after the row; it moves
 * below the row where both do not fit beside each other.
 */
@Component({
  selector: 'app-choice-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.with-action]': '!!action()' },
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
      <span class="text"
        ><span class="label">{{ label() }}</span
        >&ngsp;<span class="value" [class.code]="code()">{{
          valueLabel()
        }}</span></span
      >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
    @if (action(); as label) {
      <button
        type="button"
        class="act bq-outline-pill bq-outline-pill-words"
        [attr.aria-label]="actionName() || null"
        (click)="act.emit()"
      >
        {{ label }}
      </button>
    }
    <!-- Below the button, so the text shown on it is its name (label in name). -->
    @if (description()) {
      <span class="description" [id]="descriptionId()">{{
        description()
      }}</span>
    }
  `,
  styleUrl: './choice-row.component.scss',
})
export class ChoiceRowComponent {
  /** Name of the setting, e.g. "Date format". */
  public readonly label = input.required<string>();
  /** The chosen value as shown, e.g. "YYYY-MM-DD". */
  public readonly valueLabel = input.required<string>();
  /** Id of the button, which a jump from the settings search focuses. */
  public readonly controlId = input.required<string>();
  /** The value is typed exactly as shown, e.g. a model name: in a monospace font. */
  public readonly code = input(false);
  /** A quiet line under the name. */
  public readonly description = input('');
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

  protected readonly name = computed(
    () => this.said() || `${this.label()}, ${this.valueLabel()}`,
  );
  protected readonly descriptionId = computed(
    () => `${this.controlId()}-description`,
  );
  protected readonly describedBy = computed(
    () =>
      [this.description() ? this.descriptionId() : null, this.describedFrom()]
        .filter((id) => id !== null)
        .join(' ') || null,
  );
}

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
        >&ngsp;<span class="value">{{ valueLabel() }}</span></span
      >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
    @if (action(); as label) {
      <button
        type="button"
        class="act"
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
  styles: `
    :host {
      position: relative;
      display: block;
      flex: 1;
      min-width: 0;
    }

    .choice {
      display: flex;
      align-items: center;
      gap: var(--bq-space-3);
      width: 100%;
      min-height: var(--bq-touch-target);
      /* The row keeps the inset of its ion-item, like the switches beside it. */
      padding: var(--bq-space-2) 0;
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    /* The whole row, its quiet line too, opens the choice. */
    .choice::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    .choice:focus-visible {
      outline: none;
    }

    .choice:focus-visible::after {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    /*
     * Name and value share a line while both fit; else the value moves below
     * the name. Neither breaks inside a word unless the word alone is wider
     * than the row.
     */
    .text {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      column-gap: var(--bq-space-3);
      min-width: 0;
    }

    /* A word wider than the row breaks with a hyphen, not anywhere. */
    .label {
      flex: 1 0 auto;
      max-width: 100%;
      hyphens: auto;
      overflow-wrap: break-word;
    }

    :host(.with-action) {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: var(--bq-space-3);
    }

    :host(.with-action) .choice {
      flex: 1 1 0;
      width: auto;
      min-width: min(100%, 10em);
    }

    /* An outlined pill in the accent over the row that opens the choice;
       its touch target reaches 44. */
    .act {
      position: relative;
      z-index: 1;
      flex: none;
      max-width: 100%;
      min-height: calc(var(--bq-touch-target) - var(--bq-space-1));
      margin-inline-start: auto;
      padding: var(--bq-space-1) var(--bq-space-3);
      border: 1px solid currentColor;
      border-radius: var(--bq-radius-pill);
      background: transparent;
      color: var(--bq-text-accent);
      font: inherit;
      font-weight: 500;
      line-height: var(--bq-leading-caption);
      cursor: pointer;
    }

    .act::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 50%;
      height: max(var(--bq-touch-target), 100%);
      transform: translateY(-50%);
    }

    .act:active {
      background: var(--bq-surface-mid);
    }

    .act:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }

    .description {
      flex-basis: 100%;
      display: block;
      margin-top: calc(-1 * var(--bq-space-2));
      padding-bottom: var(--bq-space-2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: anywhere;
    }

    .value {
      flex: 0 1 auto;
      max-width: 100%;
      margin-inline-start: auto;
      color: var(--bq-text-secondary);
      text-align: end;
      hyphens: auto;
      overflow-wrap: break-word;
    }

    svg {
      flex: none;
      width: 1.25em;
      height: 1.25em;
      fill: none;
      stroke: var(--bq-text-secondary);
      stroke-width: 2;
    }

    :host-context([dir='rtl']) svg {
      transform: scaleX(-1);
    }
  `,
})
export class ChoiceRowComponent {
  /** Name of the setting, e.g. "Date format". */
  public readonly label = input.required<string>();
  /** The chosen value as shown, e.g. "YYYY-MM-DD". */
  public readonly valueLabel = input.required<string>();
  /** Id of the button, which a jump from the settings search focuses. */
  public readonly controlId = input.required<string>();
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
  /** Its name for a screen reader, with what it acts on: "Brew Portion 2, K1-2". */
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

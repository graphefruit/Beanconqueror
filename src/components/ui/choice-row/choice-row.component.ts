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
 * opens a dialog. Placed in an ion-item of a card of rows.
 */
@Component({
  selector: 'app-choice-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      aria-haspopup="dialog"
      [id]="controlId()"
      [attr.aria-label]="name()"
      [attr.aria-describedby]="describedBy()"
      (click)="opened.emit()"
    >
      <span class="text">
        <span class="label">{{ label() }}</span>
        @if (description()) {
          <span class="description" [id]="descriptionId()">{{
            description()
          }}</span>
        }
      </span>
      <span class="value">{{ valueLabel() }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  `,
  styles: `
    :host {
      display: block;
      flex: 1;
      min-width: 0;
    }

    button {
      display: flex;
      align-items: center;
      gap: var(--bq-space-3);
      width: 100%;
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-2) var(--bq-space-4);
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    .text {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .description {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .value {
      flex: none;
      max-width: 50%;
      color: var(--bq-text-secondary);
      text-align: end;
      overflow-wrap: anywhere;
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
  /** The row was tapped: the page opens the choice. */
  public readonly opened = output();

  protected readonly name = computed(
    () => `${this.label()}, ${this.valueLabel()}`,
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

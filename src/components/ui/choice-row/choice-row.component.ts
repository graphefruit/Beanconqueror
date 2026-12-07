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
      <!-- Words apart, so that only one wider than the row is hyphenated;
           a line break here would add a space. -->
      <!-- prettier-ignore -->
      <span class="text"><span class="label">@for (word of labelWords(); track $index) {@if (!$first) {{{ ' ' }}}<span class="word">{{ word }}</span>}</span>&ngsp;<span class="value">@for (word of valueWords(); track $index) {@if (!$first) {{{ ' ' }}}<span class="word">{{ word }}</span>}</span></span>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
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

    button {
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
    button::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    button:focus-visible {
      outline: none;
    }

    button:focus-visible::after {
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

    .label {
      flex: 1 0 auto;
      max-width: 100%;
      overflow-wrap: break-word;
    }

    /*
     * Each word is a box no wider than the row: it moves down whole and is
     * hyphenated inside only when it alone does not fit a line
     * ("Authentifi-zierung"); a sentence is not split at a syllable.
     */
    .word {
      display: inline-block;
      max-width: 100%;
      hyphens: auto;
    }

    .description {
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
  /** The row was tapped: the page opens the choice. */
  public readonly opened = output();

  protected readonly labelWords = computed(() => this.label().split(' '));
  protected readonly valueWords = computed(() => this.valueLabel().split(' '));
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

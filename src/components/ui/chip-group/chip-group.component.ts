import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChildren,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { ChoiceOption } from '../choice-sheet/choice-sheet.component';

const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * A single choice as chips with a circle before them: a radio group whose
 * chips wrap into further lines. Tab reaches the chosen chip, the arrow keys
 * choose the neighbour (roving tabindex), as in a native radio group. Labels
 * are translated text keys or text, as in the choice sheet. The value is a
 * model, so a form binds it with `[formField]` or `[value]`/`(valueChange)`.
 */
@Component({
  selector: 'app-chip-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div role="radiogroup" [attr.aria-label]="label()">
      @for (option of options(); track option.value) {
        <button
          #chip
          type="button"
          role="radio"
          [attr.aria-checked]="option.value === value()"
          [tabIndex]="option.value === focusable() ? 0 : -1"
          (click)="value.set(option.value)"
          (keydown)="move($event, $index)"
        >
          <span class="dot" aria-hidden="true"></span
          >{{ option.label | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    [role='radiogroup'] {
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-2);
    }

    button {
      display: inline-flex;
      align-items: center;
      gap: var(--bq-space-2);
      min-height: var(--bq-touch-target);
      padding-inline: var(--bq-space-3);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-pill);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-ui-label);
      font-weight: 500;
      cursor: pointer;
    }

    .dot {
      width: 0.75em;
      height: 0.75em;
      border: 2px solid currentcolor;
      border-radius: 50%;
    }

    [aria-checked='true'] {
      border-color: var(--bq-text-primary);
      background: var(--bq-text-primary);
      color: var(--bq-surface-page);
      font-weight: 600;

      .dot {
        background: currentcolor;
      }
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }
  `,
})
export class ChipGroupComponent<T> {
  /** Name of the group for screen readers, e.g. "Kind of scale". */
  public readonly label = input.required<string>();
  public readonly options = input.required<readonly ChoiceOption<T>[]>();
  public readonly value = model<T>();

  private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>('chip');

  /** The chip Tab reaches: the chosen one, else the first. */
  protected readonly focusable = computed(() => {
    const options = this.options();
    return options.some((option) => option.value === this.value())
      ? this.value()
      : options[0]?.value;
  });

  /** Focuses the chosen chip, e.g. after a question about it was cancelled. */
  public focus(): void {
    const at = this.options().findIndex(
      (option) => option.value === this.focusable(),
    );
    this.chips()[at]?.nativeElement.focus();
  }

  protected move(event: KeyboardEvent, at: number): void {
    const step = STEPS[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    const options = this.options();
    const rtl =
      getComputedStyle(event.target as Element).direction === 'rtl' &&
      (event.key === 'ArrowRight' || event.key === 'ArrowLeft');
    const next = (at + (rtl ? -step : step) + options.length) % options.length;
    this.value.set(options[next].value);
    this.chips()[next]?.nativeElement.focus();
  }
}

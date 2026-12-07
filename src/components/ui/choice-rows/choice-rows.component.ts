import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';

/** One choice; all texts come translated. A hint may hold more than one line (`\n`). */
export interface ChoiceRowsItem<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly disabled?: boolean;
}

let nextId = 0;

/**
 * Choices as rows of radio buttons (role="radio") in a card. Unlike an
 * ion-radio-group a choice is taken only on a tap, Space or Enter (WCAG
 * 3.2.2): the arrow keys, Home and End only move the focus. A disabled row
 * stays readable and focusable, so its hint (the reason) is heard.
 */
@Component({
  selector: 'app-choice-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rows" role="radiogroup" [attr.aria-label]="label() || null">
      @for (row of rows(); track row.value; let i = $index) {
        <div
          #choice
          class="row"
          role="radio"
          [class.disabled]="row.disabled"
          [attr.aria-checked]="row.value === value()"
          [attr.aria-disabled]="row.disabled ? 'true' : null"
          [attr.aria-describedby]="row.hint ? id + '-' + i : null"
          [attr.tabindex]="i === focused() ? 0 : -1"
          (click)="choose(i)"
          (keydown)="key($event)"
          (focus)="focusAt.set(i)"
        >
          <span class="mark" aria-hidden="true"></span>
          <span class="text">
            <span class="label">{{ row.label }}</span>
            @if (row.hint) {
              <span class="hint" [id]="id + '-' + i">{{ row.hint }}</span>
            }
          </span>
        </div>
      }
    </div>
  `,
  styles: `
    .rows {
      overflow: hidden;
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
    }

    .row {
      display: flex;
      align-items: flex-start;
      gap: var(--bq-space-3);
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-3) var(--bq-card-pad);
      color: var(--bq-text-primary);
      cursor: pointer;
    }

    .row + .row {
      border-top: 1px solid var(--bq-border-subtle);
    }

    .row:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    .row.disabled {
      cursor: default;
    }

    .row.disabled .label,
    .row.disabled .mark {
      opacity: 0.55;
    }

    .mark {
      flex: none;
      box-sizing: border-box;
      width: var(--bq-control-size);
      height: var(--bq-control-size);
      margin-top: 0.1em;
      border: var(--bq-control-border-width) solid var(--bq-control-border);
      border-radius: 50%;
    }

    [aria-checked='true'] .mark {
      border-color: var(--bq-text-primary);
      background: radial-gradient(
        circle,
        var(--bq-text-primary) 0 45%,
        transparent 48%
      );
    }

    .text {
      display: flex;
      flex-direction: column;
      gap: var(--bq-text-gap);
      min-width: 0;
    }

    .label {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-heading);
      overflow-wrap: break-word;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      white-space: pre-line;
      overflow-wrap: break-word;
    }
  `,
})
export class ChoiceRowsComponent<T> {
  public readonly rows = input.required<readonly ChoiceRowsItem<T>[]>();
  /** The chosen value; none is checked when it is not among the rows. */
  public readonly value = input<T>();
  /** The name of the group. */
  public readonly label = input('');
  /** A row was taken with a tap, Space or Enter. */
  public readonly chosen = output<T>();

  protected readonly id = `bq-choice-rows-${nextId++}`;
  protected readonly focusAt = signal<number | undefined>(undefined);
  private readonly choices = viewChildren<ElementRef<HTMLElement>>('choice');

  /** The row in the tab order: the focused one, else the chosen, else the first. */
  protected readonly focused = computed(() => {
    const at = this.focusAt();
    if (at !== undefined && at < this.rows().length) {
      return at;
    }
    const chosen = this.rows().findIndex((row) => row.value === this.value());
    return Math.max(chosen, 0);
  });

  /** Moves the focus to the chosen row, e.g. when a sheet opens. */
  public focusChosen(): void {
    const element = this.choices()[this.focused()]?.nativeElement;
    element?.scrollIntoView?.({ block: 'nearest' });
    element?.focus();
  }

  protected choose(index: number): void {
    const row = this.rows()[index];
    this.focusAt.set(index);
    if (row && !row.disabled) {
      this.chosen.emit(row.value);
    }
  }

  protected key(event: KeyboardEvent): void {
    const count = this.rows().length;
    const at = this.focused();
    const moves: Record<string, number> = {
      ArrowDown: (at + 1) % count,
      ArrowRight: (at + 1) % count,
      ArrowUp: (at - 1 + count) % count,
      ArrowLeft: (at - 1 + count) % count,
      Home: 0,
      End: count - 1,
    };
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.choose(at);
    } else if (event.key in moves && count > 0) {
      event.preventDefault();
      this.focusAt.set(moves[event.key]);
      this.choices()[moves[event.key]]?.nativeElement.focus();
    }
  }
}

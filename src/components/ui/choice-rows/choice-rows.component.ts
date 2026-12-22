import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChildren,
} from '@angular/core';

import { radioKeyTarget } from '../radio-keys/radio-keys';

/**
 * One row of a choice; `label` and `hint` are shown as they are, a hint may
 * hold more than one line (`\n`). A disabled row stays readable and
 * focusable, so its hint (the reason) is heard.
 */
export interface ChoiceRowsOption<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly disabled?: boolean;
}

let nextId = 0;

/**
 * A single choice as rows with a radio mark (V5 bqChoiceRows), for a sheet
 * or a choice that has no room for a pill. A tap, Space or Enter chooses a
 * row; the arrow keys only move the focus between the rows, so nothing is
 * chosen while a keyboard or switch control reads them (WCAG 3.2.2). Ionic's
 * radio group chooses on the arrow keys, which is why this is no
 * ion-radio-group. As a pill (`pill`) two short words stand side by side
 * like a segment, and turn into rows again where they no longer fit, e.g. at
 * large text sizes. A disabled row says why in its hint and chooses nothing.
 * Flush (`flush`), the rows stand on the sheet without a card, 48 high.
 */
@Component({
  selector: 'app-choice-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rows" role="radiogroup" [attr.aria-labelledby]="labelledBy()">
      @for (option of options(); track $index; let index = $index) {
        <!-- Named by its label, described by its hint: "Espresso, radio button", then the sentence. -->
        <div
          #row
          class="row"
          role="radio"
          [class.disabled]="option.disabled"
          [attr.aria-checked]="index === chosenIndex()"
          [attr.aria-disabled]="option.disabled ? 'true' : null"
          [attr.aria-labelledby]="id + '-l' + index"
          [attr.aria-describedby]="option.hint ? id + '-h' + index : null"
          [tabindex]="index === focusIndex() ? 0 : -1"
          (focus)="focusIndex.set(index)"
          (click)="choose(index)"
          (keydown)="key($event)"
        >
          <span class="mark" aria-hidden="true"></span>
          <span class="text">
            <span class="label" [id]="id + '-l' + index">{{
              option.label
            }}</span>
            @if (option.hint) {
              &ngsp;
              <span class="hint" [id]="id + '-h' + index">{{
                option.hint
              }}</span>
            }
          </span>
        </div>
      }
    </div>
  `,
  styleUrl: './choice-rows.component.scss',
  host: { '[class.pill]': 'pill()', '[class.flush]': 'flush()' },
})
export class ChoiceRowsComponent<T> {
  public readonly options = input.required<readonly ChoiceRowsOption<T>[]>();
  /** The chosen value. */
  public readonly value = input<T>();
  /** Id of the text that names the choice. */
  public readonly labelledBy = input<string | null>(null);
  /** Two short words side by side while they fit. */
  public readonly pill = input(false);
  /** Rows on the ground of a sheet, as wide as it, without a card. */
  public readonly flush = input(false);
  /** A row was chosen by a tap, Space or Enter, also the one chosen before. */
  public readonly chosen = output<T>();

  protected readonly id = `bq-choice-rows-${nextId++}`;
  private readonly rows = viewChildren<ElementRef<HTMLElement>>('row');

  protected readonly chosenIndex = computed(() =>
    this.options().findIndex((option) => option.value === this.value()),
  );
  /** The one row a Tab reaches: the chosen one, else the first. */
  protected readonly focusIndex = linkedSignal(() =>
    Math.max(0, this.chosenIndex()),
  );

  /** Brings the chosen row whole into view, e.g. when its sheet opens. */
  public reveal(): void {
    this.rows()[this.focusIndex()]?.nativeElement.scrollIntoView({
      block: 'nearest',
    });
  }

  /** Puts the focus on the row of `value`, else on the reachable one. */
  public focus(value?: T): void {
    const index = this.options().findIndex((option) => option.value === value);
    this.moveTo(index >= 0 ? index : this.focusIndex());
  }

  protected choose(index: number): void {
    this.focusIndex.set(index);
    const option = this.options()[index];
    if (!option.disabled) {
      this.chosen.emit(option.value);
    }
  }

  protected key(event: KeyboardEvent): void {
    const current = this.focusIndex();
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.choose(current);
      return;
    }
    const next = radioKeyTarget(event, current, this.options().length, {
      homeEnd: true,
      // A list down the page: left and right keep their meaning in RTL.
      rtl: false,
    });
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    this.moveTo(next);
  }

  private moveTo(index: number): void {
    this.focusIndex.set(index);
    this.rows()[index]?.nativeElement.focus();
  }
}

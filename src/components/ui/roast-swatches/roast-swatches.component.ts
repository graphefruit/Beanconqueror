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

import { chooseByKey, radioTabStop } from '../radio-keys/radio-keys';

const STAGES: readonly number[] = [1, 2, 3, 4, 5];

let nextId = 0;

/**
 * The roast degree as five fields of its colour, light to dark: the chosen
 * one gets a ring and a tick. A stored half degree (2.5, from the slider of
 * before) stands as a mark between its two fields, which name it, and stays
 * until a field is chosen. Tab reaches the chosen field, the arrow keys
 * choose a neighbour.
 */
@Component({
  selector: 'app-roast-swatches',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './roast-swatches.component.scss',
  template: `
    <!-- "· 2,5 von 5" stays with the label: no space to break at before it. -->
    <!-- The group is named by the label alone; its radios say what is chosen. -->
    <!-- prettier-ignore -->
    <span class="head"><span [id]="headId">{{ label() | translate }}</span><span class="value">&nbsp;<span aria-hidden="true">·&nbsp;</span>@if (valueText()) {<span>{{ 'A11Y.RANGE_VALUE_OF_MAX' | translate: headValue() }}</span>} @else {<span aria-hidden="true">–</span><span class="visually-hidden">{{ 'A11Y.CELL_EMPTY' | translate }}</span>}</span></span>
    <div
      class="fields"
      role="radiogroup"
      [attr.aria-labelledby]="headId"
      [attr.aria-describedby]="mark() === null ? null : keptId"
    >
      @for (stage of stages; track stage) {
        <button
          #field
          type="button"
          role="radio"
          [attr.data-stage]="stage"
          [attr.aria-checked]="stage === value()"
          [attr.aria-label]="names()[$index].key | translate: names()[$index]"
          [tabIndex]="stage === focusable() ? 0 : -1"
          (click)="value.set(stage)"
          (keydown)="move($event, $index)"
        >
          @if (stage === value()) {
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          }
          @if (stage === mark()) {
            <i class="mark" aria-hidden="true"></i>
          } @else if (stage === 1 && mark() === 0) {
            <i class="mark before" aria-hidden="true"></i>
          }
        </button>
      }
    </div>
    <span class="ends" aria-hidden="true"
      ><span>{{ 'BEAN_ROAST_RANGE_LIGHT' | translate }}</span
      ><span>{{ 'BEAN_ROAST_RANGE_DARK' | translate }}</span></span
    >
    @if (mark() !== null) {
      <span class="kept" [id]="keptId">{{
        'BEAN_ROAST_RANGE_HALF_KEPT' | translate
      }}</span>
    }
  `,
})
export class RoastSwatchesComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** 1 to 5; 0 for none; a half degree of before as it is stored. */
  public readonly value = model(0);
  /** The value as the form writes it, "2,5" in the language of the app; '' for none. */
  public readonly valueText = input('');

  protected readonly stages = STAGES;
  protected readonly headId = `bq-roast-swatches-${nextId++}`;
  protected readonly keptId = `${this.headId}-kept`;

  private readonly fields =
    viewChildren<ElementRef<HTMLButtonElement>>('field');

  /** The field a stored half degree follows, 0 before the first; null for none. */
  protected readonly mark = computed(() => {
    const value = this.value();
    return value > 0 && value < 5 && !Number.isInteger(value)
      ? Math.floor(value)
      : null;
  });

  protected readonly headValue = computed(() => ({
    value: this.valueText(),
    max: STAGES.length,
  }));

  /** The names of the fields; the two beside a mark say the stored value. */
  protected readonly names = computed(() => {
    const mark = this.mark();
    const value = this.valueText();
    return STAGES.map((stage) => {
      const beside = mark !== null && (stage === mark || stage === mark + 1);
      return {
        key: beside ? 'BEAN_ROAST_RANGE_STORED_AT' : 'A11Y.RANGE_VALUE_OF_MAX',
        stage,
        value: beside ? value : stage,
        max: STAGES.length,
      };
    });
  });

  /** The field Tab reaches: the chosen one, the one next to a mark, else the first. */
  protected readonly focusable = computed(() =>
    radioTabStop(STAGES, Math.max(1, Math.floor(this.value()))),
  );

  protected move(event: KeyboardEvent, at: number): void {
    chooseByKey(
      event,
      at,
      STAGES,
      (stage) => this.value.set(stage),
      this.fields(),
    );
  }
}

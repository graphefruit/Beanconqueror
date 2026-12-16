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

import { radioKeyTarget } from '../radio-keys/radio-keys';

const STAGES = [1, 2, 3, 4, 5] as const;

let nextId = 0;

/**
 * The roast degree as five fields of its colour, light to dark: the chosen
 * one gets a ring and a tick. A stored half degree (2.5, from the slider of
 * before) stands as a mark between its two fields and stays until a field
 * is tapped. Tab reaches the chosen field, the arrow keys choose a
 * neighbour.
 */
@Component({
  selector: 'app-roast-swatches',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './roast-swatches.component.scss',
  template: `
    <span class="head" [id]="headId"
      >{{ label() | translate }}&ngsp;<span class="value"
        ><span aria-hidden="true">·&ngsp;</span>{{ shownValue() }}</span
      ></span
    >
    <div class="fields" role="radiogroup" [attr.aria-labelledby]="headId">
      @for (stage of stages; track stage) {
        <button
          #field
          type="button"
          role="radio"
          [attr.data-stage]="stage"
          [attr.aria-checked]="stage === value()"
          [attr.aria-label]="
            'A11Y.RANGE_VALUE_OF_MAX' | translate: { value: stage, max: 5 }
          "
          [tabIndex]="stage === focusable() ? 0 : -1"
          (click)="value.set(stage)"
          (keydown)="move($event, $index)"
        >
          @if (stage === value()) {
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          }
          @if (stage === markAfter()) {
            <i class="mark" aria-hidden="true"></i>
          }
        </button>
      }
    </div>
    <span class="ends" aria-hidden="true"
      ><span>{{ 'BEAN_ROAST_RANGE_LIGHT' | translate }}</span
      ><span>{{ 'BEAN_ROAST_RANGE_DARK' | translate }}</span></span
    >
    @if (markAfter()) {
      <span class="kept">{{ 'BEAN_ROAST_RANGE_HALF_KEPT' | translate }}</span>
    }
  `,
})
export class RoastSwatchesComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** 1 to 5; 0 for none; a half degree of before as it is stored. */
  public readonly value = model(0);
  /**
   * The value as the form writes it, "2,5 of 5" in the language of the
   * app; "–" without one.
   */
  public readonly valueText = input('');

  protected readonly stages = STAGES;
  protected readonly headId = `bq-roast-swatches-${nextId++}`;

  private readonly fields =
    viewChildren<ElementRef<HTMLButtonElement>>('field');

  protected readonly shownValue = computed(() => this.valueText() || '–');

  /** The field the mark of a half degree follows; 0 for none. */
  protected readonly markAfter = computed(() => {
    const value = this.value();
    return value > 1 && value < 5 && !Number.isInteger(value)
      ? Math.floor(value)
      : 0;
  });

  /** The field Tab reaches: the chosen one, the one before a mark, else the first. */
  protected readonly focusable = computed(() =>
    Math.min(5, Math.max(1, Math.floor(this.value()))),
  );

  protected move(event: KeyboardEvent, at: number): void {
    const next = radioKeyTarget(event, at, STAGES.length);
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    this.value.set(STAGES[next]);
    this.fields()[next]?.nativeElement.focus();
  }
}

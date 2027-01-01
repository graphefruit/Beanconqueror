import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChildren,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../cell-grid/large-text';
import { chooseByKey, radioTabStop } from '../radio-keys/radio-keys';

/** A group of what the page shows, e.g. "Espresso 12". */
export interface FilterStripOption {
  readonly value: string;
  /** Shown as it is. */
  readonly label: string;
  /** How many entries it holds now. */
  readonly count: number;
}

/**
 * The groups of a page as one line of chips, to see only one of them: "All 48" first, then
 * each with how many it holds. The line scrolls sideways, fades out at its end and stays
 * below the head while the page scrolls; at large text it wraps and scrolls away. Tab
 * reaches the chosen chip, the arrow keys choose a neighbour. A page shows it from two
 * groups on.
 */
@Component({
  selector: 'app-filter-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './filter-strip.component.scss',
  host: { '[class.large]': 'large()' },
  template: `
    <div class="line" role="radiogroup" [attr.aria-label]="label()">
      @for (option of shown(); track option.value) {
        <button
          #chip
          type="button"
          role="radio"
          [attr.aria-checked]="option.value === value()"
          [tabIndex]="option.value === focusable() ? 0 : -1"
          (click)="value.set(option.value)"
          (keydown)="move($event, $index)"
        >
          @let words = option.label || ('LIST_FILTER_ALL' | translate);
          <span
            >{{ words }}&ngsp;<span class="count">{{
              option.count
            }}</span></span
          >
          <!-- As wide as the chosen chip is, whose words are bolder, so none moves. -->
          <span class="chosen" aria-hidden="true" [attr.data-text]="words"
            ><span class="count" [attr.data-text]="option.count"></span
          ></span>
        </button>
      }
    </div>
  `,
})
export class FilterStripComponent {
  /** What the choice does, for screen readers: "Filter by style". */
  public readonly label = input.required<string>();
  public readonly options = input.required<readonly FilterStripOption[]>();
  /** The chosen group; empty for all. */
  public readonly value = model('');

  protected readonly large = largeTextOfApp();
  protected readonly shown = computed<readonly FilterStripOption[]>(() => {
    const options = this.options();
    const all = options.reduce((sum, option) => sum + option.count, 0);
    return [{ value: '', label: '', count: all }, ...options];
  });
  private readonly values = computed(() =>
    this.shown().map((option) => option.value),
  );
  protected readonly focusable = computed(() =>
    radioTabStop(this.values(), this.value()),
  );
  private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>('chip');

  public constructor() {
    // The choice comes out from under the edge, with a part of its neighbours.
    let before = '';
    afterRenderEffect(() => {
      const value = this.value();
      if (value !== before) {
        before = value;
        this.chips()[
          this.values().indexOf(value)
        ]?.nativeElement.scrollIntoView({ block: 'nearest', inline: 'center' });
      }
    });
  }

  protected move(event: KeyboardEvent, at: number): void {
    chooseByKey(
      event,
      at,
      this.values(),
      (value) => this.value.set(value),
      this.chips(),
    );
  }
}

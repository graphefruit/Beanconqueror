import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../cell-grid/large-text';

/** A value with its label, a translation key; '–' stands for no value. */
export interface ValuePair {
  readonly label: string;
  readonly value: string;
  /** Small behind a number: "g". */
  readonly unit?: string;
  /** The value as a screen reader says it, e.g. with its unit in words. */
  readonly said?: string;
  /** A rating: a star in brass leads the number. */
  readonly star?: boolean;
  /** A date, which is text: the digits font is for figures. */
  readonly date?: boolean;
}

/**
 * Values side by side, each a small label over the value, without boxes. At
 * large text sizes they move below each other instead of being cut off. In the dark head of a
 * detail (`inHead`, in the place `[bqBelow]` of `app-detail-head`) up to three stand large over
 * their labels, a line between them.
 */
@Component({
  selector: 'app-value-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './value-row.component.scss',
  host: {
    '[class.head]': 'inHead()',
    '[class.large]': 'large()',
  },
  template: `
    @for (pair of values(); track pair.label) {
      <span class="pair">
        <span class="label">{{ pair.label | translate }}</span>
        <!-- prettier-ignore -->
        <span class="value" [class.date]="pair.date"><span [attr.aria-hidden]="pair.said ? 'true' : null">@if (pair.star) {<span class="star">★</span>&ngsp;}@if (pair.unit) {<span class="bq-figure">{{ pair.value }}<small>&#160;{{ pair.unit }}</small></span>} @else {{{ pair.value }}}</span>@if (pair.said) {<span class="visually-hidden">{{ pair.said }}</span>}</span>
      </span>
    }
  `,
})
export class ValueRowComponent {
  public readonly values = input.required<readonly ValuePair[]>();
  public readonly inHead = input(false, { transform: booleanAttribute });

  private readonly largeText = largeTextOfApp();
  protected readonly large = computed(() => this.inHead() && this.largeText());
}

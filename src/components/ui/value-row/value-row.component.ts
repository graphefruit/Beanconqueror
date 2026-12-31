import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/** A value with its label, a translation key; '–' stands for no value. */
export interface ValuePair {
  readonly label: string;
  readonly value: string;
  /** The value as a screen reader says it, e.g. with its unit in words. */
  readonly said?: string;
  /** A rating: a star in brass leads the number. */
  readonly star?: boolean;
  /** A date, which is text: the digits font is for figures. */
  readonly date?: boolean;
}

/**
 * Values side by side, each a small label over the value, without boxes. At
 * large text sizes they move below each other instead of being cut off.
 */
@Component({
  selector: 'app-value-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './value-row.component.scss',
  template: `
    @for (pair of values(); track pair.label) {
      <span class="pair">
        <span class="label">{{ pair.label | translate }}</span>
        @if (pair.said) {
          <span class="value" [class.date]="pair.date"
            ><span aria-hidden="true">{{ pair.value }}</span
            ><span class="visually-hidden">{{ pair.said }}</span></span
          >
        } @else {
          <!-- prettier-ignore -->
          <span class="value" [class.date]="pair.date">@if (pair.star) {<span class="star">★</span>&ngsp;}{{ pair.value }}</span>
        }
      </span>
    }
  `,
})
export class ValueRowComponent {
  public readonly values = input.required<readonly ValuePair[]>();
}

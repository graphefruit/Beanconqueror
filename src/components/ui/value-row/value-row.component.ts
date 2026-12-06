import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/** A value with its label, a translation key; '–' stands for no value. */
export interface ValuePair {
  readonly label: string;
  readonly value: string;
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
        <span class="value">{{ pair.value }}</span>
      </span>
    }
  `,
})
export class ValueRowComponent {
  public readonly values = input.required<readonly ValuePair[]>();
}

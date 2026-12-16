import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

let nextId = 0;

/**
 * A single value of a form as a row: its label at the start, the value (the
 * projected control: a field, a switch, stars, a segment) at the end. Both
 * stay side by side while they fit; else, and at large text sizes, the
 * value moves below the label. The control takes its name from the label
 * through `labelId`.
 */
@Component({
  selector: 'app-field-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './field-row.component.scss',
  template: `
    <div class="amount">
      <span class="amount-label" [id]="labelId">{{ label() | translate }}</span>
      <span class="amount-in"><ng-content /></span>
    </div>
  `,
})
export class FieldRowComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();

  /** The id of the label, for the `aria-labelledby` of the control. */
  public readonly labelId = `bq-field-row-${nextId++}`;
}

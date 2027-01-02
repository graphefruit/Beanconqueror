import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOf } from '../cell-grid/large-text';
import { RecognisedMarkComponent } from '../recognised-mark/recognised-mark.component';

let nextId = 0;

/**
 * A single value of a form as a row: its label at the start, the value (the
 * projected control: a field, a switch, stars, a segment) at the end. Both
 * stay side by side while they fit; else the value moves below the label,
 * and at large text it always stands below it. The control takes its name
 * from the label through `labelId`.
 */
@Component({
  selector: 'app-field-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RecognisedMarkComponent, TranslatePipe],
  styleUrl: './field-row.component.scss',
  host: { '[class.strong]': 'strong()' },
  template: `
    <div #row class="amount" [class.stacked]="stacked()">
      <!-- prettier-ignore -->
      <span class="amount-label" [class.marked]="recognised()"><span [id]="labelId">{{ label() | translate }}</span>@if (note()) {<span class="note">&nbsp;·&nbsp;{{ note() | translate }}</span>}@if (recognisedId(); as id) {<app-recognised-mark [id]="id" />}</span>
      <span class="amount-in"><ng-content /></span>
    </div>
  `,
})
export class FieldRowComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();
  /** Translation key of a quiet word after the label, e.g. "not given". */
  public readonly note = input('');

  /** An import filled the value in; the label says so at its end. */
  public readonly recognised = input(false);

  /** Its name is as large as that of a switch in a row above or below it. */
  public readonly strong = input(false, { transform: booleanAttribute });

  /** The id of the label, for the `aria-labelledby` of the control. */
  public readonly labelId = `bq-field-row-${nextId++}`;

  /** The id of that word, for the `aria-describedby` of the control; null without it. */
  public readonly recognisedId = computed(() =>
    this.recognised() ? `${this.labelId}-recognised` : null,
  );

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  // The text size changes the size of the row, so it is measured there.
  protected readonly stacked = largeTextOf(() => this.row().nativeElement);
}

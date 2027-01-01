import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Boxes of a form (`app-cell`, `.bq-pick`), also in components of their own
 * whose host is `display: contents`: as many side by side as fit at the text
 * size, one that does not fit in a row of its own, and those left over share
 * theirs. That is up to the styles alone; nothing is measured.
 */
@Component({
  selector: 'app-cell-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="grid"><ng-content /></div>`,
  host: { '[style.--columns]': 'maxColumns()' },
  styles: `
    :host {
      display: block;
    }

    /* A box is at least seven times the text size wide, and at least its share
       of a row of all columns. A pixel less, or rounding might break the row. */
    .grid {
      --share: calc(
        (100% - (var(--columns) - 1) * var(--bq-field-gap)) / var(--columns)
      );
      --bq-box-width: max(7em, var(--share) - 1px);
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-field-gap);
      font-size: var(--bq-type-body);
    }
  `,
})
export class CellGridComponent {
  /** The most columns on a wide screen; 2 keeps pairs of values in their rows. */
  public readonly maxColumns = input(4);
}

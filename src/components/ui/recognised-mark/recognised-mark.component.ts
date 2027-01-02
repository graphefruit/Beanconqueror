import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The word "recognised" in brass at the end of the label of a value an import
 * filled in, said as ", recognised" as part of the label. In a line that wraps
 * it goes below the label where both do not fit.
 */
@Component({
  selector: 'app-recognised-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<span class="visually-hidden">, </span
    >{{ 'A11Y.CELL_RECOGNISED' | translate }}`,
  styles: `
    :host {
      flex: none;
      margin-inline-start: auto;
      color: var(--bq-brass);
      font-weight: 600;
    }
  `,
})
export class RecognisedMarkComponent {}

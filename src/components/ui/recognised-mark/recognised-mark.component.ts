import { ChangeDetectionStrategy, Component } from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

/**
 * The tick after the label of a value an import filled in, said as
 * ", recognised" as part of the label.
 */
@Component({
  selector: 'app-recognised-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" /></svg
    ><span class="visually-hidden"
      >, {{ 'A11Y.CELL_RECOGNISED' | translate }}</span
    >`,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      align-self: center;
    }

    svg {
      width: 1em;
      height: 1em;
      fill: none;
      stroke: var(--bq-text-accent);
      stroke-width: 2.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class RecognisedMarkComponent {}

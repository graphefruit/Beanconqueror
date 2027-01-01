import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import {
  CardSignComponent,
  CardSignKind,
} from '../../../components/ui/card-marks/card-marks.component';

/** A part of a line of the card, with the sign of its state. */
export interface BeanLinePart {
  readonly text: string;
  readonly sign?: CardSignKind;
  /** A short word that is never hyphenated: "angebrochen". */
  readonly whole?: boolean;
}

/**
 * A line of a bean card in parts, "❄ Gefroren · K7 · Kaffeewerk Süd", which wraps between all
 * words and never starts with a dot. Only shown: the card says it with its name.
 */
@Component({
  selector: 'app-bean-card-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardSignComponent],
  host: { 'aria-hidden': 'true', class: 'parts' },
  styles: `
    :host {
      min-width: 0;
      font-size: var(--bean-line-size, var(--bq-type-caption));
      line-height: 1.35;
      color: var(--bq-text-secondary);
      overflow-wrap: anywhere;
    }

    /* The sign of a state stays with its word. */
    .signed {
      white-space: nowrap;
    }

    .whole {
      hyphens: manual;
    }
  `,
  template: `<!-- prettier-ignore -->
    @for (part of parts(); track $index; let last = $last) {<span [class.signed]="!!part.sign" [class.whole]="part.whole">@if (part.sign) {<app-card-sign [kind]="part.sign" [word]="false" />}{{ part.text }}@if (!last) {&#160;·}</span>{{ last ? '' : ' ' }}}`,
})
export class BeanCardLineComponent {
  public readonly parts = input.required<readonly BeanLinePart[]>();
}

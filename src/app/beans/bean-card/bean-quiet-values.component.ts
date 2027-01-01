import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { BeanCardCell } from './bean-card-texts';
import { RoastSwatchComponent } from './roast-swatch.component';

/** Values that say by themselves what they are; the others stand behind their name. */
const SPEAKING: readonly string[] = [
  'roast',
  'beanMix',
  'bean_roasting_type',
  'aromatics',
  'cost',
];
/** A longer text wraps within the line. */
const LONG = 28;

/**
 * The values of a bean card in one quiet line, "Röstgrad 3,5 · Single Origin · 34,00 €", the
 * numbers in the ink of the card. A term-value list: a name that is not shown is still said.
 */
@Component({
  selector: 'app-bean-quiet-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RoastSwatchComponent],
  styles: `
    :host {
      display: block;
    }

    dl {
      margin: 0;
      font-size: var(--bq-type-label);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-secondary);
    }

    dl > div {
      display: inline;
      white-space: nowrap;
    }

    .long {
      white-space: normal;
      overflow-wrap: anywhere;
    }

    :host-context(.large) dl > div {
      white-space: normal;
    }

    dl > div:not(:last-child)::after {
      content: '\\00a0·';
    }

    dt,
    dd {
      display: inline;
      margin: 0;
    }

    .figure {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--bq-text-primary);
    }
  `,
  template: `<!-- prettier-ignore -->
    <dl>@for (cell of cells(); track cell.key) {<div [class.long]="cell.shown.length > longFrom" [attr.data-key]="cell.key"><dt [class.visually-hidden]="speaking.includes(cell.key)">{{ cell.label }}&#32;</dt><dd [class.figure]="!!cell.figure">@if (cell.roast; as degree) {<app-roast-swatch [degree]="degree" />}{{ cell.shown }}</dd></div>{{ ' ' }}}</dl>`,
})
export class BeanQuietValuesComponent {
  public readonly cells = input.required<readonly BeanCardCell[]>();

  protected readonly speaking = SPEAKING;
  protected readonly longFrom = LONG;
}

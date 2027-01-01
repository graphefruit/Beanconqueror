import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { RestBarComponent } from '../../../components/ui/rest-bar/rest-bar.component';
import { BeanRestLine } from './bean-card-texts';

/**
 * The rest of a bag below the head of a bean card: "213 g von 250 g" over a bar filled
 * in proportion, red from a quarter left and in the colour of ice while frozen; several
 * portions with their grams, without a bar. Only shown: the card says it with its name.
 * `small` keeps both in one line for the compact view; `large` stands in the head of the
 * details, with how many brews the rest is enough for at the end.
 */
@Component({
  selector: 'app-bean-rest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RestBarComponent],
  styles: `
    /* 14, the amount 22 in the digits font, the bag quieter; the bar 4 below. */
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--bq-space-1);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      font-variant-numeric: tabular-nums;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: calc(var(--bq-space-1) / 2) var(--bq-space-3);
    }

    /* The rest keeps one line; the bag after it moves below it where the
       card is too narrow, as at 200 % on a small phone. */
    .strong {
      font-weight: 600;
      color: var(--bq-text-primary);
      white-space: nowrap;
    }

    .bq-figure {
      font-size: var(--bq-type-card-value);
    }

    :host(.low) .strong {
      color: var(--bq-text-accent);
    }

    .quiet,
    .side {
      color: var(--bq-text-secondary);
    }

    :host(.missing) .quiet {
      font-style: italic;
    }

    :host(.small) {
      flex-flow: row wrap;
      align-items: center;
      gap: 0 var(--bq-space-3);

      .bq-figure {
        font-size: var(--bq-type-lead);
      }

      app-rest-bar {
        flex: 1;
        min-width: 4em;
        max-width: 150px;
        margin-inline-start: auto;
      }
    }

    :host(.large) {
      gap: calc(var(--bq-space-1) * 1.5);

      .bq-figure {
        font-size: var(--bq-type-head-value);
      }
    }
  `,
  host: {
    '[class.large]': 'large()',
    '[class.small]': 'small() && !largeText()',
    '[class.low]': 'rest().low',
    '[class.missing]': '!rest().portions && rest().share === undefined',
  },
  template: `
    <span class="row">
      <span class="text">
        @if (rest().figure; as figure) {
          <!-- prettier-ignore -->
          <span class="strong bq-figure">{{ figure.number }}<small>&#160;{{ figure.unit }}</small></span>
        } @else if (rest().strong) {
          <span class="strong">{{ strong() }}</span>
        }
        @if (rest().quiet) {
          <span class="quiet">{{ quiet() }}</span>
        }
      </span>
      @if (rest().side; as side) {
        <span class="side">{{ side }}</span>
      }
    </span>
    @if (rest().share !== undefined) {
      <app-rest-bar [value]="rest().share" [tone]="tone()" [large]="large()" />
    }
  `,
})
export class BeanRestComponent {
  public readonly rest = input.required<BeanRestLine>();
  /** In the head of the details. */
  public readonly large = input(false, { transform: booleanAttribute });
  /** In one line, for the compact view. */
  public readonly small = input(false);

  /** Each takes a line of its own. */
  protected readonly largeText = largeTextOfApp();

  protected readonly tone = computed(() => {
    const { frozen, low } = this.rest();
    return frozen ? 'frozen' : low ? 'low' : 'plain';
  });
  /** "leer ·" where a note on the bag follows. */
  protected readonly strong = computed(() => {
    const { strong, dot } = this.rest();
    return dot ? `${strong}\u00a0·` : strong;
  });
  /** The space before the note belongs to it, so the two keep one line. */
  protected readonly quiet = computed(() => {
    const { strong, quiet } = this.rest();
    return strong ? ` ${quiet}` : quiet;
  });
}

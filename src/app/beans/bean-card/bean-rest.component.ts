import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { RestBarComponent } from '../../../components/ui/rest-bar/rest-bar.component';
import { ValueText } from '../../../stores/core/value-text';
import {
  BeanCardLineComponent,
  BeanLinePart,
} from './bean-card-line.component';
import { BeanRestLine } from './bean-card-texts';

/**
 * What is left of a bag and its age below the head of a bean card: "213 g von 250 g" and
 * "14 Tage alt" over a bar filled in proportion, red from a quarter left and in the colour
 * of ice while frozen, a piece for each of several portions. Only shown: the card says it
 * with its name. `small` keeps age, a short bar and the rest in one line for the compact
 * view, where a frozen bean has its `state` in the place of the age; `large` stands in the
 * head of the details, with how many brews the rest is enough for at the end.
 */
@Component({
  selector: 'app-bean-rest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BeanCardLineComponent, RestBarComponent],
  styles: `
    /* 14, the amounts 22 in the digits font, the bag quieter; the bar 4 below. */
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

    .age {
      color: var(--bq-text-primary);
    }

    .bq-figure {
      font-size: var(--bq-type-card-value);
    }

    .quiet,
    .side {
      color: var(--bq-text-secondary);
    }

    .low {
      white-space: nowrap;
      font-weight: 600;
      color: var(--bq-text-accent);
    }

    .state {
      hyphens: manual;
    }

    :host(.missing) .quiet {
      font-style: italic;
    }

    :host(.small) {
      flex-flow: row wrap;
      align-items: center;
      gap: 0 calc(var(--bq-space-1) * 2.5);

      .row {
        display: contents;
      }

      .text {
        order: 3;
        margin-inline-start: auto;
      }

      .text .bq-figure {
        font-size: var(--bq-type-lead);
      }

      .age .bq-figure {
        font-size: var(--bq-type-body);
      }

      app-rest-bar {
        order: 2;
        flex: 1;
        min-width: 4em;
        max-width: 150px;
        height: calc(var(--bq-space-1) * 1.75);
        margin-inline-start: auto;
      }
    }

    :host(.small.barred:not(.wrapped)) .text {
      margin-inline-start: 0;
    }

    /* The bar takes the line below both. */
    :host(.small.wrapped) app-rest-bar {
      order: 4;
      flex-basis: 100%;
      max-width: none;
    }

    /* The word behind the days moves below them where the card is too narrow, in a line
       as high as its letters, not as the larger number. */
    :host(.wrapped) .age .bq-figure {
      display: inline-block;
      line-height: 0.8;
      white-space: normal;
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
    '[class.small]': 'small()',
    '[class.barred]': 'rest()?.share !== undefined',
    '[class.wrapped]': 'largeText()',
    '[class.missing]': '!!rest() && !rest().strong',
  },
  template: `
    <span class="row">
      @if (rest(); as rest) {
        <!-- prettier-ignore -->
        <span class="text">@if (rest.figure; as figure) {<span class="strong bq-figure">{{ figure.number }}<small>&#160;{{ figure.unit }}</small></span>} @else if (rest.strong) {<span class="strong">{{ rest.strong }}</span>}@if (rest.quiet) {<span class="quiet">{{ rest.strong ? ' ' : '' }}{{ rest.quiet }}</span>}@if (rest.note) {<span class="quiet">&#160;· <span class="state" [class.low]="rest.low && rest.share > 0">{{ rest.note }}</span></span>}</span>
        @if (rest.side; as side) {
          <span class="side">{{ side }}</span>
        }
      }
      @if (age(); as age) {
        <!-- prettier-ignore -->
        <span class="age">@if (age.figure; as figure) {<span class="bq-figure">{{ figure.number }}<small>&#160;{{ figure.unit }}</small></span>} @else {{{ age.shown }}}</span>
      } @else if (state().length > 0) {
        <app-bean-card-line [parts]="state()" />
      }
    </span>
    @if (rest()?.parts; as parts) {
      @if (!small()) {
        <app-rest-bar [parts]="parts" [tone]="tone()" [large]="large()" />
      }
    } @else if (rest()?.share !== undefined) {
      <app-rest-bar [value]="rest().share" [tone]="tone()" [large]="large()" />
    }
  `,
})
export class BeanRestComponent {
  /** None where the card only has the age to show. */
  public readonly rest = input<BeanRestLine | undefined>();
  /** "14 Tage alt", "14 Tage alt · pausiert". */
  public readonly age = input<ValueText | undefined>();
  /** Without an age: the state of a frozen bean. */
  public readonly state = input<readonly BeanLinePart[]>([]);
  /** In the head of the details. */
  public readonly large = input(false, { transform: booleanAttribute });
  /** In one line, for the compact view. */
  public readonly small = input(false);

  protected readonly largeText = largeTextOfApp();

  protected readonly tone = computed(() => {
    const { frozen, low } = this.rest();
    return frozen ? 'frozen' : low ? 'low' : 'plain';
  });
}

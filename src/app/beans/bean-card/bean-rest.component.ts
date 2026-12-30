import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { snowOutline } from 'ionicons/icons';

import { BeanRestLine } from './bean-card-texts';

/**
 * The rest of a bag below the head of a bean card: four segments filled in
 * proportion to the rest and "213 g von 250 g", red from a quarter left; a
 * frozen bag its portions with their grams, a frozen bean what is left of
 * it, each after a snowflake. Only shown: the card says it with its name. `large`
 * spreads it over the width of the head of the details, with how many
 * brews the rest is enough for at the end.
 */
@Component({
  selector: 'app-bean-rest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styles: `
    /* 14, the rest 600, the bag quieter; segments of 20 by 6, 4 apart. */
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: calc(var(--bq-space-1) / 2) var(--bq-space-2);
      min-height: calc(var(--bq-space-4) + var(--bq-space-1));
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      font-variant-numeric: tabular-nums;
    }

    /* The snowflake the size of the text, in its colour. */
    .frozen {
      flex: none;
      font-size: var(--bq-type-body);
      color: var(--bq-text-primary);
    }

    .bars {
      display: flex;
      flex: none;
      gap: var(--bq-space-1);
    }

    /* An empty segment is drawn by its edge, 3:1 against the card; the
       rest fills it from the start. */
    .bars i {
      display: block;
      overflow: hidden;
      width: calc(var(--bq-space-4) + var(--bq-space-1));
      height: calc(var(--bq-space-1) * 1.5);
      border-radius: calc(var(--bq-space-1) * 0.75);
      box-shadow: inset 0 0 0 1px var(--bq-border-strong);
    }

    .bars b {
      display: block;
      inline-size: calc(var(--fill) * 100%);
      block-size: 100%;
      background: var(--bq-text-secondary);
    }

    :host(.low) .bars i {
      box-shadow: inset 0 0 0 1px var(--bq-text-accent);
    }

    :host(.low) .bars b {
      background: var(--bq-text-accent);
    }

    /* High contrast takes edges drawn by a shadow and fills away. */
    @media (forced-colors: active) {
      .bars i {
        border: 1px solid CanvasText;
        box-shadow: none;
      }

      .bars b {
        forced-color-adjust: none;
        background: CanvasText;
      }
    }

    .strong {
      font-weight: 600;
      color: var(--bq-text-primary);
    }

    :host(.low) .strong {
      color: var(--bq-text-accent);
    }

    .quiet {
      color: var(--bq-text-secondary);
    }

    :host(.missing) .quiet {
      font-style: italic;
    }

    /* The rest keeps one line; the bag after it moves below it where the
       card is too narrow, as at 200 % on a small phone. */
    .strong {
      white-space: nowrap;
    }

    /* Large in the details: the segments over the width, the rest 20/600. */
    :host(.large) {
      flex-direction: column;
      align-items: stretch;
      gap: var(--bq-space-2);
      font-size: var(--bq-type-body);
    }

    :host(.large) .bars {
      gap: calc(var(--bq-space-1) * 1.5);
    }

    /* The rest and, at the end, how many brews it is enough for, 14; on a
       narrow head the two wrap 2 apart. */
    .row {
      display: contents;
    }

    :host(.large) .row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: calc(var(--bq-space-1) / 2) var(--bq-space-3);
    }

    .side {
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    :host(.large) .bars i {
      flex: 1;
      width: auto;
    }

    :host(.large) .strong {
      font-size: var(--bq-type-value-large);
    }
  `,
  host: {
    '[class.large]': 'large()',
    '[class.low]': 'rest().low',
    '[class.missing]': '!rest().portions && !rest().fills',
  },
  template: `
    @if (rest().frozen) {
      <ion-icon class="frozen" name="snow-outline" aria-hidden="true" />
    }
    @if (rest().fills; as fills) {
      <span class="bars">
        @for (fill of fills; track $index) {
          <i><b [style.--fill]="fill"></b></i>
        }
      </span>
    }
    <span class="row">
      <span class="text">
        @if (rest().strong) {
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
  `,
})
export class BeanRestComponent {
  public readonly rest = input.required<BeanRestLine>();
  /** In the head of the details: over the width, the rest larger. */
  public readonly large = input(false, { transform: booleanAttribute });

  public constructor() {
    addIcons({ snowOutline });
  }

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

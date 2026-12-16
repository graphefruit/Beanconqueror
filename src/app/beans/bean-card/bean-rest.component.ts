import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { snowOutline } from 'ionicons/icons';

import { BeanRestLine } from './bean-card-texts';

const SEGMENTS = [1, 2, 3, 4] as const;

/**
 * The rest of a bag below the head of a bean card: four segments and
 * "213 g von 250 g", red from a quarter left; a frozen bag its portions
 * with their grams. Only shown: the card says it with its name.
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

    .bars {
      display: flex;
      flex: none;
      gap: var(--bq-space-1);
    }

    /* An empty segment is drawn by its edge, 3:1 against the card. */
    .bars i {
      display: block;
      width: calc(var(--bq-space-4) + var(--bq-space-1));
      height: calc(var(--bq-space-1) * 1.5);
      border-radius: calc(var(--bq-space-1) * 0.75);
      box-shadow: inset 0 0 0 1px var(--bq-border-strong);
    }

    .bars i.on {
      background: var(--bq-text-secondary);
      box-shadow: none;
    }

    :host(.low) .bars i {
      box-shadow: inset 0 0 0 1px var(--bq-text-accent);
    }

    :host(.low) .bars i.on {
      background: var(--bq-text-accent);
      box-shadow: none;
    }

    .snow {
      flex: none;
      font-size: var(--bq-space-4);
      color: var(--bq-text-secondary);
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

    .text {
      white-space: nowrap;
    }
  `,
  host: {
    '[class.low]': 'rest().low',
    '[class.missing]': '!rest().frozen && rest().level === undefined',
  },
  template: `
    @if (rest().frozen) {
      <ion-icon class="snow" name="snow-outline" aria-hidden="true" />
    } @else if (rest().level !== undefined) {
      <span class="bars">
        @for (segment of segments; track segment) {
          <i [class.on]="segment <= (rest().level ?? 0)"></i>
        }
      </span>
    }
    <span class="text">
      @if (rest().strong) {
        <span class="strong">{{ strong() }}</span>
      }
      @if (rest().quiet) {
        <span class="quiet">{{ quiet() }}</span>
      }
    </span>
  `,
})
export class BeanRestComponent {
  public readonly rest = input.required<BeanRestLine>();

  protected readonly segments = SEGMENTS;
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

  public constructor() {
    addIcons({ snowOutline });
  }
}

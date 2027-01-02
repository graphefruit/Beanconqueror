import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { RestBarComponent } from '../../components/ui/rest-bar/rest-bar.component';
import { numberText } from '../../stores/core/number-text';
import { countFigure } from '../../stores/core/value-text';
import { EquipmentWording } from './equipment-wording';

/** Something used in brews, and in how many. */
export interface BrewShare {
  readonly uuid: string;
  readonly name: string;
  readonly brews: number;
}

/**
 * In the card of a detail what was used and how often, e.g. the accessories of a method:
 * the name, its brews at the end of the line and below both a bar as long as its share of
 * the most used one.
 */
@Component({
  selector: 'app-brew-shares',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RestBarComponent],
  styles: `
    ul {
      display: grid;
      gap: calc(var(--bq-space-3) + var(--bq-space-1) / 2);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0 var(--bq-space-3);
      line-height: 1.3;
    }

    .name {
      flex: 1 1 min-content;
      min-width: min(100%, 5em);
      overflow-wrap: anywhere;
    }

    .bq-figure {
      font-size: var(--bq-type-lead);
    }

    app-rest-bar {
      margin-block-start: var(--bq-space-1);
    }
  `,
  template: `
    <ul [attr.aria-label]="label()">
      @for (row of rows(); track row.uuid) {
        <li>
          <span class="line">
            <span class="name">{{ row.name }}</span><span
              class="visually-hidden"
              >,
            </span>
            <!-- prettier-ignore -->
            <span class="bq-figure">{{ row.figure.number }} <small>{{ row.figure.unit }}</small></span>
          </span>
          <app-rest-bar whole [value]="row.share" />
        </li>
      }
    </ul>
  `,
})
export class BrewSharesComponent {
  private readonly words = inject(EquipmentWording);

  /** What they are: "Accessories". */
  public readonly label = input.required<string>();
  public readonly shares = input.required<readonly BrewShare[]>();

  protected readonly rows = computed(() => {
    const shares = this.shares();
    const most = Math.max(...shares.map((share) => share.brews));
    return shares.map((share) => ({
      ...share,
      share: most > 0 ? share.brews / most : 0,
      figure: this.figure(share.brews),
    }));
  });

  /** "312 brews": the number, and the word behind it. */
  private figure(brews: number) {
    const number = numberText(brews, this.words.language(), { max: 0 });
    const text = this.words.brews(brews);
    return countFigure(text, number)?.figure ?? { number: text, unit: '' };
  }
}

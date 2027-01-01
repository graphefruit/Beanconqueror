import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { FlavorListComponent } from '../../../components/ui/flavor-list/flavor-list.component';
import { RoastSwatchComponent } from '../../../components/ui/roast-swatch/roast-swatch.component';
import { BeanValueGroup } from './bean-card-texts';

/**
 * The values of a bean card in the detailed view by subject: the name of each at the start,
 * its values beside it in two columns, a single short one in the line of its own name. On a
 * narrow card and with large text the name stands above.
 */
@Component({
  selector: 'app-bean-value-groups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FlavorListComponent, IonIcon, RoastSwatchComponent, TranslatePipe],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

    .group {
      display: grid;
      grid-template-columns: 108px minmax(0, 1fr);
      gap: 0 var(--bq-space-3);
      padding-block: var(--bq-space-2);
      border-block-start: 1px solid var(--bq-card-line);
    }

    .name {
      display: flex;
      gap: calc(var(--bq-space-1) * 1.5);
      align-items: flex-start;
      min-width: 0;
      font-size: var(--bq-type-caption);
      font-weight: 500;
      line-height: var(--bq-leading-heading);
      color: var(--bq-text-secondary);
    }

    .name ion-icon {
      flex: none;
      font-size: 1.0625rem;
      color: var(--bq-brass);
    }

    .name span {
      min-width: 0;
      hyphens: auto;
      overflow-wrap: anywhere;
    }

    dl {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr);
      gap: calc(var(--bq-space-1) * 1.5) var(--bq-space-2);
      margin: 0;
      line-height: var(--bq-leading-heading);
    }

    .wide {
      grid-column: 1 / -1;
    }

    dt {
      font-size: var(--bq-type-label);
      color: var(--bq-text-secondary);
      hyphens: auto;
    }

    dd {
      margin: 0;
      font-size: var(--bq-type-group);
      font-weight: 600;
      color: var(--bq-text-primary);
      hyphens: auto;
      overflow-wrap: anywhere;
    }

    .bq-figure {
      font-size: var(--bq-type-value);
      /* The price of a kilogram moves below the cost where there is no room. */
      white-space: normal;
    }

    .single {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--bq-space-2);
      align-items: baseline;
      grid-column: 1 / -1;
    }

    @container (width < 18em) {
      .group {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--bq-space-2);
      }
    }

    @container (width < 12.5em) {
      dl {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  template: `
    @for (group of groups(); track group.id) {
      <div class="group">
        <span class="name">
          <ion-icon [name]="group.icon" aria-hidden="true" />
          <span>{{ group.name | translate }}</span>
        </span>
        <dl>
          @let single = group.cells.length === 1 && !group.cells[0].wide;
          @for (cell of group.cells; track cell.key) {
            <div
              [class.single]="single"
              [class.wide]="!!cell.wide"
              [attr.data-key]="cell.key"
            >
              <dt>{{ cell.label }}</dt>
              <dd>
                @if (cell.roast; as degree) {
                  <app-roast-swatch [degree]="degree" />
                }
                @if (cell.flavors; as flavors) {
                  <app-flavor-list [items]="flavors" [lines]="4" />
                } @else if (cell.figure; as figure) {
                  <!-- prettier-ignore -->
                  <span class="bq-figure">{{ figure.number }}@if (figure.unit) {<small>&#160;{{ figure.unit }}</small>}</span>
                } @else {
                  <span
                    [attr.aria-hidden]="
                      cell.spoken !== cell.shown ? 'true' : null
                    "
                    >{{ cell.shown }}</span
                  >
                  @if (cell.spoken !== cell.shown) {
                    <span class="visually-hidden">{{ cell.spoken }}</span>
                  }
                }
              </dd>
            </div>
          }
        </dl>
      </div>
    }
  `,
})
export class BeanValueGroupsComponent {
  public readonly groups = input.required<readonly BeanValueGroup[]>();
}

import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import {
  BeanCardLineComponent,
  BeanLinePart,
} from '../bean-card/bean-card-line.component';

/** A portion of a bag as its row shows it. */
export interface PackRow {
  readonly uuid: string;
  /** "Portion 3". */
  readonly name: string;
  /** Its frozen id at the end of that line. */
  readonly frozenId: string;
  /** "❄ Gefroren · 60 g". */
  readonly line: readonly BeanLinePart[];
  /** What differs from the others, its brews and last use. */
  readonly description: string;
  /** The name of the row as it is said. */
  readonly said: string;
  /** The key at its end and its whole name. */
  readonly action: string;
  readonly actionSaid: string;
}

/**
 * The portions of a bag, a row each with a line between: the row opens the sheet of its
 * portion, the key after it is its main action. With large text the key takes the line
 * below.
 */
@Component({
  selector: 'app-bean-pack-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BeanCardLineComponent, IonIcon],
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: var(--bq-space-3);
      padding-block: calc(var(--bq-space-1) * 2.5);
      border-block-start: 1px solid var(--bq-card-line);
    }

    .open {
      flex: 1;
      min-width: 0;
      min-height: var(--bq-touch-target);
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    .open:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    .first {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0 var(--bq-space-2);
    }

    .name {
      font-weight: 600;
    }

    .name ion-icon {
      margin-inline-start: var(--bq-space-1);
      font-size: 0.875rem;
      color: var(--bq-text-secondary);
      vertical-align: -0.0625em;
    }

    .id,
    .description {
      font-size: var(--bq-type-caption);
      line-height: 1.35;
      color: var(--bq-text-secondary);
      overflow-wrap: anywhere;
    }

    app-bean-card-line,
    .description {
      display: block;
    }

    .key {
      flex: none;
      min-width: 84px;
      padding-inline: calc(var(--bq-space-1) * 2.5);
    }

    @container (width < 12.5em) {
      li {
        flex-wrap: wrap;
      }

      .open,
      .key {
        flex: 1 1 100%;
      }
    }
  `,
  template: `
    <ul [id]="listId()" [attr.aria-label]="label()">
      @for (row of rows(); track row.uuid) {
        <li>
          <button
            type="button"
            class="open"
            aria-haspopup="dialog"
            [id]="'portion-' + row.uuid"
            [attr.aria-label]="row.said"
            [attr.aria-describedby]="
              row.description ? 'portion-' + row.uuid + '-more' : null
            "
            (click)="opened.emit(row.uuid)"
          >
            <span class="first">
              <!-- prettier-ignore -->
              <span class="name">{{ row.name }}<ion-icon name="chevron-forward-outline" aria-hidden="true" /></span>
              <span class="id">{{ row.frozenId }}</span>
            </span>
            <app-bean-card-line [parts]="row.line" />
            @if (row.description) {
              <span
                class="description"
                [id]="'portion-' + row.uuid + '-more'"
                >{{ row.description }}</span
              >
            }
          </button>
          <button
            type="button"
            class="key bq-outline-pill bq-outline-pill-key"
            [attr.aria-label]="row.actionSaid"
            (click)="acted.emit(row.uuid)"
          >
            {{ row.action }}
          </button>
        </li>
      }
    </ul>
  `,
})
export class BeanPackRowsComponent {
  public readonly rows = input.required<readonly PackRow[]>();
  /** The name of the list. */
  public readonly label = input.required<string>();
  /** Its id, for what shows more of it. */
  public readonly listId = input.required<string>();
  /** A row was tapped, or the key after it: the uuid of its bean. */
  public readonly opened = output<string>();
  public readonly acted = output<string>();

  public constructor() {
    addIcons({ chevronForwardOutline });
  }
}

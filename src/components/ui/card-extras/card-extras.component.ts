import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { SwitchRowComponent } from '../switch-row/switch-row.component';

/** Something that a list card shows or not, whatever its view. */
export interface CardExtra<K extends string> {
  readonly key: K;
  readonly name: string;
  readonly on: boolean;
  /** The form has no such field, so the card cannot show it. */
  readonly offForm: boolean;
}

let nextId = 0;

/**
 * What a list card shows besides the values of its views, each with a switch: it has a
 * fixed place on the card and takes none of those of a view.
 */
@Component({
  selector: 'app-card-extras',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SwitchRowComponent, TranslatePipe],
  template: `
    <h2 class="bq-section-title" [id]="headId">{{ heading() }}</h2>
    <div class="rows" role="group" [attr.aria-labelledby]="headId">
      @for (row of rows(); track row.key) {
        <app-switch-row
          [id]="'card-extra-' + row.key"
          [name]="row.name"
          [on]="row.on"
          [grey]="row.offForm"
          [hint]="row.offForm ? ('CARD_LEVEL_OFF_FORM' | translate) : ''"
          (switched)="switched.emit({ key: row.key, on: $event })"
        />
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .rows {
      margin-inline: var(--bq-gutter);
      border: 1px solid var(--bq-card-edge);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow: var(--bq-shadow-card);
    }

    app-switch-row + app-switch-row {
      border-block-start: 1px solid var(--bq-border-subtle);
    }
  `,
})
export class CardExtrasComponent<K extends string> {
  /** Where they stand, e.g. "At the bottom of the open card". */
  public readonly heading = input.required<string>();
  public readonly rows = input.required<readonly CardExtra<K>[]>();
  public readonly switched = output<{ key: K; on: boolean }>();

  protected readonly headId = `card-extras-${nextId++}`;
}

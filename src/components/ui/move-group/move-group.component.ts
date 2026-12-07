import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../reorder-buttons/reorder-buttons.component';

/**
 * The place of an entry in the sheet of a sortable list (V5 T9, T11):
 * "Position 2 of 4" above "Up" and "Down", the way to sort without dragging.
 * The position describes the group, and so says why a button at the start or
 * the end is off.
 */
@Component({
  selector: 'app-move-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ReorderButtonsComponent],
  template: `
    <div
      class="move"
      role="group"
      [attr.aria-label]="'PREPARATION_FIELD_ORDER' | translate"
      [attr.aria-describedby]="positionId()"
    >
      <p class="position" [id]="positionId()">
        {{
          'PREPARATION_FIELD_POSITION'
            | translate: { position: index() + 1, count: count() }
        }}
      </p>
      <app-reorder-buttons
        [labelled]="true"
        [index]="index()"
        [count]="count()"
        [name]="name()"
        (moved)="moved.emit($event)"
      />
    </div>
  `,
  styles: `
    /* Measures of the concept (V5 T9, .bq-fe5-move): the position in the
       caption size above the two buttons, each half the width, stacked with
       large text. */
    .move {
      margin: var(--bq-space-3) var(--bq-gutter) var(--bq-space-4);
      padding: var(--bq-space-3) var(--bq-card-pad) var(--bq-space-2);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
    }

    .position {
      margin: 0 0 var(--bq-space-2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class MoveGroupComponent {
  /** Position of the entry, counted from 0. */
  public readonly index = input.required<number>();
  public readonly count = input.required<number>();
  /** Name of the entry, said with the buttons. */
  public readonly name = input.required<string>();
  /** Unique on the page. */
  public readonly idPrefix = input.required<string>();
  public readonly moved = output<ReorderMove>();

  protected readonly positionId = computed(() => `${this.idPrefix()}-position`);
}

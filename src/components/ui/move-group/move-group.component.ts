import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../reorder-buttons/reorder-buttons.component';

/**
 * The place of an entry in the sheet of a sortable list:
 * "Position 2 of 4" above "Up" and "Down", the way to sort without dragging.
 * The position stands before the buttons and says why one at the start or the
 * end is off. It does not describe the group: at the start or end the focus
 * goes to the other button and would read it again beside the announcement of
 * the move.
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
    >
      <p class="position">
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
    /* A line sets it off the choices above; the position in the caption
       size stands above the two buttons, each half the width, stacked with
       large text. */
    .move {
      margin: calc(var(--bq-space-1) * 2.5) var(--bq-gutter) var(--bq-space-4);
      padding-block: calc(var(--bq-space-1) * 3.5) var(--bq-space-2);
      border-block-start: 1px solid var(--bq-border-subtle);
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
  public readonly moved = output<ReorderMove>();
}

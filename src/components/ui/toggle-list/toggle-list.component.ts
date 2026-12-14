import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import {
  IonIcon,
  IonItem,
  IonList,
  IonReorder,
  IonReorderGroup,
  IonToggle,
  ItemReorderEventDetail,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { WordsPipe } from '../../../pipes/words';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';

/** A row of the list: what it switches and how it is named. */
export interface ToggleListRow {
  readonly key: string;
  readonly name: string;
  /** What else is set, shown below the name. */
  readonly hint?: string;
  /** The name of the row for screen readers: name and hint. */
  readonly say: string;
  readonly on: boolean;
  /** Always on: said in words instead of a switch. */
  readonly always?: boolean;
  /** The switch cannot be changed. */
  readonly locked?: boolean;
  /** Its name grey at its place, e.g. a field out of the form. */
  readonly grey?: boolean;
}

/**
 * One sortable list of switches (V5 T9 and T11): per entry a row of at least
 * 52 with its name, a switch and a handle to drag it. A tap on the name asks
 * the page to open the sheet of the entry, which moves it without dragging.
 * The ids of the rows are `idPrefix` and the key.
 */
@Component({
  selector: 'app-toggle-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonList,
    IonItem,
    IonToggle,
    IonReorderGroup,
    IonReorder,
    IonIcon,
    WordsPipe,
  ],
  styleUrl: './toggle-list.component.scss',
  template: `
    <div
      class="list-head bq-rows-head"
      role="heading"
      aria-level="2"
      [id]="headId()"
    >
      <!-- The space keeps name and count two words for screen readers. -->
      <span class="list-title bq-rows-head-title">{{
        title()
      }}</span>&ngsp;<span class="list-count">{{ count() }}</span>
    </div>
    <ion-list
      class="bq-rows toggle-rows"
      inset
      role="list"
      [attr.aria-labelledby]="headId()"
    >
      <ion-reorder-group [disabled]="false" (ionReorderEnd)="reorder($event)">
        @for (row of rows(); track row.key; let last = $last) {
          <ion-item
            role="listitem"
            [id]="idPrefix() + row.key"
            [lines]="last ? 'none' : 'full'"
            [class.off]="row.grey === true"
          >
            <button
              type="button"
              class="open"
              aria-haspopup="dialog"
              [attr.aria-label]="row.say"
              (click)="opened.emit(row.key)"
            >
              <!-- prettier-ignore -->
              <span class="name">@for (word of row.name | words; track $index) {@if (!$first) {{{ ' ' }}}<span class="bq-word">{{ word }}</span>}</span>
              @if (row.hint) {
                <span class="hint">{{ row.hint }}</span>
              }
            </button>
            @if (row.always) {
              <span class="always">{{
                'PREPARATION_FIELDS_ALWAYS' | translate
              }}</span>
            } @else {
              <ion-toggle
                [checked]="row.on"
                [disabled]="row.locked === true"
                [attr.aria-label]="
                  switchLabel() | translate: { name: row.name }
                "
                (ionChange)="
                  switched.emit({ key: row.key, on: $event.detail.checked })
                "
              />
            }
            <ion-reorder slot="end" aria-hidden="true">
              <ion-icon name="beanconqueror-grip" />
            </ion-reorder>
          </ion-item>
        }
      </ion-reorder-group>
    </ion-list>
  `,
})
export class ToggleListComponent {
  public readonly rows = input.required<readonly ToggleListRow[]>();
  /** The name of the list, e.g. "Fields". */
  public readonly title = input.required<string>();
  /** What the switches add up to, e.g. "10 of 25 in the form". */
  public readonly count = input.required<string>();
  /** Id of the head, which names the list. */
  public readonly headId = input.required<string>();
  public readonly idPrefix = input.required<string>();
  /** Key of the name of a switch, with the name of its row. */
  public readonly switchLabel = input.required<string>();
  public readonly switched = output<{ key: string; on: boolean }>();
  public readonly moved = output<ReorderMove>();
  /** The row of `key` asks for its sheet. */
  public readonly opened = output<string>();

  protected reorder(event: CustomEvent<ItemReorderEventDetail>): void {
    // The list keeps the place the row was dropped at.
    event.detail.complete();
    this.moved.emit({ from: event.detail.from, to: event.detail.to });
  }
}

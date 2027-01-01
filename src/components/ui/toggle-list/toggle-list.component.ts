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
import { largeTextOfApp } from '../cell-grid/large-text';
import { EitherTextComponent } from '../either-text/either-text.component';

/** A row of the list: what it switches and how it is named. */
export interface ToggleListRow {
  readonly key: string;
  readonly name: string;
  /** What else is set, shown below the name. */
  readonly hint?: string;
  /** Shown instead while it is off, in the same place, so that the row keeps its height. */
  readonly hintOff?: string;
  /** A hint that stood here before and whose place is kept, beside `hintOff`. */
  readonly hintRoom?: string;
  /** The name of the row for screen readers: name and hint. */
  readonly say: string;
  readonly on: boolean;
  /** Shown instead of a switch that cannot move; empty where the hint says it. */
  readonly state?: string;
  /** Its name grey at its place, e.g. a field out of the form. */
  readonly grey?: boolean;
}

/**
 * One sortable list of switches: per entry a row of at least
 * 52 with its name, a switch and a handle to drag it, both below the name at
 * large text. A tap on the name asks
 * the page to open the sheet of the entry, which moves it without dragging.
 * What the page puts into it, e.g. a search, stands between head and rows.
 * The ids of the rows are `idPrefix` and the key.
 */
@Component({
  selector: 'app-toggle-list',
  host: { '[class.bq-large]': 'large()' },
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
    EitherTextComponent,
  ],
  styleUrl: './toggle-list.component.scss',
  template: `
    @if (title()) {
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
    }
    <ng-content />
    @if (rows().length > 0) {
      <ion-list
        class="bq-rows toggle-rows"
        inset
        role="list"
        [attr.aria-labelledby]="headId()"
      >
        <ion-reorder-group
          [disabled]="!sortable()"
          (ionReorderEnd)="reorder($event)"
        >
          @for (row of rows(); track row.key; let last = $last) {
            <ion-item
              role="listitem"
              [id]="idPrefix() + row.key"
              [lines]="last ? 'none' : 'full'"
              [class.off]="row.grey === true"
            >
              <!-- One box in the row, as only that can wrap. -->
              <div class="row">
                <button
                  type="button"
                  class="open"
                  aria-haspopup="dialog"
                  [attr.aria-label]="row.say"
                  (click)="opened.emit(row.key)"
                >
                  <!-- prettier-ignore -->
                  <span class="name">@for (word of row.name | words; track $index) {@if (!$first) {{{ ' ' }}}<span class="bq-word">{{ word }}</span>}</span>
                  @if (row.hintOff) {
                    <app-either-text
                      class="hint"
                      [text]="row.hint ?? ''"
                      [other]="row.hintOff"
                      [second]="!row.on"
                      [room]="row.hintRoom"
                    />
                  } @else if (row.hint) {
                    <span class="hint">{{ row.hint }}</span>
                  }
                </button>
                @if (row.state) {
                  <span class="state">{{ row.state }}</span>
                } @else if (row.state === undefined) {
                  <ion-toggle
                    [checked]="row.on"
                    [attr.aria-label]="
                      switchLabel() | translate: { name: row.name }
                    "
                    (ionChange)="
                      switched.emit({ key: row.key, on: $event.detail.checked })
                    "
                  />
                }
                @if (sortable()) {
                  <ion-reorder aria-hidden="true">
                    <ion-icon name="beanconqueror-grip" />
                  </ion-reorder>
                }
              </div>
            </ion-item>
          }
        </ion-reorder-group>
      </ion-list>
    }
  `,
})
export class ToggleListComponent {
  protected readonly large = largeTextOfApp();
  public readonly rows = input.required<readonly ToggleListRow[]>();
  /** Off while only some of the entries show: their places are not those of all. */
  public readonly sortable = input(true);
  /** The name of the list, e.g. "Fields"; none where the page heads it with `headId`. */
  public readonly title = input('');
  /** What the switches add up to, e.g. "10 of 25 in the form". */
  public readonly count = input('');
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
    if (!this.sortable()) {
      return;
    }
    this.moved.emit({ from: event.detail.from, to: event.detail.to });
  }
}

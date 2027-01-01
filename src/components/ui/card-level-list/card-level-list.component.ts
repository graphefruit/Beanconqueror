import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChildren,
} from '@angular/core';

import {
  IonIcon,
  IonItem,
  IonList,
  IonReorder,
  IonReorderGroup,
  ItemReorderEventDetail,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CARD_GROUP_CHOICE_NAMES,
  CARD_GROUP_NAMES,
  CardGroup,
  cardLevelAllTo,
  CardLevelMove,
  CardLevelName,
  CardLevelSection,
} from '../../../interfaces/parameter/iCardLevel';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { largeTextOfApp } from '../cell-grid/large-text';

export type { CardLevelMove, CardLevelName };

/** The button that moves all values of a group, shown and said. */
const ALL_TEXTS: Readonly<Record<CardGroup, { shown: string; say: string }>> = {
  compact: { shown: 'CARD_LEVEL_DOWN', say: 'CARD_LEVEL_DOWN_SAY' },
  standard: { shown: 'CARD_LEVEL_DOWN', say: 'CARD_LEVEL_DOWN_SAY' },
  // Below detailed the values leave the card: said as such.
  detailed: {
    shown: 'CARD_LEVEL_REMOVE_ALL',
    say: 'CARD_LEVEL_REMOVE_ALL_SAY',
  },
  // Shown without its target ("Add all"), said with it: a longer label no
  // longer fits beside the long heading on a phone and drops below it.
  none: { shown: 'CARD_LEVEL_ADD_ALL', say: 'CARD_LEVEL_ADD_ALL_SAY' },
};

/**
 * The values of a list card in its views, compact within standard within
 * detailed, and those not on the card: per group a heading with the count
 * of its rows and its limit ("Standard 6 of 6 · full", "8 values, room for 6"
 * from before the limit), the button "All one level down" ("Remove all" in
 * detailed, "Add all" off the card) while the group has a value, and the
 * values in the order of the card. A value out of the form stays grey at its
 * place, counts and moves with "all". A tap on a value asks the page for its
 * sheet, which changes its group and moves it without dragging, and so does one on
 * an empty group for the first value off the card; the handle moves a value within
 * its group. A value with no other place there has an arrow
 * instead. The headings are `idPrefix` and the group, the rows `idPrefix` and
 * the key.
 */
@Component({
  selector: 'app-card-level-list',
  host: { '[class.bq-large]': 'large()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralKeyPipe,
    IonList,
    IonItem,
    IonReorderGroup,
    IonReorder,
    IonIcon,
  ],
  styleUrl: './card-level-list.component.scss',
  template: `
    @for (section of shown(); track section.group) {
      <section class="group" [attr.aria-labelledby]="section.headId">
        <div class="head">
          <!-- Said "Standard, 6 of 6 values, full"; shown "Standard 6 of 6 · full". -->
          <h2
            #head
            class="title"
            tabindex="-1"
            [id]="section.headId"
            [attr.aria-label]="
              (section.title | translate) +
              ', ' +
              ((section.plural
                ? (section.said | pluralKey: section.params.count)
                : section.said
              ) | translate: section.params)
            "
          >
            <span>{{ section.title | translate }}</span><span class="count">{{
              (section.plural
                ? (section.shown | pluralKey: section.params.count)
                : section.shown
              ) | translate: section.params
            }}</span>
          </h2>
          @if (section.all) {
            <button
              type="button"
              class="down"
              [attr.aria-label]="
                section.all.say
                  | translate
                    : {
                        from: (section.title | translate),
                        to: (section.all.to | translate),
                      }
              "
              (click)="movedAll.emit(section.group)"
            >
              {{
                section.all.shown
                  | translate: { to: (section.all.to | translate) }
              }}
            </button>
          }
        </div>
        @if (section.rows.length === 0) {
          <!-- An empty view keeps the place of a row, so it reads as a slot: it leads
               to a value that can go there. -->
          @if (unplaced(); as key) {
            <button
              type="button"
              class="empty"
              aria-haspopup="dialog"
              [attr.aria-label]="
                'CARD_LEVEL_EMPTY_CHOOSE_SCREEN_READER'
                  | translate: { levelName: (section.title | translate) }
              "
              (click)="opened.emit(key)"
            >
              {{ 'CARD_LEVEL_EMPTY' | translate }}
            </button>
          } @else {
            <p class="empty">{{ 'CARD_LEVEL_EMPTY' | translate }}</p>
          }
        } @else {
          <ion-list
            class="bq-rows level-rows"
            inset
            role="list"
            [attr.aria-labelledby]="section.headId"
          >
            <ion-reorder-group
              [disabled]="false"
              (ionReorderEnd)="reorder(section.group, $event)"
            >
              @for (row of section.rows; track row.key; let last = $last) {
                <ion-item
                  role="listitem"
                  [id]="idPrefix() + row.key"
                  [lines]="last ? 'none' : 'full'"
                  [class.off]="row.grey"
                >
                  <!-- Said "Dose, From standard. Change level". -->
                  <button
                    type="button"
                    class="open"
                    aria-haspopup="dialog"
                    [attr.aria-label]="
                      row.name +
                      ', ' +
                      (row.off
                        ? ('CARD_LEVEL_OFF_FORM' | translate) + ', '
                        : row.hint
                          ? row.hint + ', '
                          : '') +
                      (section.choice | translate) +
                      '. ' +
                      ('CARD_LEVEL_CHANGE' | translate)
                    "
                    (click)="opened.emit(row.key)"
                  >
                    <span class="name">{{ row.name }}</span>
                    @if (row.off) {
                      <span class="hint">{{
                        'CARD_LEVEL_OFF_FORM' | translate
                      }}</span>
                    } @else if (row.hint) {
                      <span class="hint">{{ row.hint }}</span>
                    }
                  </button>
                  @if (row.movable) {
                    <ion-reorder slot="end" aria-hidden="true">
                      <ion-icon name="beanconqueror-grip" />
                    </ion-reorder>
                  } @else {
                    <ion-icon
                      slot="end"
                      class="opens"
                      name="chevron-forward-outline"
                      aria-hidden="true"
                    />
                  }
                </ion-item>
              }
            </ion-reorder-group>
          </ion-list>
        }
      </section>
    }
  `,
})
export class CardLevelListComponent<K extends string> {
  protected readonly large = largeTextOfApp();
  private readonly heads = viewChildren<ElementRef<HTMLElement>>('head');

  public readonly sections = input.required<readonly CardLevelSection<K>[]>();
  /** The name of each value; a value without one shows its key. */
  public readonly names = input.required<ReadonlyMap<K, CardLevelName>>();
  public readonly idPrefix = input.required<string>();
  /** The row of `key` asks for its sheet. */
  public readonly opened = output<K>();
  /** "All one level down" of a group, or all off the card into detailed. */
  public readonly movedAll = output<CardGroup>();
  /** A value was dragged within its group. */
  public readonly moved = output<CardLevelMove<K>>();

  /** The first value off the card, if there is one. */
  protected readonly unplaced = computed(
    () =>
      this.sections().find((section) => section.group === 'none')?.rows[0]?.key,
  );

  protected readonly shown = computed(() =>
    this.sections().map((section) => {
      const names = this.names();
      // Off the card the order says nothing, and one value has no other place.
      const sortable =
        section.group !== 'none' &&
        section.rows.filter((row) => !row.placed).length > 1;
      return {
        group: section.group,
        headId: `${this.idPrefix()}${section.group}`,
        title: CARD_GROUP_NAMES[section.group],
        choice: CARD_GROUP_CHOICE_NAMES[section.group],
        ...this.counted(section),
        all:
          section.rows.length > 0
            ? {
                to: CARD_GROUP_NAMES[cardLevelAllTo(section.group)],
                ...ALL_TEXTS[section.group],
              }
            : undefined,
        rows: section.rows.map((row) => ({
          key: row.key,
          name: names.get(row.key)?.name ?? row.key,
          hint: names.get(row.key)?.hint,
          off: !row.inForm,
          grey: !row.inForm || section.group === 'none',
          movable: sortable && !row.placed,
        })),
      };
    }),
  );

  /** "2 of 2 · full", said "2 of 2 values, full"; "8 values, room for 6" over its limit. */
  private counted({ count, max, full }: CardLevelSection<K>): {
    shown: string;
    said: string;
    plural: boolean;
    params: { count: number; max?: number };
  } {
    const params = { count, max };
    if (max === undefined) {
      const key = 'CARD_LEVEL_VALUES';
      return { shown: key, said: key, plural: true, params };
    }
    const shown =
      count > max
        ? 'CARD_LEVEL_OVER_SHORT'
        : full
          ? 'CARD_LEVEL_OF_FULL'
          : 'CARD_LEVEL_OF';
    const said = count > max ? shown : `${shown}_SAY`;
    return { shown, said, plural: false, params };
  }

  /** Focuses the heading of `group`, e.g. after its values moved. */
  public focusHead(group: CardGroup): void {
    const id = this.idPrefix() + group;
    this.heads()
      .find((head) => head.nativeElement.id === id)
      ?.nativeElement.focus();
  }

  protected reorder(
    group: CardGroup,
    event: CustomEvent<ItemReorderEventDetail>,
  ): void {
    // The list keeps the place the row was dropped at until the page shows the new order.
    event.detail.complete();
    const rows =
      this.sections().find((section) => section.group === group)?.rows ?? [];
    const { from, to } = event.detail;
    const key = rows[from]?.key;
    if (key === undefined || from === to) {
      return;
    }
    // Values with a fixed place keep it: count only the places of the others.
    const free = rows.filter((row) => !row.placed);
    const after = rows.filter((row) => row !== rows[from]);
    after.splice(to, 0, rows[from]);
    const by =
      after.filter((row) => !row.placed).indexOf(rows[from]) -
      free.indexOf(rows[from]);
    if (by !== 0) {
      this.moved.emit({ key, by });
    }
  }
}

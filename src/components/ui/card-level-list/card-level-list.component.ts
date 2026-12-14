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
  CardGroup,
  CardLevel,
  CardLevelSection,
} from '../../../interfaces/parameter/iCardLevel';
import { PluralKeyPipe } from '../../../pipes/plural-key';

/** How a value of the card is named in the list, translated. */
export interface CardLevelName {
  readonly name: string;
  /** Said below the name, e.g. what the value needs. */
  readonly hint?: string;
}

/** A value moved by dragging, `by` places among the values of its group. */
export interface CardLevelMove<K extends string> {
  readonly key: K;
  readonly by: number;
}

/** The title of each group. */
export const CARD_GROUP_TITLES: Readonly<Record<CardGroup, string>> = {
  compact: 'CARD_LEVEL_COMPACT',
  standard: 'CARD_LEVEL_STANDARD',
  detailed: 'CARD_LEVEL_DETAILED',
  none: 'CARD_LEVEL_NONE',
};

/** Where a value of each group shows, as its sheet offers it. */
export const CARD_GROUP_CHOICES: Readonly<Record<CardGroup, string>> = {
  compact: 'CARD_LEVEL_FROM_COMPACT',
  standard: 'CARD_LEVEL_FROM_STANDARD',
  detailed: 'CARD_LEVEL_ONLY_DETAILED',
  none: 'CARD_LEVEL_NONE',
};

/** Said below the title of a view: what it shows besides its own values. */
const GROUP_NOTES: Readonly<Partial<Record<CardGroup, string>>> = {
  standard: 'CARD_LEVEL_STANDARD_NOTE',
  detailed: 'CARD_LEVEL_DETAILED_NOTE',
};

/** The group the values of a view move to with "One level down". */
const BELOW: Readonly<Record<CardLevel, CardGroup>> = {
  compact: 'standard',
  standard: 'detailed',
  detailed: 'none',
};

/**
 * The values of a list card in its views, compact within standard within
 * detailed, and those not on the card: per group a heading with its count
 * ("Standard 6 of 6 · full"), the button "All one level down" while the
 * group shows a value, and the values in the order of the card. A value
 * out of the form stays grey at its place and counts nothing. A tap on a
 * value asks the page for its sheet, which changes its group and moves it
 * without dragging; the handle moves it within its group. The headings are
 * `idPrefix` and the group, the rows `idPrefix` and the key.
 */
@Component({
  selector: 'app-card-level-list',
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
            {{ section.title | translate }}&ngsp;<span class="count">{{
              (section.plural
                ? (section.shown | pluralKey: section.params.count)
                : section.shown
              ) | translate: section.params
            }}</span>
          </h2>
          @if (section.below) {
            <button
              type="button"
              class="down"
              [attr.aria-label]="
                'CARD_LEVEL_DOWN_SAY'
                  | translate
                    : {
                        from: (section.title | translate),
                        to: (section.below | translate),
                      }
              "
              (click)="lowered.emit(section.level!)"
            >
              {{ 'CARD_LEVEL_DOWN' | translate }}
            </button>
          }
        </div>
        @if (section.note) {
          <p class="note">{{ section.note | translate }}</p>
        }
        @if (section.over) {
          <p class="over">
            {{
              'CARD_LEVEL_OVER'
                | translate
                  : { count: section.over.count, max: section.over.max }
            }}
          </p>
        }
        @if (section.rows.length === 0) {
          <p class="note">{{ 'CARD_LEVEL_EMPTY' | translate }}</p>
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
                  @if (!row.placed) {
                    <ion-reorder slot="end" aria-hidden="true">
                      <ion-icon name="beanconqueror-grip" />
                    </ion-reorder>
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
  private readonly heads = viewChildren<ElementRef<HTMLElement>>('head');

  public readonly sections = input.required<readonly CardLevelSection<K>[]>();
  /** The name of each value; a value without one shows its key. */
  public readonly names = input.required<ReadonlyMap<K, CardLevelName>>();
  /** What compact shows besides its values: "Bean, time, method, and:". */
  public readonly compactNote = input.required<string>();
  public readonly idPrefix = input.required<string>();
  /** The row of `key` asks for its sheet. */
  public readonly opened = output<K>();
  /** "All one level down" of a view. */
  public readonly lowered = output<CardLevel>();
  /** A value was dragged within its group. */
  public readonly moved = output<CardLevelMove<K>>();

  protected readonly shown = computed(() =>
    this.sections().map((section) => {
      const names = this.names();
      const level = section.group === 'none' ? undefined : section.group;
      return {
        group: section.group,
        level,
        headId: `${this.idPrefix()}${section.group}`,
        title: CARD_GROUP_TITLES[section.group],
        choice: CARD_GROUP_CHOICES[section.group],
        ...this.counted(section),
        note:
          section.group === 'compact'
            ? this.compactNote()
            : GROUP_NOTES[section.group],
        over:
          section.max !== undefined && section.count > section.max
            ? { count: section.count, max: section.max }
            : undefined,
        below:
          level && section.rows.some((row) => row.inForm)
            ? CARD_GROUP_TITLES[BELOW[level]]
            : undefined,
        rows: section.rows.map((row) => ({
          key: row.key,
          name: names.get(row.key)?.name ?? row.key,
          hint: names.get(row.key)?.hint,
          off: !row.inForm,
          grey: !row.inForm || section.group === 'none',
          placed: row.placed,
        })),
      };
    }),
  );

  /** "2 of 2 · full", said "2 of 2 values, full"; "10 values" without a limit. */
  private counted(section: CardLevelSection<K>): {
    shown: string;
    said: string;
    plural: boolean;
    params: { count: number; max?: number };
  } {
    const params = { count: section.count, max: section.max };
    if (section.max === undefined) {
      const key = 'CARD_LEVEL_VALUES';
      return { shown: key, said: key, plural: true, params };
    }
    return section.full
      ? {
          shown: 'CARD_LEVEL_OF_FULL',
          said: 'CARD_LEVEL_OF_FULL_SAY',
          plural: false,
          params,
        }
      : {
          shown: 'CARD_LEVEL_OF',
          said: 'CARD_LEVEL_OF_SAY',
          plural: false,
          params,
        };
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

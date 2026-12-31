import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  Signal,
} from '@angular/core';

import {
  IonContent,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonRadio,
  IonRadioGroup,
  RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CARD_GROUP_CHOICE_NAMES,
  CardGroup,
  CardLevelSection,
} from '../../../interfaces/parameter/iCardLevel';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { CardLevelName } from '../card-level-list/card-level-list.component';
import {
  chosenByPointer,
  radioChosenByKey,
} from '../choice-sheet/choice-sheet.component';
import { MoveGroupComponent } from '../move-group/move-group.component';
import { SheetEdgeComponent } from '../sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { closeSheet } from '../sheet/open-sheet';

/** What the sheet of a value reads and changes through the page. */
export interface CardLevelSheetHost<K extends string> {
  readonly sections: Signal<readonly CardLevelSection<K>[]>;
  readonly names: Signal<ReadonlyMap<K, CardLevelName>>;
  /** Whether `key` may go to `to`: a smaller view only while it has room. */
  allowed(key: K, to: CardGroup): boolean;
  choose(key: K, to: CardGroup): Promise<void>;
  move(key: K, by: number): Promise<void>;
}

/**
 * The sheet of a value of the card: its group as a radio group, a view
 * that is full locked with its count, and its place among the values of its
 * group with "Up" and "Down". The arrow keys only move the choice; a tap,
 * Space or Enter takes it, and the sheet stays open. Escape and "✕" close
 * it without a change.
 */
@Component({
  selector: 'app-card-level-sheet',
  host: { class: 'bq-page' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    IonList,
    IonListHeader,
    IonLabel,
    IonItem,
    IonRadioGroup,
    IonRadio,
    SheetEdgeComponent,
    SheetHeadComponent,
    MoveGroupComponent,
  ],
  template: `
    <app-sheet-head [title]="name().name" (closed)="close($event)">
      @if (hint(); as hint) {
        <p class="sub">{{ hint | translate }}</p>
      }
    </app-sheet-head>
    <ion-content>
      <app-sheet-edge />
      <ion-list class="bq-rows bq-choice bq-choice-rows" inset>
        <ion-radio-group
          name="card-level"
          [value]="group()"
          (ionChange)="choose($event)"
          (keydown)="chooseByKey($event)"
        >
          <!-- Ionic names the group after its header, also after a change. -->
          <ion-list-header class="visually-hidden">
            <ion-label>{{ 'PREPARATION_FIELD_ON_CARD' | translate }}</ion-label>
          </ion-list-header>
          @for (option of options(); track option.group) {
            <ion-item lines="none">
              <ion-radio
                [value]="option.group"
                [disabled]="option.locked"
                justify="start"
                labelPlacement="end"
              >
                <span class="label">{{ option.label | translate }}</span>{{
                  ' '
                }}
                @if (option.locked) {
                  <span class="hint">{{
                    (option.count > option.max
                      ? 'CARD_LEVEL_OVER_SHORT'
                      : 'CARD_LEVEL_FULL_SHORT'
                    ) | translate: { count: option.count, max: option.max }
                  }}</span>
                }
              </ion-radio>
            </ion-item>
          }
        </ion-radio-group>
      </ion-list>
      @if (place(); as place) {
        <app-move-group
          [index]="place.index"
          [count]="place.count"
          [name]="name().name"
          (moved)="move($event)"
        />
      }
    </ion-content>
  `,
  styles: `
    .sub {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      margin: var(--bq-space-1) 0 0;
    }

    /* A locked view is quiet, but why it is locked is read as any hint. */
    ion-radio.radio-disabled {
      &::part(label) {
        opacity: 1;
      }

      .label {
        opacity: 0.5;
      }
    }
  `,
})
export class CardLevelSheetComponent<K extends string> {
  public readonly host = input.required<CardLevelSheetHost<K>>();
  public readonly key = input.required<K>();

  private readonly section = computed(() =>
    this.host()
      .sections()
      .find((section) => section.rows.some((row) => row.key === this.key())),
  );
  protected readonly group = computed(() => this.section()?.group);
  private readonly row = computed(() =>
    this.section()?.rows.find((row) => row.key === this.key()),
  );
  protected readonly name = computed(
    () => this.host().names().get(this.key()) ?? { name: this.key() },
  );
  /** As the row says it: out of the form first, else its own hint. */
  protected readonly hint = computed(() =>
    this.row()?.inForm === false ? 'CARD_LEVEL_OFF_FORM' : this.name().hint,
  );

  protected readonly options = computed(() => {
    const sections = this.host().sections();
    return sections.map((section) => ({
      group: section.group,
      label: CARD_GROUP_CHOICE_NAMES[section.group],
      count: section.count,
      max: section.max,
      locked:
        section.group !== this.group() &&
        !this.host().allowed(this.key(), section.group),
    }));
  });

  /** The place among the values of its group that can move; alone it has no other. */
  protected readonly place = computed(() => {
    const row = this.row();
    if (!row || row.placed || this.group() === 'none') {
      return undefined;
    }
    const free = (this.section()?.rows ?? []).filter((one) => !one.placed);
    if (free.length < 2) {
      return undefined;
    }
    return { index: free.indexOf(row), count: free.length };
  });

  protected choose(event: RadioGroupCustomEvent<CardGroup>): void {
    if (chosenByPointer(event)) {
      this.take(event.detail.value);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      this.take(radio.value as CardGroup);
    }
  }

  protected move({ from, to }: ReorderMove): void {
    void this.host().move(this.key(), to - from);
  }

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }

  private take(group: CardGroup): void {
    if (group !== this.group()) {
      void this.host().choose(this.key(), group);
    }
  }
}

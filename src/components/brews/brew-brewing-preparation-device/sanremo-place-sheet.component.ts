import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonContent,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  sanremoPlaceGroups,
  SanremoPlaceRow,
} from '../../../stores/brews/sanremo-brew-rules';
import { SanremoSlotRecord } from '../../../stores/sanremo/slot-journal-rules';
import {
  CHOSEN_ROLE,
  chosenByPointer,
  radioChosenByKey,
} from '../../ui/choice-sheet/choice-sheet.component';
import { SheetEdgeComponent } from '../../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../ui/sheet-head/sheet-head.component';

/**
 * "Choose a place": the places of the custom firmware in two groups, the
 * built-in ones and the own ones, each with the profile the slot journal
 * says it holds. Choosing closes the sheet with the place
 * (role `choose`), like the choice sheet it follows.
 */
@Component({
  selector: 'app-sanremo-place-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonContent,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
  ],
  template: `
    <app-sheet-head
      [title]="'SANREMO_BREW.PLACE_TITLE' | translate"
      (closed)="close($event, undefined, 'cancel')"
    />
    <ion-content>
      <app-sheet-edge />
      <p class="intro">{{ 'SANREMO_BREW.PLACE_INTRO' | translate }}</p>
      <ion-radio-group
        [value]="value()"
        (ionChange)="choose($event)"
        (keydown)="chooseByKey($event)"
      >
        @for (group of groups(); track group.titleKey) {
          <div class="group" role="group" [attr.aria-labelledby]="group.id">
            <p class="legend" [id]="group.id">
              {{ group.titleKey | translate }}
            </p>
            <ion-list class="bq-rows bq-choice" inset>
              @for (row of group.rows; track row.place) {
                <ion-item lines="full">
                  <ion-radio
                    [value]="row.place"
                    justify="start"
                    label-placement="end"
                    [attr.aria-label]="
                      (row.spokenKey | translate: row.params) +
                      ', ' +
                      (row.detailKey | translate)
                    "
                  >
                    <span class="label" aria-hidden="true">{{
                      row.labelKey | translate: row.params
                    }}</span>
                    <span class="hint" aria-hidden="true">{{
                      row.detailKey | translate
                    }}</span>
                  </ion-radio>
                </ion-item>
              }
            </ion-list>
          </div>
        }
      </ion-radio-group>
    </ion-content>
  `,
  styles: `
    /* As in the frame: the sentence sits right under the head, inset from the cards. */
    .intro {
      margin: 0;
      padding: 0 calc(2 * var(--bq-gutter)) var(--bq-space-2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .group {
      margin-top: var(--bq-space-6);
    }

    .group:last-child {
      padding-bottom: var(--bq-space-4);
    }

    .legend {
      margin: 0;
      padding: 0 var(--bq-gutter) var(--bq-space-2);
      font-size: var(--bq-type-caption);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    ion-radio::part(label) {
      margin-block: var(--bq-space-1);
      margin-inline-start: var(--bq-space-3);
    }

    /* The name as tight as in the frame: at 1.4, as its hint. */
    .label {
      line-height: var(--bq-leading-caption);
    }
  `,
})
export class SanremoPlaceSheetComponent {
  /** The chosen place, 1–16. */
  public readonly value = input<number>();
  /** Names of the built-in profiles on places 1–11; empty until the library loaded. */
  public readonly builtinNames = input<readonly string[]>([]);
  /** What BeanConqueror loaded onto the places, by slot 0–15. */
  public readonly slots = input<ReadonlyMap<number, SanremoSlotRecord>>(
    new Map(),
  );

  protected readonly groups = computed(() => {
    const { builtin, own } = sanremoPlaceGroups(
      this.builtinNames(),
      this.slots(),
    );
    // Shown with "·", spoken with a comma.
    const shown = (rows: readonly SanremoPlaceRow[]) =>
      rows.map((row) => ({
        ...row,
        labelKey: row.name ? 'SANREMO_BREW.PLACE_NAMED' : 'SANREMO_BREW.PLACE',
        spokenKey: row.name
          ? 'SANREMO_BREW.PLACE_NAMED_SPOKEN'
          : 'SANREMO_BREW.PLACE',
        params: { place: row.place, name: row.name },
      }));
    return [
      {
        id: 'sanremo-places-builtin',
        titleKey: 'SANREMO_BREW.PLACE_GROUP_BUILTIN',
        rows: shown(builtin),
      },
      {
        id: 'sanremo-places-own',
        titleKey: 'SANREMO_BREW.PLACE_GROUP_OWN',
        rows: shown(own),
      },
    ];
  });

  protected choose(event: RadioGroupCustomEvent<number>): void {
    if (chosenByPointer(event)) {
      void this.close(event.target, event.detail.value, CHOSEN_ROLE);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      void this.close(radio, radio.value as number, CHOSEN_ROLE);
    }
  }

  protected async close(
    from: EventTarget | null,
    value: number | undefined,
    role: string,
  ): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(value, role);
  }
}

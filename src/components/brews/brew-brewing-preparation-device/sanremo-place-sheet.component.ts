import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  sanremoPlaceGroups,
  SanremoPlaceRow,
} from '../../../stores/brews/sanremo-brew-rules';
import { SanremoSlotRecord } from '../../../stores/sanremo/slot-journal-rules';
import { CHOSEN_ROLE } from '../../ui/choice-sheet/choice-sheet.component';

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
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined, 'cancel')"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'SANREMO_BREW.PLACE_TITLE' | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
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
            <ion-list class="bq-rows" inset>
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
      white-space: normal;
      margin-block: var(--bq-space-1);
      margin-inline-start: var(--bq-space-3);
    }

    /* Name and hint as tight as in the frame: both lines at 1.4. */
    .label,
    .hint {
      display: block;
      line-height: var(--bq-leading-caption);
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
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

  public constructor() {
    addIcons({ closeOutline });
  }

  protected choose(event: RadioGroupCustomEvent<number>): void {
    // An arrow key checks the neighbour; only Enter and Space choose.
    if (event.detail.event instanceof KeyboardEvent) {
      return;
    }
    void this.close(event.target, event.detail.value, CHOSEN_ROLE);
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = (event.target as HTMLElement | null)?.closest('ion-radio');
    if (radio && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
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

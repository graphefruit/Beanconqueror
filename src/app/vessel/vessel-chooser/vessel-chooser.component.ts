import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, pencilOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SEARCH_FROM } from '../../../components/ui/choice-multi-sheet/choice-multi-sheet.component';
import {
  CHOSEN_ROLE,
  chosenByPointer,
  radioChosenByKey,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import {
  hideSheetHandle,
  SheetHeadComponent,
} from '../../../components/ui/sheet-head/sheet-head.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  recentVesselUuids,
  vesselChoices,
  vesselChoicesMatching,
} from '../../../stores/vessels/vessel-choice-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VesselFormComponent } from '../vessel-form/vessel-form.component';
import { VesselWording } from '../vessel-wording';

/** A row of the chooser: the name, and the empty weight shown and said. */
interface VesselRow {
  readonly uuid: string;
  readonly name: string;
  readonly weight: string;
  readonly said: string;
  readonly chosen: boolean;
}

/**
 * The vessel of a brew (V5 T13), opened from its field in the brew form:
 * "New vessel …", "Edit" for the chosen one, from nine vessels a search,
 * then "Last used with this method" and "All" in the sort of the list,
 * ending with "No vessel". Each
 * section is a radio group named by its heading; a tap, Space or Enter
 * chooses and closes the sheet with the uuid ('' for none, role `choose`),
 * arrow keys only move. New and Edit open the form of the profile; saving
 * there chooses that vessel.
 */
@Component({
  selector: 'app-vessel-chooser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    SheetHeadComponent,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonSearchbar,
    SearchbarNameDirective,
  ],
  styles: `
    ion-radio::part(label),
    ion-label {
      white-space: normal;
    }

    .name {
      display: block;
      overflow-wrap: anywhere;
    }

    .sub {
      display: block;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: anywhere;
    }

    ion-icon {
      margin-inline-end: var(--bq-space-3);
    }

    /* 20 from the card above, as tight as the frame (V5 T13). */
    h2.bq-section-title {
      padding-top: var(--bq-space-4);
    }

    ion-list.bq-rows:last-child {
      margin-bottom: var(--bq-space-4);
    }

    ion-searchbar {
      padding: var(--bq-space-3) var(--bq-gutter) 0;
    }

    /* Kept while empty, so what it says later is announced. */
    .none:not(:empty) {
      margin: var(--bq-space-3) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .none:empty {
      margin: 0;
    }
  `,
  template: `
    <app-sheet-head
      [title]="'BREW_DATA_VESSEL' | translate"
      (closed)="close(undefined, 'cancel')"
    />
    <ion-content>
      <ion-list class="bq-rows" inset>
        <ion-item button [detail]="false" (click)="add()">
          <ion-icon name="add-outline" aria-hidden="true" class="bq-action" />
          <ion-label class="bq-action">{{
            'VESSEL.NEW_ROW' | translate
          }}</ion-label>
        </ion-item>
      </ion-list>
      @if (editable(); as vessel) {
        <ion-list class="bq-rows" inset>
          <ion-item
            button
            [detail]="false"
            [attr.aria-label]="editName()"
            (click)="edit(vessel)"
          >
            <ion-icon name="pencil-outline" aria-hidden="true" />
            <ion-label>
              <span class="name">{{ 'EDIT' | translate }}</span>
              <span class="sub">{{ vessel.name }}</span>
            </ion-label>
          </ion-item>
        </ion-list>
      }
      @if (searchable()) {
        <ion-searchbar
          class="bq-field"
          [placeholder]="'VESSEL.SEARCH' | translate"
          [searchName]="'VESSEL.SEARCH' | translate"
          [value]="query()"
          (ionInput)="query.set($event.detail.value ?? '')"
        />
        <p class="none" role="status">
          @if (nothingFound()) {
            {{ 'VESSEL.SEARCH_NONE' | translate: { query: query().trim() } }}
          }
        </p>
      }
      @if (recentRows().length > 0) {
        <h2 class="bq-section-title" id="vessel-chooser-recent">
          {{ 'VESSEL.RECENT' | translate }}
        </h2>
        <ion-list class="bq-rows" inset>
          <ion-radio-group
            aria-labelledby="vessel-chooser-recent"
            [value]="chosen()"
            (ionChange)="choose($event)"
            (keydown)="chooseByKey($event)"
          >
            @for (row of recentRows(); track row.uuid; let last = $last) {
              <ng-container
                [ngTemplateOutlet]="radioRow"
                [ngTemplateOutletContext]="{ row, last }"
              />
            }
          </ion-radio-group>
        </ion-list>
      }
      <h2 class="bq-section-title" id="vessel-chooser-all">
        {{ 'VESSEL.ALL' | translate }}
      </h2>
      <ion-list class="bq-rows" inset>
        <ion-radio-group
          aria-labelledby="vessel-chooser-all"
          [value]="chosen()"
          (ionChange)="choose($event)"
          (keydown)="chooseByKey($event)"
        >
          @for (row of allRows(); track row.uuid) {
            <ng-container
              [ngTemplateOutlet]="radioRow"
              [ngTemplateOutletContext]="{ row }"
            />
          }
          <ion-item lines="none" [attr.data-chosen]="chosen() === '' || null">
            <ion-radio value="" justify="start" label-placement="end">
              <span class="name">{{ 'VESSEL.NONE' | translate }}</span>
            </ion-radio>
          </ion-item>
        </ion-radio-group>
      </ion-list>
    </ion-content>
    <!-- The last row of a section has no hairline below it. -->
    <ng-template #radioRow let-row="row" let-last="last">
      <ion-item
        [lines]="last ? 'none' : undefined"
        [attr.data-chosen]="row.chosen || null"
      >
        <!-- Named "Carafe, 238 grams", the unit in words. -->
        <ion-radio
          [value]="row.uuid"
          [attr.aria-label]="row.said"
          justify="start"
          label-placement="end"
        >
          <span class="name">{{ row.name }}</span>
          @if (row.weight) {
            <span class="sub">{{ row.weight }}</span>
          }
        </ion-radio>
      </ion-item>
    </ng-template>
  `,
})
export class VesselChooserComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modalController = inject(ModalController);
  private readonly vessels = inject(VesselStore).entries;
  private readonly usage = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly words = inject(VesselWording);

  /** The vessel of the brew, '' for none. */
  public readonly chosen = input<string>('');
  /** The method of the brew, whose last vessels come first. */
  public readonly preparationId = input<string>('');

  protected readonly query = signal('');
  private readonly listed = computed(() =>
    vesselChoices(
      this.vessels(),
      recentVesselUuids(
        this.usage.storedBrewsOf('method_of_preparation', this.preparationId()),
      ),
      this.chosen(),
      this.usage.byVessel(),
      this.settings().vessel_list_order,
    ),
  );
  protected readonly searchable = computed(
    () => this.listed().recent.length + this.listed().all.length >= SEARCH_FROM,
  );
  private readonly choices = computed(() =>
    vesselChoicesMatching(this.listed(), this.query()),
  );
  protected readonly recentRows = computed(() =>
    this.choices().recent.map((vessel) => this.row(vessel)),
  );
  protected readonly allRows = computed(() =>
    this.choices().all.map((vessel) => this.row(vessel)),
  );
  protected readonly nothingFound = computed(
    () =>
      this.query().trim() !== '' &&
      this.choices().recent.length + this.choices().all.length === 0,
  );
  protected readonly editable = computed(() =>
    this.vessels().find((vessel) => vessel.config.uuid === this.chosen()),
  );
  protected readonly editName = computed(() =>
    this.words.t('VESSEL.EDIT_A11Y', { name: this.editable()?.name ?? '' }),
  );

  public constructor() {
    addIcons({ addOutline, pencilOutline });
    // The chosen row stays at its place, so a long list opens at it.
    afterNextRender(() => {
      const modal = this.host.nativeElement.closest('ion-modal');
      if (modal) {
        hideSheetHandle(modal);
      }
      this.host.nativeElement
        .querySelector('[data-chosen]')
        ?.scrollIntoView({ block: 'nearest' });
    });
  }

  protected choose(event: RadioGroupCustomEvent<string>): void {
    if (chosenByPointer(event)) {
      void this.close(event.detail.value, CHOSEN_ROLE);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      void this.close(radio.value as string, CHOSEN_ROLE);
    }
  }

  /** "New vessel …": the form of the profile; saving chooses the new one. */
  protected async add(): Promise<void> {
    const done = await VesselFormComponent.open(this.modalController, {});
    if (done) {
      await this.close(done.uuid, CHOSEN_ROLE);
    }
  }

  /** Edits the chosen vessel for all its brews, then keeps it chosen. */
  protected async edit(vessel: DeepReadonly<IVessel>): Promise<void> {
    const done = await VesselFormComponent.open(this.modalController, {
      vessel,
    });
    if (done) {
      await this.close(done.uuid, CHOSEN_ROLE);
    }
  }

  protected async close(uuid: string | undefined, role: string): Promise<void> {
    await this.host.nativeElement.closest('ion-modal')?.dismiss(uuid, role);
  }

  private row(vessel: DeepReadonly<IVessel>): VesselRow {
    const label = this.words.label(vessel);
    return {
      uuid: vessel.config.uuid,
      name: label.name,
      weight: label.weight,
      said: this.words.labelSaid(vessel),
      chosen: vessel.config.uuid === this.chosen(),
    };
  }
}

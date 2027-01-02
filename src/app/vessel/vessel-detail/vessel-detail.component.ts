import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { DetailPhotoComponent } from '../../../components/ui/detail/detail-photo.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import {
  preparationCounts,
  vesselGrams,
} from '../../../stores/vessels/vessel-rules';
import { BrewSharesComponent } from '../../equipment/brew-shares.component';
import { VesselWording } from '../vessel-wording';

/**
 * What the vessel detail shows below its bar: the dark head with a jug, as a vessel has no
 * photo, its name, empty weight, brews and last use; then, for one with brews, a card each
 * for the preparation methods it was used with and the way to its brews. A page on a phone
 * and the right column on a wide tablet give it its bar.
 */
@Component({
  selector: 'app-vessel-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BrewSharesComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    DetailPhotoComponent,
    ValueRowComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  host: { '[class.large]': 'large()' },
  styleUrls: [
    '../../equipment/equipment-rows.scss',
    './vessel-detail.component.scss',
  ],
  template: `
    <app-detail-head [name]="title()" [titleId]="titleId() || null">
      <app-detail-photo bqLead icon="beanconqueror-nodo-water-jug" />
      <app-value-row bqBelow class="values" inHead [values]="values()" />
    </app-detail-head>

    @if (brews(); as count) {
      <div class="detail">
        @if (preparations().length > 0) {
          <app-detail-group
            icon="beanconqueror-nodo-coffee-maker"
            data-group="preparations"
            [headingLevel]="2"
            [heading]="'VESSEL.PREPARATIONS' | translate"
          >
            <app-brew-shares
              [label]="'VESSEL.PREPARATIONS' | translate"
              [shares]="preparations()"
            />
          </app-detail-group>
        }
        <div class="bq-section-card" data-group="more">
          <ion-list class="bq-rows" lines="full">
            <ion-item class="brews" button detail="true" (click)="showBrews()">
              <ion-icon
                slot="start"
                name="beanconqueror-nodo-coffee"
                aria-hidden="true"
              />
              <ion-label>
                <span class="visually-hidden">{{
                  'EQUIPMENT_DETAIL_BREWS_SCREEN_READER'
                    | translate: { brewCount: count }
                }}</span>
                <span class="entry" aria-hidden="true">
                  <span class="words name">{{ 'NAV_BREWS' | translate }}</span>
                  <span class="bq-figure">{{ count }}</span>
                </span>
              </ion-label>
            </ion-item>
          </ion-list>
        </div>
      </div>
    }
  `,
})
export class VesselDetailComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly preparationStore = inject(PreparationStore);
  private readonly words = inject(VesselWording);
  private readonly uiBrewHelper = inject(UIBrewHelper);

  public readonly vessel = input.required<DeepReadonly<IVessel>>();
  /** Beside the list: the name is the title of the column by this id. */
  public readonly titleId = input('');

  protected readonly large = largeTextOfApp();
  /** The name, or that it has none, as its weight stands below. */
  protected readonly title = computed(() => this.words.title(this.vessel()));

  private readonly usage = computed(() =>
    this.usageStore.byVessel().get(this.vessel().config.uuid),
  );

  /** Empty weight, brews and the last use, said in words. */
  protected readonly values = computed((): ValuePair[] => {
    const grams = vesselGrams(this.vessel());
    const brews = this.usage()?.brews ?? 0;
    const last = this.words.lastUsed(this.usage()?.lastBrew);
    const none = this.words.t('WATER_NO_VALUE');
    return [
      {
        label: 'VESSEL.EMPTY_WEIGHT',
        value: grams > 0 ? this.words.weight(grams) : '–',
        unit: grams > 0 ? 'g' : undefined,
        said: grams > 0 ? this.words.gramsSaid(grams) : none,
      },
      {
        label: countKey(
          'PREPARATION_DETAIL_HEAD_BREWS',
          brews,
          this.words.language(),
        ).key,
        value: this.words.number(brews),
      },
      {
        label: 'LAST_USE',
        value: last?.shown ?? '–',
        said: last?.said ?? none,
        date: last !== undefined,
      },
    ];
  });

  /** The methods of its brews, most brews first. */
  protected readonly preparations = computed(() =>
    (this.usage()?.brews ?? 0) === 0
      ? []
      : preparationCounts(
          this.usageStore.storedBrewsOf('vessel', this.vessel().config.uuid),
          this.preparationStore.entries(),
        ),
  );

  /** How many brews it has; '' for none. */
  protected readonly brews = computed(() => {
    const brews = this.usage()?.brews ?? 0;
    return brews > 0 ? this.words.number(brews) : '';
  });

  protected async showBrews(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.vessel().config.uuid,
      'vessel',
    );
  }
}

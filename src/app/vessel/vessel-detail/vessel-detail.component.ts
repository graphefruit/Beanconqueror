import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { preparationCounts } from '../../../stores/vessels/vessel-rules';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { VesselWording } from '../vessel-wording';

/** A preparation method of the vessel's brews, as shown and as said. */
interface PreparationRow {
  readonly uuid: string;
  readonly name: string;
  readonly value: string;
  readonly said: string;
}

/**
 * What the vessel detail shows below its head (V5 T13): empty weight,
 * brews and last use, the preparation methods with their brews, and the
 * way to its brews. A page on a phone and the right column on a wide
 * tablet give it its head.
 */
@Component({
  selector: 'app-vessel-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    ValueRowComponent,
    IonItem,
    IonLabel,
    IonList,
  ],
  // The details of the equipment look alike.
  styleUrl: '../../equipment/equipment-detail.scss',
  styles: `
    .use .field > :first-child {
      font-size: var(--bq-type-body);
      font-weight: 600;
      color: var(--bq-text-primary);
    }
  `,
  template: `
    @if (titleId()) {
      <h2 class="title" tabindex="-1" [id]="titleId()">{{ heading() }}</h2>
    } @else if (heading()) {
      <h1 class="title">{{ heading() }}</h1>
    }
    <app-value-row class="values" [values]="values()" />

    @if (preparations().length > 0) {
      <app-section-title>{{
        'VESSEL.PREPARATIONS' | translate
      }}</app-section-title>
      <ion-list class="bq-rows" inset>
        @for (row of preparations(); track row.uuid) {
          <ion-item>
            <ion-label>
              <span class="visually-hidden">{{ row.said }}</span>
              <span class="field" aria-hidden="true">
                <span>{{ row.name }}</span>
                <span class="field-value">{{ row.value }}</span>
              </span>
            </ion-label>
          </ion-item>
        }
      </ion-list>
    }

    @if (brews(); as use) {
      <app-section-title>{{ 'WATER_USE' | translate }}</app-section-title>
      <ion-list class="bq-rows use" inset>
        <ion-item button detail="true" (click)="showBrews()">
          <ion-label>
            <span class="visually-hidden">{{ use.said }}</span>
            <span class="field" aria-hidden="true">
              <span>{{ 'VESSEL.BREWS_WITH' | translate }}</span>
              <span class="field-value">{{ use.value }}</span>
            </span>
          </ion-label>
        </ion-item>
      </ion-list>
    }
  `,
})
export class VesselDetailComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly preparationStore = inject(PreparationStore);
  private readonly words = inject(VesselWording);
  private readonly uiBrewHelper = inject(UIBrewHelper);

  public readonly vessel = input.required<DeepReadonly<IVessel>>();
  /** The name as the page title, where the head has none. */
  public readonly heading = input('');
  /** Beside the list: the name is the title of the column (h2) by this id. */
  public readonly titleId = input('');

  private readonly usage = computed(() =>
    this.usageStore.byVessel().get(this.vessel().config.uuid),
  );

  /** Empty weight, brews and the last use, said in words. */
  protected readonly values = computed((): ValuePair[] => {
    const weight = this.vessel().weight;
    const brews = this.usage()?.brews ?? 0;
    const last = this.words.lastUsed(this.usage()?.lastBrew);
    const none = this.words.t('WATER_NO_VALUE');
    return [
      {
        label: 'VESSEL.EMPTY_WEIGHT',
        value: weight > 0 ? this.words.grams(weight) : '–',
        said: weight > 0 ? this.words.gramsSaid(weight) : none,
      },
      {
        label: 'NAV_BREWS',
        value: this.words.number(brews),
        said: this.words.brews(brews),
      },
      {
        label: 'LAST_USE',
        value: last?.shown ?? '–',
        said: last?.said ?? none,
      },
    ];
  });

  /** The methods of its brews, most brews first. */
  protected readonly preparations = computed((): PreparationRow[] => {
    if ((this.usage()?.brews ?? 0) === 0) {
      return [];
    }
    const names = new Map(
      this.preparationStore
        .entries()
        .map((preparation) => [preparation.config.uuid, preparation.name]),
    );
    return preparationCounts(
      this.usageStore.storedBrewsOf('vessel', this.vessel().config.uuid),
    ).flatMap((one) => {
      const name = names.get(one.uuid);
      return name === undefined
        ? []
        : [
            {
              uuid: one.uuid,
              name,
              value: this.words.number(one.brews),
              said: `${name}, ${this.words.brews(one.brews)}`,
            },
          ];
    });
  });

  /** "312 · last today": its brews and the last use, where it has brews. */
  protected readonly brews = computed(() => {
    const use = this.usage();
    if (!use || use.brews === 0) {
      return undefined;
    }
    return {
      value: this.words.number(use.brews),
      said: `${this.words.t('VESSEL.BREWS_WITH')}, ${this.words.brews(use.brews)}`,
    };
  });

  protected async showBrews(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.vessel().config.uuid,
      'vessel',
    );
  }
}

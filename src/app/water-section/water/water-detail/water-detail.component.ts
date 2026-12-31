import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, informationCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { AsyncImageComponent } from '../../../../components/async-image/async-image.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../../components/ui/value-row/value-row.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  WATER_FIELD_LABELS,
  WATER_HARDNESS,
  WATER_MINERALS,
  waterAmount,
  WaterField,
  waterUnitKey,
} from '../../../../stores/waters/water-card-rules';
import { toLegacyWater } from '../../../../stores/waters/water.store';
import { SectionTitleComponent } from '../../../settings/group/section-title.component';
import { WaterMenu } from '../water-menu';
import { WaterWording } from '../water-wording';

/** A value of a mineral, as shown and as said. */
interface MineralRow {
  readonly field: WaterField;
  readonly label: string;
  readonly value: string;
  readonly none: boolean;
  readonly said: string;
}

/**
 * What the water detail shows below its head: the first photo,
 * hardness, alkalinity and dissolved solids, where the alkalinity stands
 * against the SCA recommendation, the minerals as values with their shared
 * unit in the heading (changed through Edit), the brews with the water and
 * the note. Without a photo, a row at the end adds one. A page on
 * a phone and the right column on a wide tablet give it its head.
 */
@Component({
  selector: 'app-water-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    AsyncImageComponent,
    ValueRowComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  // The details of the equipment look alike.
  styleUrl: '../../../equipment/equipment-detail.scss',
  // The labels of hardness, alkalinity and dissolved solids stay on one line:
  // two columns where three would wrap them.
  styles: `
    .values {
      --value-min: 9em;
    }

    /* A mineral 16/600 in ink, as in the opened card; the
       name of the row of brews, too. */
    .minerals .field-value,
    .use .field > :first-child {
      font-size: var(--bq-type-body);
      font-weight: 600;
      color: var(--bq-text-primary);
    }

    /* Digits are for values: "–" is none, and the line of use has a date. */
    .field-value.none,
    .use .field-value {
      font-family: inherit;
    }

    /* The note above is text without a margin; the row keeps off it as a
       card keeps off the card before it. :host outweighs the cards' margin
       of the theme. */
    :host .add-photo {
      margin-top: var(--bq-space-3);
    }

    .hint {
      display: flex;
      align-items: flex-start;
      gap: var(--bq-space-2);
      margin: 0 var(--bq-gutter) var(--bq-space-2);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);

      ion-icon {
        flex: none;
        width: 1.25rem;
        height: 1.25rem;
        color: var(--bq-text-secondary);
      }
    }

    /* Breaks only where it is wider than the line. */
    .range {
      display: inline-block;
      max-width: 100%;
    }
  `,
  template: `
    @if (photo(); as path) {
      <button
        #photoButton
        type="button"
        class="photo bq-detail-photo"
        [attr.aria-label]="photoSaid()"
        (click)="showPhotos()"
      >
        <async-image class="cover" [filePath]="path" aria-hidden="true" />
        @if (photoCount() > 1) {
          <span class="count bq-detail-photo-count" aria-hidden="true"
            >1 / {{ photoCount() }}</span
          >
        }
      </button>
    }
    @if (heading()) {
      <h2 class="title" tabindex="-1" [attr.id]="titleId() || null">
        {{ heading() }}
      </h2>
    }
    @if (meta()) {
      <p class="meta">{{ meta() }}</p>
    }
    <app-value-row class="values" [values]="values()" />
    @if (khHint(); as hint) {
      <p class="hint">
        <ion-icon name="information-circle-outline" aria-hidden="true" />
        <span aria-hidden="true"
          >{{ hint.text }} <span class="range">{{ hint.range }}</span></span
        >
        <span class="visually-hidden">{{ hint.said }}</span>
      </p>
    }

    <app-section-title
      ><span aria-hidden="true">{{ mineralsTitle().shown }}</span
      ><span class="visually-hidden">{{
        mineralsTitle().said
      }}</span></app-section-title
    >
    <ion-list class="bq-rows minerals" inset>
      @for (row of minerals(); track row.field) {
        <ion-item [attr.data-field]="row.field">
          <ion-label>
            <span class="visually-hidden">{{ row.said }}</span>
            <span class="field" aria-hidden="true">
              <span>{{ row.label }}</span>
              <span class="field-value" [class.none]="row.none">{{
                row.value
              }}</span>
            </span>
          </ion-label>
        </ion-item>
      }
    </ion-list>

    @if (brews(); as use) {
      <app-section-title>{{ 'WATER_USE' | translate }}</app-section-title>
      <ion-list class="bq-rows use" inset>
        <ion-item button detail="true" (click)="showBrews()">
          <ion-label>
            <span class="visually-hidden">{{ use.said }}</span>
            <span class="field" aria-hidden="true">
              <span>{{ 'WATER_BREWS_WITH' | translate }}</span>
              <span class="field-value">{{ use.value }}</span>
            </span>
          </ion-label>
        </ion-item>
      </ion-list>
    }

    @if (water().note) {
      <app-section-title>{{ 'NOTES' | translate }}</app-section-title>
      <p class="note">{{ water().note }}</p>
    }

    @if (!photo()) {
      <ion-list class="bq-rows add-photo" inset>
        <ion-item button detail="false" (click)="addPhoto()">
          <ion-icon slot="start" name="camera-outline" aria-hidden="true" />
          <ion-label>{{ 'ADD_PHOTO' | translate }}</ion-label>
        </ion-item>
      </ion-list>
    }
  `,
})
export class WaterDetailComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly words = inject(WaterWording);
  private readonly uiImage = inject(UIImage);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly menu = inject(WaterMenu);
  private readonly injector = inject(Injector);
  private readonly photoButton =
    viewChild<ElementRef<HTMLButtonElement>>('photoButton');

  public readonly water = input.required<DeepReadonly<IWater>>();
  /** The name below the photo; the bar above names the kind (h1). */
  public readonly heading = input('');
  /** Beside the list: the name is the title of the column by this id. */
  public readonly titleId = input('');

  public constructor() {
    addIcons({ cameraOutline, informationCircleOutline });
  }

  protected readonly photoCount = computed(
    () => this.water().attachments?.length ?? 0,
  );
  protected readonly photo = computed(() =>
    this.photoCount() > 0 ? this.water().attachments[0] : undefined,
  );
  protected readonly photoSaid = computed(() =>
    this.words.t('WATER_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.water().name,
    }),
  );

  /** The profile a water was made from; a custom water has none. */
  protected readonly meta = computed(() => {
    const type = this.water().type;
    return type && type !== WATER_TYPES.CUSTOM_WATER
      ? this.words.t(`WATER_TYPE_${type}`)
      : '';
  });

  /** Hardness, alkalinity and dissolved solids, said with their units. */
  protected readonly values = computed((): ValuePair[] =>
    WATER_HARDNESS.map((field) => {
      const amount = waterAmount(this.water(), field);
      return {
        label: WATER_FIELD_LABELS[field],
        value: amount ? this.words.amount(amount) : '–',
        said: amount
          ? this.words.amountSaid(amount)
          : this.words.t('WATER_NO_VALUE'),
      };
    }),
  );

  /** Only outside the SCA recommendation. */
  protected readonly khHint = computed(() =>
    this.words.khHint(waterAmount(this.water(), 'total_alkalinity')),
  );

  /** The unit all minerals share, named once in the heading. */
  private readonly mineralUnit = computed(() => {
    const units = new Set(
      WATER_MINERALS.map((field) => waterUnitKey(this.water(), field)),
    );
    const [unit] = units;
    return units.size === 1 ? unit : undefined;
  });

  /** "Minerals · mg/L", said "Minerals in milligrams per litre". */
  protected readonly mineralsTitle = computed(() =>
    this.words.mineralsTitle(this.mineralUnit()),
  );

  /**
   * Each mineral as a value; the unit stands at the value only where the
   * minerals have different units.
   */
  protected readonly minerals = computed((): MineralRow[] => {
    const shared = this.mineralUnit();
    return WATER_MINERALS.map((field) => {
      const amount = waterAmount(this.water(), field);
      const label = this.words.t(WATER_FIELD_LABELS[field]);
      return {
        field,
        label,
        value: amount
          ? shared
            ? this.words.number(amount.value)
            : this.words.amount(amount)
          : '–',
        none: !amount,
        said: `${label}, ${
          amount
            ? this.words.amountSaid(amount)
            : this.words.t('WATER_NO_VALUE')
        }`,
      };
    });
  });

  /** "13 · last today": its brews and the last use, where it has brews. */
  protected readonly brews = computed(() => {
    const use = this.usage.byWater().get(this.water().config.uuid);
    if (!use || use.brews === 0) {
      return undefined;
    }
    const count = this.words.number(use.brews);
    const last = this.words.lastUsed(use.lastBrew);
    return {
      value: last
        ? `${count} · ${this.words.t('MILL_CARD_SAY_LAST', { date: last.shown })}`
        : count,
      said: [
        this.words.t('WATER_BREWS_WITH'),
        this.words.brews(use.brews),
        last ? this.words.t('MILL_CARD_SAY_LAST', { date: last.said }) : '',
      ]
        .filter((part) => part !== '')
        .join(', '),
    };
  });

  protected async showPhotos(): Promise<void> {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyWater(this.water()));
  }

  /** The row is gone once the photo shows; the focus moves to the photo. */
  protected async addPhoto(): Promise<void> {
    if (await this.menu.addPhoto(this.water())) {
      afterNextRender(() => this.photoButton()?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }

  protected async showBrews(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.water().config.uuid,
      'water',
    );
  }
}

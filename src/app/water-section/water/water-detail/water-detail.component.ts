import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  beakerOutline,
  cameraOutline,
  documentTextOutline,
  informationCircleOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CardValue,
  CardValuesComponent,
} from '../../../../components/ui/card-values/card-values.component';
import { largeTextOfApp } from '../../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../../components/ui/detail/detail-head.component';
import { DetailPhotoComponent } from '../../../../components/ui/detail/detail-photo.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../../components/ui/value-row/value-row.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import { focusAfterRender } from '../../../../services/a11y/focus-when-shown';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { kilograms } from '../../../../stores/brews/brew-usage-rules';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { countKey } from '../../../../stores/core/count-key';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  WATER_FIELD_LABELS,
  WATER_HARDNESS,
  WATER_MINERALS,
  waterAmount,
} from '../../../../stores/waters/water-card-rules';
import { waterPicture } from '../../../../stores/waters/water-rules';
import { toLegacyWater } from '../../../../stores/waters/water.store';
import { SaidText } from '../../../equipment/equipment-wording';
import { WaterMenu } from '../water-menu';
import { WaterWording } from '../water-wording';

/**
 * What the water detail shows below its bar: the dark head with the first photo, which
 * opens all, or the pack of its profile, else a drop, its name, the profile, hardness,
 * alkalinity and dissolved solids, and where the alkalinity stands against the SCA
 * recommendation; then a card each for the minerals, with their shared unit in the heading,
 * and the note, and one with the way to its brews and, without a photo of its own, to add
 * one. A page on a phone and the right column on a wide tablet give it its bar.
 */
@Component({
  selector: 'app-water-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    CardValuesComponent,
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
    '../../../equipment/equipment-rows.scss',
    './water-detail.component.scss',
  ],
  template: `
    <app-detail-head
      #head
      [name]="water().name"
      [lines]="lines()"
      [titleId]="titleId() || null"
    >
      <app-detail-photo
        bqLead
        [icon]="picture().icon"
        [image]="picture().image"
        [photos]="photos()"
        [label]="photoSaid()"
        (opened)="showPhotos()"
      />
      <app-value-row bqBelow class="values" inHead [values]="values()" />
      @if (khHint(); as hint) {
        <p bqBelow class="hint">
          <ion-icon name="information-circle-outline" aria-hidden="true" />
          <span aria-hidden="true"
            >{{ hint.text }} <span class="range">{{ hint.range }}</span></span
          >
          <span class="visually-hidden">{{ hint.said }}</span>
        </p>
      }
      <!-- Without the picture its photos are opened by a word. -->
      @if (photos().length > 0 && head.bare()) {
        <app-detail-photo
          bqBelow
          [word]="true"
          [label]="
            'WATER_DETAIL_PHOTOS_SCREEN_READER'
              | translate: { waterName: water().name }
          "
          (opened)="showPhotos()"
        />
      }
    </app-detail-head>

    <div class="detail">
      <app-detail-group
        icon="beaker-outline"
        data-group="minerals"
        [headingLevel]="2"
        [heading]="mineralsTitle().shown"
        [said]="mineralsTitle().said"
      >
        @if (minerals().length > 0) {
          <app-card-values [values]="minerals()" />
        }
        @if (missing(); as names) {
          <p class="missing">
            {{ 'WATER_NO_VALUES_FOR' | translate: { names } }}
          </p>
        }
      </app-detail-group>

      @if (water().note) {
        <app-detail-group
          icon="document-text-outline"
          data-group="note"
          [headingLevel]="2"
          [heading]="'NOTES' | translate"
        >
          <p class="note">{{ water().note }}</p>
        </app-detail-group>
      }

      @if (brews() || photos().length === 0) {
        <div class="bq-section-card" data-group="more">
          <ion-list class="bq-rows" lines="full">
            @if (brews(); as use) {
              <ion-item
                class="brews"
                button
                detail="true"
                (click)="showBrews()"
              >
                <ion-icon
                  slot="start"
                  name="beanconqueror-nodo-coffee"
                  aria-hidden="true"
                />
                <ion-label>
                  <span class="entry">
                    <span class="words">
                      <span class="name">{{
                        'NAV_BREWS' | translate
                      }}</span><span class="visually-hidden">, </span>
                      @if (use.shown) {
                        <span class="hint"
                          ><span aria-hidden="true">{{ use.shown }}</span
                          ><span class="visually-hidden"
                            >{{ use.said }},
                          </span></span
                        >
                      }
                    </span>
                    <span class="bq-figure">{{ use.count }}</span>
                  </span>
                </ion-label>
              </ion-item>
            }
            @if (photos().length === 0) {
              <ion-item
                class="add-photo"
                button
                detail="false"
                (click)="addPhoto()"
              >
                <ion-icon
                  slot="start"
                  name="camera-outline"
                  aria-hidden="true"
                />
                <ion-label
                  ><span class="name">{{
                    'ADD_PHOTO' | translate
                  }}</span></ion-label
                >
              </ion-item>
            }
          </ion-list>
        </div>
      }
    </div>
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
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly water = input.required<DeepReadonly<IWater>>();
  /** Beside the list: the name is the title of the column by this id. */
  public readonly titleId = input('');

  public constructor() {
    addIcons({
      beakerOutline,
      cameraOutline,
      documentTextOutline,
      informationCircleOutline,
    });
  }

  protected readonly large = largeTextOfApp();
  protected readonly photos = computed(() => this.water().attachments ?? []);
  /** The pack of its profile, else the drop; its own photo comes before both. */
  protected readonly picture = computed(() => waterPicture(this.water().type));
  protected readonly photoSaid = computed(() =>
    this.words.t('WATER_DETAIL_PHOTO_SAY', {
      count: this.photos().length,
      name: this.water().name,
    }),
  );

  /** The profile a water was made from, unless its name says it; a custom water has none. */
  protected readonly lines = computed((): string[][] => {
    const { type, name } = this.water();
    const profile =
      type && type !== WATER_TYPES.CUSTOM_WATER
        ? this.words.t(`WATER_TYPE_${type}`)
        : '';
    return ['', name].includes(profile) ? [] : [[profile]];
  });

  /** Hardness, alkalinity and dissolved solids, said with their units. */
  protected readonly values = computed((): ValuePair[] =>
    WATER_HARDNESS.map((field) => {
      const amount = waterAmount(this.water(), field);
      return {
        label: WATER_FIELD_LABELS[field],
        value: amount ? this.words.number(amount.value) : '–',
        unit: amount?.unit && this.words.unit(amount.unit),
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

  /** The minerals with a value. */
  private readonly known = computed(() =>
    WATER_MINERALS.map((field) => ({
      field,
      amount: waterAmount(this.water(), field),
    })).filter(({ amount }) => amount !== undefined),
  );

  /** The unit all of them share, named once in the heading. */
  private readonly mineralUnit = computed(() => {
    const units = new Set(this.known().map(({ amount }) => amount.unit));
    const [unit] = units;
    return units.size === 1 ? unit : undefined;
  });

  /** "Minerals · mg/L", said "Minerals in milligrams per litre". */
  protected readonly mineralsTitle = computed(() =>
    this.words.mineralsTitle(this.mineralUnit()),
  );

  /** The unit stands at a value only where the minerals have different ones. */
  protected readonly minerals = computed((): CardValue[] => {
    const shared = this.mineralUnit();
    return this.known().map(({ field, amount }) => {
      const number = this.words.number(amount.value);
      return {
        key: field,
        label: this.words.t(WATER_FIELD_LABELS[field]),
        shown: shared ? number : this.words.amount(amount),
        spoken: this.words.amountSaid(amount),
        figure: {
          number,
          unit: !shared && amount.unit ? this.words.unit(amount.unit) : '',
        },
      };
    });
  });

  /** "Sodium, Potassium": the minerals without a value. */
  protected readonly missing = computed(() =>
    WATER_MINERALS.filter((field) => !waterAmount(this.water(), field))
      .map((field) => this.words.t(WATER_FIELD_LABELS[field]))
      .join(', '),
  );

  /** "last today · 38.4 l used" and how many, where it has brews. */
  protected readonly brews = computed(() => {
    const use = this.usage.byWater().get(this.water().config.uuid);
    if (!use || use.brews === 0) {
      return undefined;
    }
    const last = this.words.lastUsed(use.lastBrew);
    const used = this.used(use.quantity);
    const line = (kind: 'shown' | 'said', joint: string) =>
      [
        last && this.words.t('MILL_CARD_SAY_LAST', { date: last[kind] }),
        used?.[kind],
      ]
        .filter((part) => !!part)
        .join(joint);
    return {
      count: this.words.number(use.brews),
      shown: line('shown', '\u00a0· '),
      said: line('said', ', '),
    };
  });

  /** "38.4 l used", said "38.4 litres used"; undefined below 50 g, which are no 0.1 l. */
  private used(grams: number): SaidText | undefined {
    // A gram counts as a millilitre, as everywhere in the app.
    const litres = kilograms(grams);
    if (!(litres > 0)) {
      return undefined;
    }
    const number = this.words.number(litres);
    const said = countKey(
      'WATER_DETAIL_USED_SCREEN_READER',
      litres,
      this.words.language(),
    );
    return {
      shown: this.words.t('WATER_DETAIL_USED', {
        amount: `${number}\u00a0l`,
      }),
      said: this.words.t(said.key, { litres: number }),
    };
  }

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
      focusAfterRender(this.injector, () =>
        this.host.querySelector<HTMLElement>('app-detail-photo button'),
      );
    }
  }

  protected async showBrews(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.water().config.uuid,
      'water',
    );
  }
}

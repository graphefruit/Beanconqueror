import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { PhotoViewComponent } from '../../../components/photo-view/photo-view.component';
import {
  CardHeartComponent,
  CardRating,
  CardRatingComponent,
  CardSignComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../../components/ui/card-values/card-values.component';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import { mainAction } from '../../../stores/beans/bean-action-rules';
import {
  beanBrewsLeft,
  beanCardValue,
  beanRemaining,
  beanSigns,
  portionsRest,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanDetailGroupId,
  beanDetailGroups,
  beanDetailHead,
  BeanDetailKey,
  HeadPart,
} from '../../../stores/beans/bean-detail-rules';
import {
  BeanFieldKey,
  beanFieldLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  beanAgeInDays,
  hasPhotos,
  isBlend,
  isFrozen,
  isSelfRoasted,
  roastWeightLoss,
} from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountValue,
  costValue,
  countFigure,
  durationText,
  ratingText,
  settingsDay,
  temperatureValue,
  ValueText,
  weightLossText,
} from '../../../stores/core/value-text';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import {
  portionRoastOf,
  roastAmountText,
} from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { frozenPortions } from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CuppingAromasSheetComponent } from '../../cupping/cupping-aromas-sheet/cupping-aromas-sheet.component';
import {
  cuppingCell,
  flavorCells,
  groupedFlavors,
} from '../../cupping/cupping-texts';
import { CuppingViewSheetComponent } from '../../cupping/cupping-view-sheet/cupping-view-sheet.component';
import { beanRestLine } from '../bean-card/bean-card-texts';
import { BeanRestComponent } from '../bean-card/bean-rest.component';
import { BeanMenu } from '../bean-menu';

/** The headings of the groups. */
const HEADINGS: Readonly<Record<BeanDetailGroupId, string>> = {
  freshness: 'BEAN_DETAIL_GROUP_FRESHNESS',
  roast: 'BEAN_DETAIL_GROUP_ROAST',
  roastLog: 'BEAN_DETAIL_GROUP_ROAST_LOG',
  origin: 'BEAN_DETAIL_GROUP_ORIGIN',
  purchase: 'BEAN_DETAIL_GROUP_PURCHASE',
  tasting: 'BEAN_DETAIL_GROUP_TASTING',
  note: 'DETAIL_GROUP_NOTE',
  photos: 'DETAIL_GROUP_PHOTOS',
};

/** Labels the bean form has no field for, or a longer one. */
const LABELS: Partial<Record<BeanDetailKey, string>> = {
  age: 'BEAN_SORT_BEAN_AGE',
  // Shorter than in the form, so two dates share a row.
  bestDate: 'BEAN_DETAIL_BEST_DATE',
  openDate: 'BEAN_DETAIL_OPEN_DATE',
  frozenDate: 'BEAN_DATA_FROZEN_DATE',
  unfrozenDate: 'BEAN_DATA_UNFROZEN_DATE',
  frozenId: 'BEAN_DATA_FROZEN_ID',
  flavors: 'CUPPING.YOUR_AROMAS',
  cupping: 'CUPPING.YOUR_CUPPING',
  cupping_note: 'BREW_DETAIL_CUPPING_NOTE',
  frozenStorageType: 'BEAN_DATA_FROZEN_STORAGE_TYPE',
  frozenNote: 'BEAN_DATA_FROZEN_NOTE',
  roaster_machine: 'ROASTING_SECTION.BEAN.ROASTER_MACHINE',
  green_bean_weight: 'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
  weight_after: 'BEAN_DATA_WEIGHT_AFTER_ROASTING',
  weight_loss: 'ROASTING_SECTION.BEAN.WEIGHT_LOSS',
  whole_roast: 'BEAN_DETAIL_WHOLE_ROAST',
  roast_length: 'ROASTING_SECTION.BEAN.ROAST_LENGTH',
  first_crack: 'BEAN_DETAIL_FIRST_CRACK',
  second_crack: 'BEAN_DETAIL_SECOND_CRACK',
  drop_temperature: 'ROASTING_SECTION.BEAN.DROP_TEMPERATURE',
  outside_temperature: 'ROASTING_SECTION.BEAN.OUTSIDE_TEMPERATURE',
  humidity: 'ROASTING_SECTION.BEAN.HUMIDITY',
  decaffeinated: 'BEAN_DATA_DECAFFEINATED',
};

/** The values of a variety, in the order of the form. */
const VARIETY: readonly (keyof IBeanInformation & BeanDetailKey)[] = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'certification',
  'percentage',
  'purchasing_price',
  'fob_price',
];

/** Values over the full width: long texts and names. */
const WIDE: readonly BeanDetailKey[] = [
  'aromatics',
  'flavors',
  'cupping',
  'cupping_note',
  'url',
  'frozenNote',
  'roaster_machine',
  'certification',
];

/** A group as the details show it. */
interface ShownGroup {
  readonly id: BeanDetailGroupId;
  readonly heading: string;
  readonly values: readonly CardValue[];
}

/**
 * The details of a bean, over the list it was opened from: the head as the
 * card of the bean (photo, name, facts and roaster, rating, heart) with the
 * rest of the bag, then its values in topical groups (`beanDetailGroups`):
 * freshness, roast, the roast log of a bean the user roasted, origin (a
 * line per variety of a blend), purchase, tasting, note and photos; at the
 * end the brews of the bean, which open its brew list. The bar edits and
 * opens the sheet "More actions"; the main button brews, thaws or takes an
 * archived bean back. It follows the stored bean and closes once the bean
 * leaves its list or is deleted.
 */
@Component({
  selector: 'app-beans-detail',
  templateUrl: './beans-detail.component.html',
  styleUrls: ['./beans-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PhotoViewComponent,
    BeanRestComponent,
    CardValuesComponent,
    CardRatingComponent,
    CardHeartComponent,
    CardSignComponent,
    DetailBarComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    SaveLineComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonFooter,
    IonIcon,
  ],
})
export class BeansDetailComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly menu = inject(BeanMenu);
  private readonly today = inject(AppClock).today;

  public static readonly COMPONENT_ID: string = 'bean-detail';

  /**
   * The bean to show; legacy callers hand in a `Bean`. Shown is the stored
   * state of the bean with this uuid, or this bean if it is not stored.
   */
  public readonly bean = input.required<DeepReadonly<IBean>>();

  private readonly settingsStore = inject(SettingsStore);
  protected readonly menuOpen = signal(false);

  protected readonly shown = computed(
    () => this.beanStore.byUuid().get(this.bean().config.uuid) ?? this.bean(),
  );
  private readonly usageStore = inject(BeanUsageStore);
  private readonly t = appText();
  private readonly language = appLanguage();
  // Each a part of the settings, so a change elsewhere writes nothing anew.
  private readonly currency = computed(
    () => this.settingsStore.settings().currency,
  );
  private readonly ratingMax = computed(
    () => this.settingsStore.settings().bean_rating,
  );
  private readonly ratingSteps = computed(
    () => this.settingsStore.settings().bean_rating_steps,
  );
  private readonly parameters = computed(
    () => this.settingsStore.settings().bean_manage_parameters,
  );
  private readonly freezing = computed(
    () => this.settingsStore.settings().freeze_coffee_beans === true,
  );
  private readonly dateFormat = computed(
    () => this.settingsStore.settings().date_format,
  );
  private readonly usage = computed(
    () => this.usageStore.usage().get(this.shown().config.uuid) ?? NO_USAGE,
  );

  /** The photo view takes a legacy bean. */
  protected readonly photoBean = computed(() => toLegacyBean(this.shown()));
  protected readonly photo = computed(() =>
    this.head().photo ? this.shown().attachments[0] : undefined,
  );
  /** The roast a frozen portion comes from, with all its portions. */
  private readonly portionRoast = computed(() =>
    portionRoastOf(this.roastIndex(), this.shown()),
  );
  /** Its frozen portions, without the bag left open. */
  private readonly portions = computed(() =>
    frozenPortions(this.portionRoast()?.beans ?? []),
  );
  private readonly head = computed(() => {
    const bean = this.shown();
    const portion = this.portions().findIndex(
      (one) => one.config.uuid === bean.config.uuid,
    );
    return beanDetailHead(
      bean,
      this.freezing(),
      portion < 0 ? undefined : portion + 1,
    );
  });
  /** "Archived", frozen or thawed, and the roaster. */
  protected readonly lines = computed((): string[][] => {
    const parts = this.head().parts.map((part) => this.part(part));
    return parts.length > 0 ? [parts] : [];
  });
  /**
   * Snowflake and flame in the head as on the card, said where the lines do
   * not name them: a portion names its id instead of "Frozen".
   */
  protected readonly signs = computed(() => {
    const lines = this.lines().flat();
    return beanSigns(this.shown()).map((sign) => {
      const text = this.t(sign.key);
      return { icon: sign.icon, said: lines.includes(text) ? '' : text };
    });
  });
  /** "★ 4" in the head, where the rating is switched on and given. */
  protected readonly rating = computed((): CardRating | undefined => {
    const bean = this.shown();
    if (!this.parameters().rating || !(bean.rating > 0)) {
      return undefined;
    }
    const text = ratingText(
      bean.rating,
      this.ratingMax(),
      this.ratingSteps(),
      this.language(),
      this.t,
    );
    return text ? { label: this.t('BREW_DATA_RATING'), ...text } : undefined;
  });
  /** The rest of the bag below the head, as its card shows it. */
  protected readonly rest = computed(() => {
    const bean = this.shown();
    if (!this.parameters().weight) {
      return undefined;
    }
    const usage = this.usageStore.usage();
    const remaining = beanRemaining(bean, this.usage());
    return beanRestLine({
      weight: bean.weight,
      remaining,
      compact: false,
      brewsLeft: beanBrewsLeft(remaining.grams, this.usage()),
      portions: isFrozen(bean)
        ? portionsRest(
            [bean],
            (portion) => (usage.get(portion.config.uuid) ?? NO_USAGE).grams,
          )
        : undefined,
      language: this.language(),
      t: this.t,
    });
  });

  protected readonly note = computed(() =>
    String(this.shown().note ?? '').trim(),
  );

  /** The groups with their values; a group without one is gone. */
  protected readonly groups = computed((): ShownGroup[] => {
    const bean = this.shown();
    const varieties = bean.bean_information ?? [];
    const groups = beanDetailGroups({
      freezing: this.freezing(),
      selfRoasted: isSelfRoasted(bean),
      varieties:
        varieties.length === 0
          ? 'none'
          : varieties.length > 1 || isBlend(bean)
            ? 'several'
            : 'one',
      has: (key) => {
        switch (key) {
          case 'note':
            return this.note() !== '';
          case 'attachments':
            return hasPhotos(bean);
          default:
            return this.valuesOf(key).length > 0;
        }
      },
    });
    return groups.map((group) => ({
      id: group.id,
      heading: this.t(HEADINGS[group.id]),
      values: group.keys.flatMap((key) => this.valuesOf(key)),
    }));
  });

  /** "Brews of this bean · 12 · last 13.12.2026", none without brews. */
  protected readonly brews = computed(() => {
    const usage = this.usage();
    if (usage.brews <= 0) {
      return undefined;
    }
    const count = numberText(usage.brews, this.language(), { max: 0 });
    const last =
      usage.lastBrewAt === undefined
        ? ''
        : this.t('BEAN_DETAIL_LAST_BREW', {
            date: settingsDay(usage.lastBrewAt, this.dateFormat()),
          });
    return {
      count,
      last,
      said: [this.t('BEAN_DETAIL_BREWS'), count, last]
        .filter((part) => !!part)
        .join(', '),
    };
  });

  /** Brew, thaw or take back: the main action of the bean. */
  protected readonly main = computed(() =>
    mainAction(this.shown(), this.freezing()),
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
    closeWhenGone(
      () => this.beanStore.byUuid().has(this.bean().config.uuid),
      () => this.dismiss(),
    );
  }

  public ionViewDidEnter() {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.DETAIL,
    );
  }

  /** The cells of `key`; none where the bean has no value. */
  private valuesOf(key: BeanDetailKey): CardValue[] {
    return (this.cells[key] ?? (() => this.variety(key)))();
  }

  private readonly dayOf =
    (
      key:
        | 'roastingDate'
        | 'bestDate'
        | 'openDate'
        | 'buyDate'
        | 'frozenDate'
        | 'unfrozenDate',
    ) =>
    () =>
      this.cell(key, this.dayOfSettings(this.shown()[key]));
  private readonly textOf =
    (
      key:
        | 'frozenId'
        | 'ean_article_number'
        | 'cupping_points'
        | 'aromatics'
        | 'frozenNote',
    ) =>
    () =>
      this.cell(key, { shown: String(this.shown()[key] ?? '').trim() });
  private readonly amountOf =
    (key: BeanDetailKey, value: () => unknown, unit: string) => () =>
      this.cell(key, amountValue(Number(value()), unit, this.language()));
  private readonly temperatureOf =
    (key: 'drop_temperature' | 'outside_temperature') => () =>
      this.cell(
        key,
        temperatureValue(
          Number(this.shown().bean_roast_information?.[key]),
          this.language(),
        ),
      );
  private roastLog() {
    return this.shown().bean_roast_information;
  }

  /** How each value of the details is written; a variety by `variety`. */
  private readonly cells: Partial<Record<BeanDetailKey, () => CardValue[]>> = {
    roastingDate: this.dayOf('roastingDate'),
    bestDate: this.dayOf('bestDate'),
    openDate: this.dayOf('openDate'),
    buyDate: this.dayOf('buyDate'),
    frozenDate: this.dayOf('frozenDate'),
    unfrozenDate: this.dayOf('unfrozenDate'),
    age: () => (this.shown().roastingDate ? this.cell('age', this.age()) : []),
    frozenId: this.textOf('frozenId'),
    ean_article_number: this.textOf('ean_article_number'),
    cupping_points: this.textOf('cupping_points'),
    aromatics: this.textOf('aromatics'),
    flavors: () => this.flavorCell(),
    cupping: () => [
      cuppingCell(
        this.t('CUPPING.YOUR_CUPPING'),
        this.shown().cupping,
        this.shown().cupped_flavor,
        this.translate,
        this.language(),
        // Next to the points of the roaster (of 100), why this one is of 110.
        {
          text: this.t('CUPPING_SCORE_TOOLTIP'),
          topic: this.t('CUPPING.YOUR_CUPPING'),
        },
      ),
    ],
    cupping_note: () =>
      this.cell('cupping_note', {
        shown: String(this.shown().cupping?.notes ?? '').trim(),
      }),
    frozenNote: this.textOf('frozenNote'),
    frozenStorageType: () => this.storageType(),
    roast_range: () => this.roastRange(),
    bean_roasting_type: () => this.cardCell('bean_roasting_type'),
    roast: () => this.cardCell('roast'),
    beanMix: () => this.cardCell('beanMix'),
    decaffeinated: () =>
      this.shown().decaffeinated
        ? this.cell('decaffeinated', { shown: this.t('YES') })
        : [],
    cost: () => {
      const cost = Number(this.shown().cost);
      return cost > 0
        ? this.cell('cost', costValue(cost, this.language(), this.currency()))
        : [];
    },
    weight: this.amountOf('weight', () => this.shown().weight, 'g'),
    url: () =>
      this.cell('url', { shown: String(this.shown().url ?? '').trim() }, true),
    co2e_kg: this.amountOf('co2e_kg', () => this.shown().co2e_kg, 'kg'),
    varieties: () => this.varietyLines(),
    roaster_machine: () =>
      this.cell('roaster_machine', {
        shown:
          this.roastingMachines().find(
            (machine) =>
              machine.config.uuid === this.roastLog()?.roaster_machine,
          )?.name ?? '',
      }),
    green_bean_weight: this.amountOf(
      'green_bean_weight',
      () => this.roastLog()?.green_bean_weight,
      'g',
    ),
    weight_after: this.amountOf('weight_after', () => this.shown().weight, 'g'),
    whole_roast: () => {
      const roast = this.portionRoast();
      if (!roast) {
        return [];
      }
      const language = this.language();
      const portions = countKey(
        'ROAST_ROW_PORTIONS',
        this.portions().length,
        language,
      );
      return this.cell('whole_roast', {
        shown: `${roastAmountText(
          { green: roast.green || null, roasted: roast.roasted || null },
          language,
        )}\u00a0· ${this.t(portions.key, portions.params)}`,
      });
    },
    weight_loss: () => {
      const loss = roastWeightLoss(
        this.roastLog()?.green_bean_weight,
        this.shown().weight,
      );
      return this.cell(
        'weight_loss',
        loss ? weightLossText(loss, this.language()) : undefined,
      );
    },
    roast_length: () =>
      this.cell('roast_length', this.duration(this.roastLog()?.roast_length)),
    first_crack: () =>
      this.crack(
        'first_crack',
        this.roastLog()?.first_crack_minute,
        this.roastLog()?.first_crack_temperature,
      ),
    second_crack: () =>
      this.crack(
        'second_crack',
        this.roastLog()?.second_crack_minute,
        this.roastLog()?.second_crack_temperature,
      ),
    drop_temperature: this.temperatureOf('drop_temperature'),
    outside_temperature: this.temperatureOf('outside_temperature'),
    humidity: this.amountOf('humidity', () => this.roastLog()?.humidity, '%'),
  };

  private storageType(): CardValue[] {
    const type = this.shown().frozenStorageType;
    return type && type !== BEAN_FREEZING_STORAGE_ENUM.UNKNOWN
      ? this.cell('frozenStorageType', {
          shown: this.t(`BEAN_FREEZING_STORAGE_TYPE_${type}`),
        })
      : [];
  }

  private roastRange(): CardValue[] {
    const range = this.shown().roast_range;
    if (!(range > 0)) {
      return [];
    }
    // "2 von 5" is set as one number, like the other numbers.
    const shown = this.t('BEAN_DETAIL_ROAST_RANGE', {
      value: numberText(range, this.language(), { max: 1 }),
    });
    return this.cell('roast_range', {
      shown,
      figure: { number: shown, unit: '' },
    });
  }

  /** A value of one variety, as stored. */
  private variety(key: BeanDetailKey): CardValue[] {
    const one = this.shown().bean_information?.[0];
    if (!one || !VARIETY.includes(key as (typeof VARIETY)[number])) {
      return [];
    }
    const value = String(one[key as keyof IBeanInformation] ?? '').trim();
    if (key === 'elevation' && /^\d+$/.test(value)) {
      return this.cell(
        key,
        amountValue(Number(value), 'm', this.language(), 0),
      );
    }
    return value === '0' ? [] : this.cell(key, { shown: value });
  }

  /** One line per variety of a blend: its share, then what is known of it. */
  private varietyLines(): CardValue[] {
    return (this.shown().bean_information ?? []).flatMap((variety, index) => {
      const parts = VARIETY.filter((key) => key !== 'percentage')
        .map((key) => String(variety[key] ?? '').trim())
        .filter((part) => part !== '' && part !== '0');
      const share = Number(variety.percentage);
      const number = { number: index + 1 };
      const label =
        share > 0
          ? this.t('BEAN_DETAIL_VARIETY_SHARE', {
              ...number,
              share: numberText(share, this.language(), { max: 1 }),
            })
          : this.t('BEAN_DETAIL_VARIETY', number);
      return parts.length > 0
        ? [
            {
              key: `variety-${index}`,
              label,
              shown: parts.join(' · '),
              wide: true,
            },
          ]
        : [];
    });
  }

  /** "7:45 · 196 °C": when the crack came, and at what temperature. */
  private crack(
    key: BeanDetailKey,
    seconds: number | undefined,
    temperature: number | undefined,
  ): CardValue[] {
    const parts = [
      this.duration(seconds),
      temperatureValue(Number(temperature), this.language()),
    ].filter((part) => part !== undefined);
    return this.cell(key, {
      shown: parts.map((part) => part.shown).join(' · '),
      spoken: parts.map((part) => part.spoken).join(', '),
    });
  }

  /** A time of the roast in seconds: "12:05", said "12 minutes 5 seconds". */
  private duration(seconds: number | undefined): ValueText | undefined {
    return durationText(Number(seconds) || 0, 0, 0, this.language(), this.t);
  }

  /** A value as the bean card writes it. */
  private cardCell(
    key: 'bean_roasting_type' | 'roast' | 'beanMix',
  ): CardValue[] {
    const value = beanCardValue(this.shown(), key);
    return !value || 'date' in value || 'cost' in value || 'flavors' in value
      ? []
      : this.cell(key, { shown: this.part(value) });
  }

  private cell(
    key: BeanDetailKey,
    text: (Partial<ValueText> & { readonly shown: string }) | undefined,
    link = false,
  ): CardValue[] {
    return text?.shown
      ? [
          {
            key,
            label: this.t(LABELS[key] ?? beanFieldLabel(key as BeanFieldKey)),
            shown: text.shown,
            spoken: text.spoken,
            figure: text.figure,
            wide: WIDE.includes(key) || undefined,
            link: link || undefined,
          },
        ]
      : [];
  }

  /** A stored day in the date format of the settings. */
  private dayOfSettings(stored: string | undefined): ValueText | undefined {
    const shown = settingsDay(stored, this.dateFormat());
    return shown ? { shown, spoken: shown } : undefined;
  }

  /** "12 Tage": the age of the bean, read on the day of the clock. */
  private age(): ValueText | undefined {
    const days = beanAgeInDays(
      this.shown(),
      this.today(),
      this.usage().lastBrewAt,
    );
    const text = countKey('BEAN_AGE.DAYS', days, this.language());
    return countFigure(this.t(text.key, text.params), String(days));
  }

  private part(part: HeadPart): string {
    return 'portion' in part
      ? this.t('BEAN_DETAIL_PORTION', { part: part.portion })
      : 'key' in part
        ? this.t(part.key)
        : part.text;
  }

  protected open(key: string): void {
    if (key === 'url') {
      this.openURL();
    } else if (key === 'cupping') {
      void this.showCupping();
    } else if (key === 'flavors:all') {
      void CuppingAromasSheetComponent.open(
        this.modalController,
        this.tabletLayout.tablet(),
        this.t('CUPPING.YOUR_AROMAS'),
        groupedFlavors(this.shown().cupped_flavor, this.translate),
      );
    }
  }

  /** The own aromas, those of the wheel with their colour. */
  private flavorCell(): CardValue[] {
    return flavorCells(
      'flavors',
      this.t('CUPPING.YOUR_AROMAS'),
      this.shown().cupped_flavor,
      this.translate,
    );
  }

  /**
   * The cupping to read, and from there to edit; a bean not cupped yet
   * opens the cupping page at once.
   */
  private async showCupping(): Promise<void> {
    const entry = this.shown();
    await CuppingViewSheetComponent.showOrEdit(
      this.modalController,
      this.tabletLayout.tablet(),
      entry.cupping,
      () => this.uiBeanHelper.cupBean(toLegacyBean(entry)),
    );
  }

  public async edit() {
    await this.uiBeanHelper.editBean(toLegacyBean(this.shown()));
  }

  /** The sheet of "…", without details and editing. */
  protected async more(): Promise<void> {
    this.menuOpen.set(true);
    const role = await this.menu.pick(this.shown(), { inDetail: true });
    this.menuOpen.set(false);
    await this.menu.run(this.shown(), role, () => this.dismiss());
  }

  protected async runMain(): Promise<void> {
    await this.menu.run(this.shown(), this.main().role, () => this.dismiss());
  }

  protected async showBrews(): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.SHOW_BREWS);
  }

  protected async toggleFavourite(): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.TOGGLE_FAVOURITE);
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BeansDetailComponent.COMPONENT_ID,
    );
  }

  public openURL() {
    const url = this.shown().url;
    if (url) {
      this.uiHelper.openExternalWebpage(url);
    }
  }
}

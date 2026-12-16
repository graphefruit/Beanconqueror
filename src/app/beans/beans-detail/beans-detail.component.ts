import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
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

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { PhotoViewComponent } from '../../../components/photo-view/photo-view.component';
import {
  CardHeartComponent,
  CardRating,
  CardRatingComponent,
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
import { DayClock } from '../../../services/clock/day-clock';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import { beanBar } from '../../../stores/beans/bean-action-rules';
import {
  beanCardValue,
  beanRemaining,
  beanSubline,
  Part,
  portionsRest,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanDetailGroupId,
  beanDetailGroups,
  BeanDetailKey,
} from '../../../stores/beans/bean-detail-rules';
import {
  BeanCardKey,
  BeanFieldKey,
  beanFieldLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  beanAgeInDays,
  crackTime,
  hasPhotos,
  isBlend,
  isFrozen,
  isSelfRoasted,
  roastTime,
  roastWeightLoss,
} from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountText,
  costText,
  countFigure,
  NO_VALUE,
  ratingText,
  restText,
  temperatureValue,
  ValueText,
} from '../../../stores/core/value-text';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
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
  frozenStorageType: 'BEAN_DATA_FROZEN_STORAGE_TYPE',
  frozenNote: 'BEAN_DATA_FROZEN_NOTE',
  roaster_machine: 'ROASTING_SECTION.BEAN.ROASTER_MACHINE',
  green_bean_weight: 'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
  weight_after: 'BEAN_DATA_WEIGHT_AFTER_ROASTING',
  weight_loss: 'ROASTING_SECTION.BEAN.WEIGHT_LOSS',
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
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly menu = inject(BeanMenu);
  private readonly now = inject(DayClock).now;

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
  /** The values of the bean, written as its card writes them. */
  protected readonly texts = computed(() => {
    const bean = this.shown();
    const language = this.language();
    const left = beanRemaining(
      bean,
      this.usageStore.usage().get(bean.config.uuid) ?? NO_USAGE,
    );
    const cost = Number(bean.cost);
    return {
      weight: amountText(Number(bean.weight), 'g', language) || NO_VALUE,
      rest: restText(left.grams, bean.weight, language, this.t),
      cost: cost > 0 ? costText(cost, language, this.currency()) : NO_VALUE,
      rating:
        ratingText(
          bean.rating,
          this.ratingMax(),
          this.ratingSteps(),
          language,
          this.t,
        )?.shown ?? '',
    };
  });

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
    hasPhotos(this.shown()) ? this.shown().attachments[0] : undefined,
  );
  /** "Archived", the facts of the bean and its roaster, as on its card. */
  protected readonly lines = computed((): string[][] => {
    const bean = this.shown();
    const line = beanSubline(
      bean,
      new Set<BeanCardKey>(this.parameters().roaster ? ['roaster'] : []),
      false,
    );
    const parts = [
      ...(bean.finished ? [this.t('ARCHIVED')] : []),
      ...[...line.facts, ...line.others].map((part) => this.part(part)),
    ];
    return parts.length > 0 ? [parts] : [];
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
    return beanRestLine({
      weight: bean.weight,
      remaining: beanRemaining(bean, this.usage()),
      compact: false,
      frozen: isFrozen(bean)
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
    const groups = beanDetailGroups(this.parameters(), {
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
            date: moment.unix(usage.lastBrewAt).format(this.dateFormat()),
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
  protected readonly main = computed(
    () => beanBar(this.shown(), this.freezing())[1],
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
    let stored = false;
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.beanStore.byUuid().has(this.bean().config.uuid)) {
        stored = true;
      } else if (stored) {
        this.dismiss();
      }
    });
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
      this.cell(key, this.day(this.shown()[key]));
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
      this.cell(key, {
        shown: amountText(Number(value()), unit, this.language()),
      });
  private readonly temperatureOf =
    (key: 'drop_temperature' | 'outside_temperature') => () =>
      this.cell(
        key,
        temperatureValue(
          Number(this.shown().bean_roast_information?.[key]),
          this.language(),
        ),
      );
  private readonly textsOf = (key: 'cost' | 'weight') => () => {
    const shown = this.texts()[key];
    return shown === NO_VALUE ? [] : this.cell(key, { shown });
  };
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
    cost: this.textsOf('cost'),
    weight: this.textsOf('weight'),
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
    weight_loss: () =>
      this.known(
        'weight_loss',
        roastWeightLoss(
          this.roastLog()?.green_bean_weight,
          this.shown().weight,
        ),
      ),
    roast_length: () =>
      this.known(
        'roast_length',
        this.roastLog()?.roast_length
          ? roastTime(this.roastLog().roast_length)
          : '-',
      ),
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
    return range > 0
      ? this.cell('roast_range', {
          shown: this.t('BEAN_DETAIL_ROAST_RANGE', {
            value: numberText(range, this.language(), { max: 1 }),
          }),
        })
      : [];
  }

  /** A value of one variety, as stored. */
  private variety(key: BeanDetailKey): CardValue[] {
    const one = this.shown().bean_information?.[0];
    if (!one || !VARIETY.includes(key as (typeof VARIETY)[number])) {
      return [];
    }
    const value = String(one[key as keyof IBeanInformation] ?? '').trim();
    return value === '0' ? [] : this.cell(key, { shown: value });
  }

  /** One line per variety of a blend: its share, then what is known of it. */
  private varietyLines(): CardValue[] {
    const parameters = this.parameters();
    return (this.shown().bean_information ?? []).flatMap((variety, index) => {
      const parts = VARIETY.filter(
        (key) => key !== 'percentage' && parameters[key] === true,
      )
        .map((key) => String(variety[key] ?? '').trim())
        .filter((part) => part !== '' && part !== '0');
      const share = Number(variety.percentage);
      const number = { number: index + 1 };
      const label =
        parameters.percentage && share > 0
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
    const time = crackTime(seconds);
    const degrees = temperatureValue(Number(temperature), this.language());
    const parts = [time === '-' ? '' : time, degrees?.shown ?? ''].filter(
      (part) => part !== '',
    );
    return this.cell(key, { shown: parts.join(' · ') });
  }

  /** A text of a rule, '-' where it knows none. */
  private known(key: BeanDetailKey, text: string): CardValue[] {
    return text === '-' ? [] : this.cell(key, { shown: text });
  }

  /** A value as the bean card writes it. */
  private cardCell(
    key: 'bean_roasting_type' | 'roast' | 'beanMix',
  ): CardValue[] {
    const value = beanCardValue(this.shown(), key);
    return value && !('date' in value) && !('cost' in value)
      ? this.cell(key, { shown: this.part(value) })
      : [];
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
  private day(stored: string | undefined): { shown: string } | undefined {
    return stored
      ? { shown: moment(stored).format(this.dateFormat()) }
      : undefined;
  }

  /** "12 Tage": the age of the bean, read on the day of the clock. */
  private age(): ValueText | undefined {
    const days = beanAgeInDays(
      this.shown(),
      this.now(),
      this.usage().lastBrewAt,
    );
    const text = countKey('BEAN_AGE.DAYS', days, this.language());
    return countFigure(this.t(text.key, text.params), String(days));
  }

  private part(part: Part): string {
    return 'key' in part ? this.t(part.key) : part.text;
  }

  protected open(key: string): void {
    if (key === 'url') {
      this.openURL();
    }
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

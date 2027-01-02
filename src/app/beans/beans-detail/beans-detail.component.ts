import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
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
import {
  chevronForwardOutline,
  documentTextOutline,
  imagesOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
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
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import {
  DetailHeadComponent,
  DetailHeadPart,
} from '../../../components/ui/detail/detail-head.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { addShareIcon, SHARE_ICON } from '../../../components/ui/share-icon';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import {
  BeanRole,
  detailKeys,
  ShowBean,
} from '../../../stores/beans/bean-action-rules';
import {
  beanBrewsLeft,
  beanCardValue,
  beanRemaining,
  perKgBasis,
  signOf,
  withStates,
} from '../../../stores/beans/bean-card-rules';
import {
  BEAN_DETAIL_ICONS,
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
  hasPhotos,
  isBlend,
  isFrozen,
  isScannedBean,
  isSelfRoasted,
  roastDateAhead,
  roastWeightLoss,
  shownAgeInDays,
  storedTime,
} from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountValue,
  costPerKgText,
  costValue,
  countFigure,
  dateFormatsOf,
  dayText,
  durationText,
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
import {
  frozenPortions,
  portionNumbers,
} from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CuppingAromasSheetComponent } from '../../cupping/cupping-aromas-sheet/cupping-aromas-sheet.component';
import {
  cuppingCell,
  flavorCells,
  groupedFlavors,
} from '../../cupping/cupping-texts';
import { CuppingViewSheetComponent } from '../../cupping/cupping-view-sheet/cupping-view-sheet.component';
import { beanRating, beanRestLine } from '../bean-card/bean-card-texts';
import { BeanRestComponent } from '../bean-card/bean-rest.component';
import { BeanMenu } from '../bean-menu';
import {
  detailCell,
  DetailText,
  originLines,
  originText,
  scoreText,
  webAddress,
} from './bean-detail-texts';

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

/** A value shorter than this may stand beside the heading of its group. */
const SHORT = 20;

/** A group as the details show it. */
interface ShownGroup {
  readonly id: BeanDetailGroupId;
  readonly heading: string;
  readonly values: readonly CardValue[];
  /** One short value and nothing else: it stands beside the heading. */
  readonly single: boolean;
}

/**
 * The details of a bean, over the list it was opened from: the head as the
 * card of the bean (photo, name, facts and roaster, rating, heart) with the
 * rest of the bag, then its values in topical groups (`beanDetailGroups`):
 * freshness, roast, the roast log of a bean the user roasted, origin (a
 * line per variety of a blend), purchase, tasting, note and photos; at the
 * end its brews, which open their list, and sharing it as a picture. A tap
 * on the photo opens the gallery. The bar edits and opens the sheet "More
 * actions"; the foot brews, thaws or takes an archived bean back, with
 * buying again or brewing beside it (`detailKeys`). It follows the stored bean and closes once the bean
 * leaves its list or is deleted. On a wide screen it stands beside the list instead (`inPane`).
 */
@Component({
  selector: 'app-beans-detail',
  templateUrl: './beans-detail.component.html',
  styleUrls: ['./beans-detail.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.in-pane]': 'inPane()' },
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
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanStore = inject(BeanStore);
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly menu = inject(BeanMenu);
  private readonly destroyRef = inject(DestroyRef);
  private readonly today = inject(AppClock).today;

  public static readonly COMPONENT_ID: string = 'bean-detail';

  /**
   * The bean to show; legacy callers hand in a `Bean`. Shown is the stored
   * state of the bean with this uuid, or this bean if it is not stored.
   */
  public readonly bean = input.required<DeepReadonly<IBean>>();

  /** In the right column beside the list, which carries out `acted` and opens the sheet of "…". */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Id of the name, by which the column is named. */
  public readonly titleId = input<string | null>(null);
  /** Beside the list: the sheet of "…" is open. */
  public readonly sheetOpen = input(false);
  public readonly acted = output<BeanRole>();
  /** Shows a bean in the list the details lie over, if there is one. */
  public readonly showInList = input<ShowBean | undefined>(undefined);
  /** Called once what closed the details was taken back. */
  public readonly undoneInList = input<(() => void) | undefined>(undefined);
  public readonly moreAsked = output<void>();

  private readonly settingsStore = inject(SettingsStore);
  protected readonly menuOpen = signal(false);
  protected readonly large = largeTextOfApp();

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
  private readonly words = computed(() => ({
    t: this.t,
    language: this.language(),
    currency: this.currency(),
  }));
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
    // Its place among the portions of its bag, as its card in the list counts it.
    const portion = bean.frozenGroupId
      ? portionNumbers([...this.beanStore.byUuid().values()]).get(
          bean.config.uuid,
        )
      : undefined;
    return beanDetailHead(bean, portion);
  });
  protected readonly frozen = computed(() => isFrozen(this.shown()));
  /** The degree of roast, which colours the tile without a photo. */
  protected readonly degree = computed(
    () => positiveDecimal(this.shown().roast_range) || 0,
  );
  /** "View photos, 2 photos of Kiambu AA". */
  protected readonly photosSaid = computed(() => {
    const bean = this.shown();
    const count = bean.attachments?.length ?? 0;
    return this.t(
      pluralKey('BEAN_DETAIL_PHOTOS_SCREEN_READER', count, this.language()),
      { count, beanName: bean.name },
    );
  });
  /** "Archived", frozen or thawed, the roaster and the roast category. */
  protected readonly lines = computed((): DetailHeadPart[][] => {
    const parts = withStates(this.shown(), this.head().parts).map((part) => ({
      text: this.part(part),
      sign: signOf(part),
    }));
    return parts.length > 0 ? [parts] : [];
  });
  /** The rating in the head, as its card shows it, where it is switched on and given. */
  protected readonly rating = computed((): CardRating | undefined => {
    const rating = this.parameters().rating
      ? beanRating(
          this.shown().rating,
          { max: this.ratingMax(), steps: this.ratingSteps() },
          this.language(),
          this.t,
        )
      : undefined;
    return rating && { label: this.t('BREW_DATA_RATING'), ...rating };
  });
  /** The rest of the bag below the head, as its card shows it. */
  protected readonly rest = computed(() => {
    const bean = this.shown();
    if (!this.parameters().weight) {
      return undefined;
    }
    const remaining = beanRemaining(bean, this.usage());
    const line = beanRestLine({
      weight: bean.weight,
      remaining,
      compact: false,
      // A frozen bean says since when instead.
      brewsLeft: this.frozen()
        ? undefined
        : beanBrewsLeft(remaining.grams, this.usage()),
      frozen: this.frozen(),
      language: this.language(),
      t: this.t,
    });
    const since = this.frozenSince();
    return since ? { ...line, side: since.shown } : line;
  });
  /** "gefroren seit 20. Aug." beside the rest of a frozen bean. */
  protected readonly frozenSince = computed(() => {
    const at = storedTime(this.shown().frozenDate);
    if (!this.frozen() || at === undefined) {
      return undefined;
    }
    this.language();
    const date = dayText(
      at / 1000,
      dateFormatsOf(this.t),
      moment(this.today()),
    );
    return {
      shown: this.t('BEAN_PACK_FROZEN_SINCE', { date: date.shown }),
      said: this.t('BEAN_DETAIL_FROZEN_SINCE_SCREEN_READER', {
        frozenOn: date.spoken,
      }),
    };
  });

  /** A roast date in the future gives no age; the group says so. */
  protected readonly roastAhead = computed(() =>
    roastDateAhead(this.shown().roastingDate, this.today()),
  );
  /** How the bean came into the app, where not by hand. */
  protected readonly sources = computed(() => {
    const bean = this.shown();
    return [
      ...(isScannedBean(bean) ? ['A11Y.SCANNED'] : []),
      ...(bean.shared === true ? ['BEAN_DETAIL_SHARED'] : []),
    ];
  });

  protected readonly note = computed(() =>
    String(this.shown().note ?? '').trim(),
  );

  protected readonly icons = BEAN_DETAIL_ICONS;
  /** The groups with their values; a group without one is gone. */
  protected readonly groups = computed((): ShownGroup[] => {
    const bean = this.shown();
    const varieties = bean.bean_information ?? [];
    const groups = beanDetailGroups({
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
          case 'source':
            return this.sources().length > 0;
          default:
            return this.valuesOf(key).length > 0;
        }
      },
    });
    return groups.map(({ id, keys }) => {
      const values = keys.flatMap((key) => this.valuesOf(key));
      const [only] = values;
      return {
        id,
        heading: this.t(HEADINGS[id]),
        values,
        single:
          keys.length === 1 &&
          values.length === 1 &&
          !only.wide &&
          !only.link &&
          !only.flavors &&
          only.shown.length < SHORT &&
          !(id === 'freshness' && this.roastAhead()),
      };
    });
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

  /** The keys at the foot; of the one beside the main action only buying again has a sign. */
  protected readonly keys = computed(() => {
    const keys = detailKeys(this.shown(), this.freezing());
    const icon =
      keys.beside?.role === BEAN_ACTION.REPEAT ? keys.beside.icon : undefined;
    return { ...keys, icon };
  });
  protected readonly shareIcon = SHARE_ICON;
  protected readonly actions = BEAN_ACTION;

  public constructor() {
    addShareIcon();
    addIcons({
      chevronForwardOutline,
      documentTextOutline,
      imagesOutline,
    });
    closeWhenGone(
      () => this.beanStore.byUuid().has(this.bean().config.uuid),
      // Beside the list another bean follows.
      () => this.inPane() || this.dismiss(),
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
    (key: 'frozenId' | 'ean_article_number' | 'aromatics' | 'frozenNote') =>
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
    age: () => this.cell('age', this.age()),
    frozenId: this.textOf('frozenId'),
    ean_article_number: this.textOf('ean_article_number'),
    cupping_points: () =>
      this.cell('cupping_points', scoreText(this.shown().cupping_points)),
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
      const bean = this.shown();
      const cost = positiveDecimal(bean.cost);
      if (!(cost > 0)) {
        return [];
      }
      const basis = perKgBasis([bean]);
      return this.cell(
        'cost',
        basis
          ? costPerKgText(
              basis.cost,
              basis.weight,
              this.language(),
              this.currency(),
              this.t,
            )
          : costValue(cost, this.language(), this.currency()),
      );
    },
    weight: this.amountOf('weight', () => this.shown().weight, 'g'),
    url: () => this.cell('url', { shown: webAddress(this.shown().url) }, true),
    co2e_kg: this.amountOf('co2e_kg', () => this.shown().co2e_kg, 'kg'),
    varieties: () =>
      originLines(this.shown().bean_information ?? [], this.words()),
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
    const range = this.degree();
    if (!(range > 0)) {
      return [];
    }
    const value = numberText(range, this.language(), { max: 1 });
    const text = countFigure(
      this.t('BEAN_DETAIL_ROAST_RANGE', { value }),
      value,
    );
    return this.cell('roast_range', text).map((cell) => ({
      ...cell,
      roast: range,
    }));
  }

  /** A value of the one variety. */
  private variety(key: BeanDetailKey): CardValue[] {
    const one = this.shown().bean_information?.[0];
    return this.cell(key, originText(one, key, this.words()));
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
    text: DetailText | undefined,
    link = false,
  ): CardValue[] {
    const label = LABELS[key] ?? beanFieldLabel(key as BeanFieldKey);
    return detailCell(key, this.t(label), text, link);
  }

  /** A stored day in the date format of the settings. */
  private dayOfSettings(stored: string | undefined): ValueText | undefined {
    const shown = settingsDay(stored, this.dateFormat());
    return shown ? { shown, spoken: shown } : undefined;
  }

  /** "12 Tage": the age of the bean, read on the day of the clock. */
  private age(): ValueText | undefined {
    const days = shownAgeInDays(
      this.shown(),
      this.today(),
      this.usage().lastBrewAt,
    );
    if (days === undefined) {
      return undefined;
    }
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
    if (this.inPane()) {
      this.acted.emit(BEAN_ACTION.EDIT);
      return;
    }
    await this.uiBeanHelper.editBean(toLegacyBean(this.shown()));
  }

  /** The sheet of "…", without details and editing. */
  protected async more(): Promise<void> {
    if (this.inPane()) {
      this.moreAsked.emit();
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(this.shown(), { inDetail: true });
    this.menuOpen.set(false);
    await this.menu.run(
      this.shown(),
      role,
      () => this.dismiss(),
      this.show,
      this.undone,
    );
  }

  /** A key at the foot or a row at the end. */
  protected async run(role: BeanRole): Promise<void> {
    if (this.inPane()) {
      this.acted.emit(role);
      return;
    }
    await this.menu.run(
      this.shown(),
      role,
      () => this.dismiss(),
      this.show,
      this.undone,
    );
  }

  /** The gallery from the picture in the head, which takes the focus back. */
  protected async showPhotos({ currentTarget }: Event): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.PHOTO_GALLERY);
    // WebKit does not focus a tapped button, so there is nothing to give it back to.
    (currentTarget as HTMLElement).focus();
  }

  protected async toggleFavourite(): Promise<void> {
    await this.menu.run(this.shown(), BEAN_ACTION.TOGGLE_FAVOURITE);
  }

  /** The list takes the focus back; not while the details still lie over it. */
  private readonly undone = (): void => {
    if (this.destroyRef.destroyed) {
      this.undoneInList()?.();
    }
  };

  /** A bag just bought is shown in the list; the details of the one before close. */
  private readonly show: ShowBean = (uuid, isBought) => {
    if (!isBought) {
      return undefined;
    }
    this.dismiss();
    return this.showInList()?.(uuid, true);
  };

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

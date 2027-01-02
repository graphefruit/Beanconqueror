import { computed, inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { CardValue } from '../../../components/ui/card-values/card-values.component';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { AppText } from '../../../interfaces/i18n/appText';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIHelper } from '../../../services/uiHelper';
import {
  beanCardValue,
  perKgBasis,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanDetailGroupId,
  beanDetailGroups,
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
  isScannedBean,
  isSelfRoasted,
  roastDateAhead,
  roastWeightLoss,
  shownAgeInDays,
} from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountValue,
  costPerKgText,
  costValue,
  countFigure,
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
import { frozenPortions } from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { CuppingAromasSheetComponent } from '../../cupping/cupping-aromas-sheet/cupping-aromas-sheet.component';
import {
  cuppingCell,
  flavorCells,
  groupedFlavors,
} from '../../cupping/cupping-texts';
import { CuppingViewSheetComponent } from '../../cupping/cupping-view-sheet/cupping-view-sheet.component';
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
export interface ShownGroup {
  readonly id: BeanDetailGroupId;
  readonly heading: string;
  readonly values: readonly CardValue[];
  /** One short value and nothing else: it stands beside the heading. */
  readonly single: boolean;
}

/** A part of the line below the name, in words. */
export function partText(part: HeadPart, t: AppText): string {
  return 'portion' in part
    ? t('BEAN_DETAIL_PORTION', { part: part.portion })
    : 'key' in part
      ? t(part.key)
      : part.text;
}

/**
 * The values of a bean in topical groups (`beanDetailGroups`), as its details and the page of
 * several bags show them, and what a tap on one opens. `shown` is the bean, or what several
 * share (`packsAsOne`); `cup` opens the page to cup it, `shows` leaves values out. Made in an
 * injection context.
 */
export class BeanDetailValues {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiHelper = inject(UIHelper);
  private readonly roastingMachines = inject(RoastingMachineStore).entries;
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly settings = inject(SettingsStore).settings;
  private readonly usageStore = inject(BeanUsageStore);
  private readonly today = inject(AppClock).today;
  private readonly t = appText();
  private readonly language = appLanguage();
  // Each a part of the settings, so a change elsewhere writes nothing anew.
  private readonly currency = computed(() => this.settings().currency);
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly words = computed(() => ({
    t: this.t,
    language: this.language(),
    currency: this.currency(),
  }));
  private readonly usage = computed(
    () => this.usageStore.usage().get(this.shown().config.uuid) ?? NO_USAGE,
  );
  /** The roast a frozen portion comes from, with all its portions. */
  private readonly portionRoast = computed(() =>
    portionRoastOf(this.roastIndex(), this.shown()),
  );
  /** Its frozen portions, without the bag left open. */
  private readonly portions = computed(() =>
    frozenPortions(this.portionRoast()?.beans ?? []),
  );

  public constructor(
    private readonly shown: () => DeepReadonly<IBean>,
    private readonly cup: (bean: DeepReadonly<IBean>) => Promise<void>,
    private readonly shows: (key: BeanDetailKey) => boolean = () => true,
  ) {}

  /** A roast date in the future gives no age; the group says so. */
  public readonly roastAhead = computed(() =>
    roastDateAhead(this.shown().roastingDate, this.today()),
  );
  /** How the bean came into the app, where not by hand. */
  public readonly sources = computed(() => {
    const bean = this.shown();
    return [
      ...(isScannedBean(bean) ? ['A11Y.SCANNED'] : []),
      ...(bean.shared === true ? ['BEAN_DETAIL_SHARED'] : []),
    ];
  });

  public readonly note = computed(() => String(this.shown().note ?? '').trim());

  /** The groups with their values; a group without one is gone. */
  public readonly groups = computed((): ShownGroup[] => {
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
        if (!this.shows(key)) {
          return false;
        }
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
    const range = positiveDecimal(this.shown().roast_range);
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
      : this.cell(key, { shown: partText(value, this.t) });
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

  public open(key: string): void {
    if (key === 'url') {
      const { url } = this.shown();
      if (url) {
        this.uiHelper.openExternalWebpage(url);
      }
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
      () => this.cup(entry),
    );
  }
}

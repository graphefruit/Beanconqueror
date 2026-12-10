import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  Signal,
} from '@angular/core';

import { IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../../../components/ui/choice-rows/choice-rows.component';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { StatisticBeanScope } from '../../../interfaces/settings/iStatisticsSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import {
  beanScopeOf,
  StatisticPageId,
} from '../../../stores/statistics/statistic-card-rules';
import {
  ChartCardId,
  GeneralCardId,
  StatisticStore,
} from '../../../stores/statistics/statistic.store';
import { SettingsEditor } from '../../settings/settings-editor';
import { StatisticCardComponent } from '../cards/statistic-card.component';
import { StatisticRangeRowComponent } from '../range/statistic-range-row.component';
import { injectStatisticTexts } from '../statistic-texts';
import {
  CardView,
  chartView,
  generalValue,
  number,
  PAGE_TITLES,
  quantity,
  RANGE_WORDS,
  rangeHint,
  ValueView,
  ViewContext,
  words,
} from '../statistic-view';

function isGeneral(id: string): id is GeneralCardId {
  return id.startsWith('general.');
}

/** "by roast date": short words in a sentence, not the names of the fields. */
const BY_DATE: Readonly<Record<STATISTIC_BEAN_DATE_FIELD_ENUM, string>> = {
  [STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED]: 'STATISTIC_BY_DATE_ADDED',
  [STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST]: 'STATISTIC_BY_DATE_ROAST',
  [STATISTIC_BEAN_DATE_FIELD_ENUM.BUY]: 'STATISTIC_BY_DATE_BUY',
  [STATISTIC_BEAN_DATE_FIELD_ENUM.OPEN]: 'STATISTIC_BY_DATE_OPEN',
};

/**
 * The content of one statistics page (V5 T11): on the page Beans the choice
 * "Which beans", the period (or the stock of the available beans), the cards
 * the user shows in their order, and "… customize" as the last row. Only the
 * cards shown are worked out. In the preview of "… customize" it shows only
 * the cards.
 */
@Component({
  selector: 'app-statistic-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonList,
    IonItem,
    IonLabel,
    RowLinkDirective,
    ChoiceRowsComponent,
    StatisticCardComponent,
    StatisticRangeRowComponent,
  ],
  templateUrl: './statistic-section.component.html',
  styleUrl: './statistic-section.component.scss',
})
export class StatisticSectionComponent {
  private readonly store = inject(StatisticStore);
  private readonly announcer = inject(Announcer);
  private readonly currency = inject(CurrencyService);
  private readonly editor = new SettingsEditor();
  private readonly texts = injectStatisticTexts();

  public readonly page = input.required<StatisticPageId>();
  /** The way to the overview, e.g. "/home/profile/statistic". */
  public readonly base = input.required<string>();
  /** Level of the card titles: 2 on a page, 3 beside the overview. */
  public readonly level = input(2);
  public readonly preview = input(false);

  /** The choice as shown: while it is saved, already the new one. */
  protected readonly scope = computed(() =>
    beanScopeOf(this.editor.settings().statistics),
  );
  protected readonly cards = computed(() => this.store.cards()[this.page()]);
  private readonly shownIds = computed(() =>
    this.cards()
      .filter((card) => card.on)
      .map((card) => card.id),
  );
  protected readonly shownCount = computed(() => this.shownIds().length);

  private readonly context = computed((): ViewContext => ({
    texts: this.texts(),
    range: this.store.range(),
    // As the data of the store, which follows the saved choice.
    active: this.store.beanScope() === 'active',
    beans: () => this.store.scopedBeans().length,
    ratingMax: this.store.beanRatingMax(),
    brewDays: () => this.store.brewDays(),
    now: Math.floor(Date.now() / 1000),
  }));
  private readonly views = new Map<ChartCardId, Signal<CardView>>();
  /** The chart cards shown, each worked out on its own. */
  protected readonly charts = computed(() =>
    this.shownIds()
      .filter((id): id is ChartCardId => !isGeneral(id))
      .map((id) => this.viewOf(id)()),
  );
  /** The numbers of the page General that are shown. */
  protected readonly values = computed((): ValueView[] => {
    const texts = this.texts();
    const currency = this.currency.getActualCurrencySymbol();
    return this.shownIds()
      .filter(isGeneral)
      .map((id) => generalValue(texts, id, this.store.general[id](), currency));
  });

  protected readonly scopes = computed(
    (): ChoiceRowsOption<StatisticBeanScope>[] => [
      {
        value: 'range',
        label: this.texts().translate('STATISTIC_BEANS_IN_RANGE'),
      },
      {
        value: 'active',
        label: this.texts().translate('PAGE_BEANS_LIST_OBTAINABLE'),
      },
    ],
  );
  /** "by roast date". */
  protected readonly byDate = computed(() =>
    this.texts().translate(
      BY_DATE[this.store.beanDateField()] ?? BY_DATE.ADDED,
    ),
  );
  protected readonly stock = computed(() => {
    const texts = this.texts();
    const { beans, grams } = this.store.stock();
    const kilos = Math.round(grams / 100) / 10;
    return {
      shown: `${words(texts, quantity('BEANS', beans, texts.language))} · ${number(texts, kilos, 1)}\u00a0kg`,
      said: `${words(texts, quantity('BEANS', beans, texts.language))}, ${words(texts, quantity('KILOGRAMS', kilos, texts.language))}`,
    };
  });

  protected readonly customize = computed(() => ({
    link: `${this.base()}/${this.page()}/customize`,
    title: this.texts().translate('STATISTIC_CUSTOMIZE', {
      page: this.texts().translate(PAGE_TITLES[this.page()]),
    }),
    count: this.texts().translate('STATISTIC_CARDS_COUNT', {
      count: this.shownCount(),
      total: this.cards().length,
    }),
  }));

  private viewOf(id: ChartCardId): Signal<CardView> {
    let view = this.views.get(id);
    if (!view) {
      view = computed(() =>
        chartView(id, this.store.charts[id](), this.context()),
      );
      this.views.set(id, view);
    }
    return view;
  }

  /** Takes the choice of beans, keeps it and says what the page counts now. */
  protected async chooseScope(scope: StatisticBeanScope): Promise<void> {
    if (scope === this.scope()) {
      return;
    }
    if (await this.editor.change({ statistics: { bean_scope: scope } })) {
      this.announcer.announce(this.scopeSay(scope));
    }
  }

  private scopeSay(scope: StatisticBeanScope): string {
    const texts = this.texts();
    if (scope === 'active') {
      return texts.translate('STATISTIC_SCOPE_SAY_ACTIVE', {
        scope: texts.translate('PAGE_BEANS_LIST_OBTAINABLE'),
        stock: this.stock().said,
      });
    }
    const range = this.store.range();
    return texts.translate('STATISTIC_SCOPE_SAY_RANGE', {
      scope: texts.translate('STATISTIC_BEANS_IN_RANGE'),
      beans: words(
        texts,
        quantity('BEANS', this.store.scopedBeans().length, texts.language),
      ),
      range: [
        texts.translate(RANGE_WORDS[range.mode]),
        rangeHint(
          texts,
          range,
          Math.floor(Date.now() / 1000),
          this.store.since().beans,
        ),
      ]
        .filter((part) => part !== '')
        .join(', '),
      field: this.byDate(),
    });
  }
}

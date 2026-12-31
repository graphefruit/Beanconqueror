import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import moment from 'moment';

import {
  CardAction,
  CardActionsComponent,
} from '../../components/ui/card-actions/card-actions.component';
import {
  CardRating,
  CardRatingComponent,
} from '../../components/ui/card-marks/card-marks.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../components/ui/card-values/card-values.component';
import {
  ListRowComponent,
  SublineGroup,
} from '../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../components/ui/thumb/thumb.component';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { Part } from '../../stores/beans/bean-card-rules';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { AppClock } from '../../stores/core/app-clock';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  costValue,
  dayText,
  heldEmpty,
  ratingText,
} from '../../stores/core/value-text';
import { greenBeanBar } from '../../stores/green-beans/green-bean-action-rules';
import {
  greenBeanLine,
  greenBeanStock,
} from '../../stores/green-beans/green-bean-rules';
import { spokenName } from '../../stores/preparations/preparation-card-rules';
import { RoastStats } from '../../stores/roasts/roast-history-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanRestComponent } from '../beans/bean-card/bean-rest.component';
import { greenBeanRestLine } from './green-bean-texts';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

/**
 * The card of a green bean, built like the bean card: its photo only when
 * it has one, the name in one line, below it "Archived", the origin and
 * "Decaf" in at most two lines, the rating at the end of the head; the
 * stock below the head; after the rule the roasts and the last roast.
 * Opened, purchase date, cost, variety and harvest follow, then Details ·
 * Roast (an archived one: Unarchive) · "…". A long press opens the sheet
 * of "…". Beside a detail on a wide tablet (`current` set) it chooses the
 * green bean instead of opening.
 */
@Component({
  selector: 'app-green-bean-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-green-bean]': 'greenBean().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [
    ListRowComponent,
    ThumbComponent,
    CardRatingComponent,
    CardValuesComponent,
    CardActionsComponent,
    BeanRestComponent,
  ],
  styles: `
    :host {
      display: block;
    }
  `,
  template: `
    <app-list-row
      objectCard
      valuesRead
      fitSubline
      fitAtLargeText
      [titleLines]="1"
      [tileAtLargeText]="false"
      [title]="greenBean().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      @if (photo(); as path) {
        <app-thumb bqLead icon="beanconqueror-nodo-sack" [photo]="path" />
      }
      @if (rating(); as shown) {
        <app-card-rating bqMarks [rating]="shown" />
      }
      <app-bean-rest bqBelow [rest]="rest()" />
      <app-card-values bqValues [values]="values()" />
      @if (extra().length > 0) {
        <app-card-values bqExtra [values]="extra()" />
      }
      @if (expanded() && current() === undefined) {
        <app-card-actions
          [actions]="bar()"
          [name]="greenBean().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class GreenBeanCardComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly today = inject(AppClock).today;
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly greenBean = input.required<GreenBeanEntry>();
  /** Its roasts, counted as its details count them. */
  public readonly roasts = input.required<RoastStats>();
  public readonly expanded = input(false);
  /** Beside a detail on a wide tablet: whether it is the one shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  private readonly currency = computed(() => this.settings().currency);
  private readonly ratingScale = computed(() => ({
    max: this.settings().bean_rating,
    steps: this.settings().bean_rating_steps,
  }));
  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));

  protected readonly panelId = computed(
    () => `green-bean-${this.greenBean().config.uuid}-actions`,
  );
  protected readonly photo = computed(() =>
    hasPhotos(this.greenBean()) ? this.greenBean().attachments[0] : undefined,
  );
  protected readonly bar = computed((): CardAction[] =>
    greenBeanBar(this.greenBean()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

  private readonly line = computed(() =>
    greenBeanLine(this.greenBean()).map((part) => ({
      text: this.part(part),
      short: 'key' in part && part.short ? this.t(part.short) : undefined,
      yields: 'yields' in part ? part.yields : undefined,
    })),
  );
  protected readonly subtitle = computed((): SublineGroup[] =>
    this.line().map((part) => ({
      pieces: [part.text],
      unit: '',
      short: part.short,
      yields: part.yields,
    })),
  );

  /** "★ 4" on the scale of the beans, not converted; none without a rating. */
  protected readonly rating = computed((): CardRating | undefined => {
    const rating = Number(this.greenBean().rating);
    if (!(rating > 0)) {
      return undefined;
    }
    const { max, steps } = this.ratingScale();
    const text = ratingText(rating, max, steps, this.language(), this.t);
    return text ? { label: this.t('BREW_DATA_RATING'), ...text } : undefined;
  });

  protected readonly rest = computed(() => {
    const greenBean = this.greenBean();
    const used = this.roasts().green;
    return greenBeanRestLine({
      weight: greenBean.weight,
      stock: greenBeanStock(greenBean.weight, used),
      used,
      detail: false,
      language: this.language(),
      t: this.t,
    });
  });

  /** Roasts and the last roast, "–" before the first. */
  protected readonly values = computed((): CardValue[] => {
    const roasts = this.roasts();
    const count = numberText(roasts.count, this.language(), { max: 0 });
    const last = roasts.last ? this.day(roasts.last) : undefined;
    return [
      {
        key: 'roasts',
        label: this.t('BEAN_ROAST_COUNT'),
        shown: count,
        figure: { number: count, unit: '' },
      },
      heldEmpty(
        {
          key: 'lastRoast',
          label: this.t('GREEN_BEAN_LAST_ROASTED'),
          shown: last?.shown ?? '',
          spoken: last?.spoken,
        },
        this.t('ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET'),
      ),
    ];
  });

  /** What an opened card adds: purchase date, cost, variety and harvest. */
  protected readonly extra = computed((): CardValue[] => {
    if (!this.expanded() || this.current() !== undefined) {
      return [];
    }
    const greenBean = this.greenBean();
    const origins = greenBean.bean_information ?? [];
    const joined = (key: 'variety' | 'harvest_time') =>
      [
        ...new Set(
          origins
            .map((origin) => String(origin?.[key] ?? '').trim())
            .filter((value) => value !== '' && value !== '0'),
        ),
      ].join(', ');
    const bought = greenBean.date ? this.day(greenBean.date) : undefined;
    const cost = Number(greenBean.cost);
    const costText =
      cost > 0 ? costValue(cost, this.language(), this.currency()) : undefined;
    const cells: (CardValue | undefined)[] = [
      bought?.shown
        ? {
            key: 'buyDate',
            label: this.t('BEAN_DATA_BUY_DATE'),
            shown: bought.shown,
            spoken: bought.spoken,
          }
        : undefined,
      costText
        ? {
            key: 'cost',
            label: this.t('BEAN_DATA_COST'),
            ...costText,
          }
        : undefined,
      joined('variety')
        ? {
            key: 'variety',
            label: this.t('BEAN_DATA_VARIETY'),
            shown: joined('variety'),
          }
        : undefined,
      joined('harvest_time')
        ? {
            key: 'harvest',
            label: this.t('BEAN_DATA_HARVEST_TIME'),
            shown: joined('harvest_time'),
          }
        : undefined,
    ];
    return cells.filter((cell): cell is CardValue => cell !== undefined);
  });

  /** Said after the name: the line below it, then the stock. */
  protected readonly said = computed(() => {
    const name = spokenName([
      ...this.line().map((part) => part.text),
      this.rest().spoken,
    ]);
    return name ? `, ${name}` : '';
  });

  private part(part: Part): string {
    return 'key' in part ? this.t(part.key) : part.text;
  }

  private day(stored: string) {
    this.language();
    const at = moment(stored);
    return at.isValid()
      ? dayText(at.unix(), this.dateFormats(), moment(this.today()))
      : undefined;
  }
}

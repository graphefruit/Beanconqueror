import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { heart, star } from 'ionicons/icons';

import moment from 'moment';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { beanBar } from '../../../stores/beans/bean-action-rules';
import {
  bagFrozenDate,
  beanCardValue,
  beanLevelKeys,
  beanRemaining,
  beanSubline,
  beanTraits,
  CardValue,
  costText,
  Part,
  portionLines,
  remainingText,
} from '../../../stores/beans/bean-card-rules';
import {
  BEAN_CARD_PLACED,
  BeanCardKey,
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import { beanAgeInDays, hasPhotos } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

type BeanEntry = DeepReadonly<IBean>;

/** A value of an opened card, as shown and as said. */
interface Fact {
  readonly label: string;
  readonly value: string;
  readonly heard: string;
}

const SEGMENTS = [1, 2, 3, 4] as const;

/**
 * The card of a bean (V5 T1, Jan/Lars 11.12.): its photo or a bean, the
 * name, roaster or "Self-roasted" and country below it, decaffeinated and
 * thawed in a line of their own, the bar of what is left of the bag (only
 * the bar; the words are said and shown in the detail), then rating with
 * the heart, the bean age and the other values. Which values it shows
 * follows the view of the list (`level`) and Fields › Beans › On the card.
 * Opened, up to four more values of the view, roast date, brews and last use follow,
 * then Edit · Brew (Thaw, Restore) · "…" as the last line (V5-01 b); a long
 * press opens the sheet of "…" as well. The frozen portions of one bag
 * (`portions`) share one card, which lists them opened; each portion opens
 * its own sheet. The page carries out the actions.
 */
@Component({
  selector: 'app-bean-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bean-card.component.scss',
  host: {
    '[attr.data-bean]': 'bean().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    ChoiceRowComponent,
    ThumbComponent,
    IonIcon,
  ],
  template: `
    <app-list-row
      [class.bq-sample-card]="sample()"
      [title]="bean().name"
      [subtitle]="subtitle()"
      [side]="side()"
      [said]="said()"
      [expanded]="expanded()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb bqLead icon="beanconqueror-beans" [photo]="photo()" />
      <div bqValues class="values">
        @if (traits()) {
          <p class="traits">{{ traits() }}</p>
        }
        @let level = barLevel();
        @if (level !== undefined) {
          <span class="bar" [class.low]="level <= 1">
            @for (segment of segments; track segment) {
              <span class="segment" [class.filled]="segment <= level"></span>
            }
          </span>
        }
        <div class="grid">
          @if (rating(); as stars) {
            <div class="cell">
              @if (stars.label) {
                <span class="label">{{ stars.label }}</span>
              }
              <span class="value">
                @if (stars.stars) {
                  <ion-icon class="star" name="star" />
                }
                {{ stars.text }}
                @if (bean().favourite) {
                  <ion-icon class="heart" name="heart" />
                }
              </span>
            </div>
          }
          @if (age(); as days) {
            <div class="cell">
              <span class="label">{{ labels().age }}</span>
              <span class="value">{{ days.shown }}</span>
            </div>
          }
          @for (cell of cells(); track cell.label) {
            <div class="cell">
              <span class="label">{{ cell.label }}</span>
              <span class="value">{{ cell.value }}</span>
            </div>
          }
        </div>
      </div>
      <!-- A frozen bag lists its portions below the values of the view. -->
      <dl bqExtra class="facts">
        @for (fact of facts(); track fact.label) {
          <div>
            <dt>{{ fact.label }}</dt>
            <dd>
              <span aria-hidden="true">{{ fact.value }}</span><span
                class="visually-hidden"
                >{{ fact.heard }}</span
              >
            </dd>
          </div>
        }
      </dl>
      @if (portions().length > 1) {
        <div bqExtra class="bag">
          @if (frozenOn(); as day) {
            <p class="frozen-on">{{ day }}</p>
          }
          <ul class="portions" [attr.aria-label]="portionsName()">
            @for (portion of portionRows(); track portion.uuid) {
              <li>
                <app-choice-row
                  [label]="portion.label"
                  [valueLabel]="portion.frozenId"
                  [said]="portion.said"
                  [controlId]="'portion-' + portion.uuid"
                  (opened)="portion.open()"
                />
              </li>
            }
          </ul>
        </div>
      }
      @if (expanded() && withActions() && portions().length <= 1) {
        <app-card-actions
          [actions]="bar()"
          [name]="bean().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class BeanCardComponent {
  private readonly usageStore = inject(BeanUsageStore);
  private readonly today = inject(AppClock).today;
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();

  public readonly bean = input.required<BeanEntry>();
  /** The frozen portions of one bag, the bean among them; empty for one bean. */
  public readonly portions = input<readonly BeanEntry[]>([]);
  /** The view of the list: which values show closed and opened. */
  public readonly level = input<CardLevel>('standard');
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  /** An opened card offers its actions; not in a preview only to look at. */
  public readonly withActions = input(true);
  /** Example values in a preview, not a stored bean: the edge is dashed. */
  public readonly sample = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** A portion of the bag chosen: its sheet opens. */
  public readonly portion = output<BeanEntry>();

  protected readonly segments = SEGMENTS;

  private readonly language = appLanguage();

  private readonly usage = computed(
    () => this.usageStore.usage().get(this.bean().config.uuid) ?? NO_USAGE,
  );
  // Each a part of the settings, so a change elsewhere in them leaves the
  // values of the cards as they are.
  private readonly onCard = computed(
    () => this.settings().bean_visible_list_view_parameters,
  );
  private readonly inForm = computed(
    () => this.settings().bean_manage_parameters,
  );
  private readonly views = computed(() => this.settings().bean_card_view);
  private readonly cardSettings = computed(() => ({
    bean_visible_list_view_parameters: this.onCard(),
    bean_manage_parameters: this.inForm(),
    bean_card_view: this.views(),
  }));

  /** The values of the view that this bean has: closed, and opened below. */
  private readonly keys = computed(() =>
    beanLevelKeys(this.cardSettings(), this.bean(), this.level()),
  );
  protected readonly shown = computed(() => new Set(this.keys().short));
  protected readonly remaining = computed(() =>
    beanRemaining(this.bean(), this.usage()),
  );
  protected readonly panelId = computed(
    () => `bean-${this.bean().config.uuid}-actions`,
  );
  protected readonly photo = computed(() =>
    hasPhotos(this.bean()) ? this.bean().attachments[0] : undefined,
  );
  protected readonly bar = computed((): CardAction[] =>
    beanBar(this.bean(), this.settings().freeze_coffee_beans === true).map(
      (entry) => ({ id: entry.role, label: entry.translationKey }),
    ),
  );

  protected readonly labels = computed(() => ({
    rating: this.t(beanCardLabel('rating')),
    age: this.t(beanCardLabel('roastingDate')),
  }));
  /** The bar of what is left, while the weight is chosen for the card. */
  protected readonly barLevel = computed(() =>
    this.shown().has('weight') ? this.remaining().level : undefined,
  );

  /** Roaster and country, or "Frozen" and the frozen id; a group counts its portions. */
  protected readonly subtitle = computed((): string[] => {
    const parts = beanSubline(this.bean(), this.shown()).map((part) =>
      this.part(part),
    );
    const count = this.portions().length;
    if (count > 1) {
      const text = countKey('BEAN_CARD_PORTIONS', count, this.language());
      parts.push(this.t(text.key, text.params));
    }
    return parts;
  });

  /** "Archive" beside the name of an archived bean, found by the search. */
  protected readonly side = computed(() =>
    this.bean().finished ? this.t('ARCHIVED') : '',
  );

  protected readonly traits = computed(() =>
    beanTraits(this.bean())
      .map((key) => this.t(key))
      .join(' · '),
  );

  /**
   * Rating and heart; the heart of a favourite shows without the rating, and
   * without its label, as the rating is not chosen for the card.
   */
  protected readonly rating = computed(() => {
    const rated = this.shown().has('rating');
    if (!rated && !this.bean().favourite) {
      return undefined;
    }
    const display = this.ratingShown();
    return rated
      ? { ...display, label: this.labels().rating }
      : { ...display, stars: false, text: '', label: '' };
  });

  private readonly ratingShown = computed(() => {
    const settings = this.settings();
    return ratingDisplay(
      this.bean().rating,
      settings.bean_rating,
      settings.bean_rating_steps,
      this.language(),
    );
  });

  /** "12 days": the age of the bean. */
  private readonly ageWords = computed(() => {
    const bean = this.bean();
    const days = beanAgeInDays(bean, this.today(), this.usage().lastBrewAt);
    const text = countKey('BEAN_AGE.DAYS', days, this.language());
    return this.t(text.key, text.params);
  });

  protected readonly age = computed(() => {
    if (!this.shown().has('roastingDate')) {
      return undefined;
    }
    const shown = this.ageWords();
    return { shown, heard: `${this.labels().age} ${shown}` };
  });

  /** The other chosen values, as shown and as said. */
  protected readonly cells = computed((): Fact[] =>
    [...this.shown()]
      .filter((key) => !BEAN_CARD_PLACED.includes(key))
      .flatMap((key) => {
        const label = this.t(beanCardLabel(key));
        const words = this.words(key);
        return words
          ? [{ label, value: words.shown, heard: `${label} ${words.spoken}` }]
          : [];
      }),
  );

  /**
   * The values an opened card adds from its view, as lines; those with a
   * place of their own on the card (rating, age, rest) in words.
   */
  private readonly moreFacts = computed((): Fact[] =>
    this.expanded()
      ? this.keys().more.flatMap((key) => {
          const words = this.words(key);
          return words
            ? [
                {
                  label: this.t(beanCardLabel(key)),
                  value: words.shown,
                  heard: words.spoken,
                },
              ]
            : [];
        })
      : [],
  );

  /** "Enough for 12 brews", or nothing for a bean without a weight. */
  private readonly remainingWords = computed(() => {
    const text = remainingText(this.remaining(), this.language());
    return text ? this.t(text.key, text.params) : '';
  });

  /** "Remaining, enough for 12 brews": said, and shown only in the detail. */
  private readonly remainingSaid = computed(() =>
    this.shown().has('weight') ? this.remainingWords() : '',
  );

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));

  /**
   * What an opened card adds: the further values of the view, then roast
   * date, brews and last use; a frozen bag only the values, above its
   * portions.
   */
  protected readonly facts = computed((): Fact[] => {
    const bean = this.bean();
    const usage = this.usage();
    const facts: Fact[] = [...this.moreFacts()];
    if (this.portions().length > 1) {
      return facts;
    }
    if (bean.roastingDate) {
      const at = moment(bean.roastingDate).unix();
      facts.push({
        label: this.t('BEAN_DATA_ROASTING_DATE'),
        value: this.date(at, this.dateFormats()),
        heard: this.date(at, spokenFormats(this.dateFormats())),
      });
    }
    if (usage.brews > 0) {
      const brews = numberText(usage.brews, this.language(), { max: 0 });
      facts.push({
        label: this.t('BEAN_CARD_BREWS'),
        value: brews,
        heard: brews,
      });
    }
    const last = usage.lastBrewAt;
    if (last !== undefined) {
      facts.push({
        label: this.t('LAST_USE'),
        value: this.lastUsed(last, this.dateFormats()),
        heard: this.lastUsed(last, spokenFormats(this.dateFormats())),
      });
    }
    return facts;
  });

  protected readonly portionsName = computed(() =>
    this.t('A11Y.BEANS_OF_GROUP', { name: this.bean().name }),
  );

  /** "Frozen on 24 Nov", once above the portions that share the day. */
  protected readonly frozenOn = computed(() => {
    const day = bagFrozenDate(this.portions());
    return day
      ? this.t('BEAN_CARD_FROZEN_ON', {
          date: this.date(moment(day).unix(), this.dateFormats()),
        })
      : '';
  });

  /**
   * "Portion 1 · 25 g" with the frozen id at the end of each row, which
   * opens the sheet of that portion; said "Portion 1, 25 g, Frozen ID KO1".
   */
  protected readonly portionRows = computed(() => {
    const idLabel = this.t('BEAN_DATA_FROZEN_ID');
    return portionLines(this.portions()).map(({ portion, number, grams }) => {
      const name = this.t('BEAN_CARD_PORTION', { number });
      const weight =
        grams > 0 ? `${numberText(grams, this.language(), { max: 1 })} g` : '';
      const id = portion.frozenId;
      return {
        uuid: portion.config.uuid,
        label: [name, weight].filter((part) => !!part).join(' · '),
        frozenId: id,
        said: [name, weight, id ? `${idLabel} ${id}` : '']
          .filter((part) => !!part)
          .join(', '),
        open: () => this.portion.emit(portion),
      };
    });
  });

  /** Said after the name, one stop per card, in the order shown (V5 3.3). */
  protected readonly said = computed(() => {
    const rating = this.rating();
    const name = spokenName([
      ...this.subtitle(),
      ...beanTraits(this.bean()).map((key) => this.t(key)),
      this.remainingSaid(),
      !rating || rating.empty || rating.text === ''
        ? undefined
        : `${this.labels().rating} ${rating.text}`,
      this.bean().favourite
        ? this.t('POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE')
        : undefined,
      this.age()?.heard,
      ...this.cells().map((cell) => cell.heard),
      this.side(),
    ]);
    return name ? `, ${name}` : '';
  });

  /** A value of the card as shown and as said; undefined without one. */
  private words(
    key: BeanCardKey,
  ): { shown: string; spoken: string } | undefined {
    const same = (text: string) =>
      text ? { shown: text, spoken: text } : undefined;
    switch (key) {
      case 'rating': {
        const rating = this.ratingShown();
        return rating.empty
          ? undefined
          : {
              shown: `${rating.stars ? '★ ' : ''}${rating.text}`,
              spoken: rating.text,
            };
      }
      case 'roastingDate':
        return same(this.ageWords());
      case 'weight':
        return same(this.remainingWords());
      default: {
        const value = beanCardValue(this.bean(), key);
        return value
          ? {
              shown: this.value(value, this.dateFormats()),
              spoken: this.value(value, spokenFormats(this.dateFormats())),
            }
          : undefined;
      }
    }
  }

  private part(part: Part): string {
    return 'key' in part ? this.t(part.key) : part.text;
  }

  private value(
    value: CardValue,
    formats: { date: string; withYear: string },
  ): string {
    if ('date' in value) {
      return this.date(moment(value.date).unix(), formats);
    }
    return 'cost' in value
      ? costText(value.cost, this.language(), this.settings().currency)
      : this.part(value);
  }

  private date(
    at: number,
    formats: { date: string; withYear: string },
  ): string {
    const day = moment.unix(at);
    return day.format(
      day.isSame(this.today(), 'year') ? formats.date : formats.withYear,
    );
  }

  private lastUsed(
    at: number,
    formats: { date: string; withYear: string },
  ): string {
    return (
      preparationLastUsed(
        at,
        (key) => this.t(key),
        formats,
        moment(this.today()),
      ) ?? ''
    );
  }

  public constructor() {
    addIcons({ heart, star });
  }
}

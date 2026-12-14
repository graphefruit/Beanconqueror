import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { heart, star } from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { map } from 'rxjs';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { beanBar } from '../../../stores/beans/bean-action-rules';
import {
  bagFrozenDate,
  beanCardKeys,
  beanCardValue,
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
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import { beanAgeInDays, hasPhotos } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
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
 * the heart, the bean age and the other values. Which values it shows the
 * user chooses on Fields › Beans › On the card, at most six. Opened, roast date, brews and last use follow,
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
      } @else {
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
      }
      @if (expanded() && portions().length <= 1) {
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
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);

  public readonly bean = input.required<BeanEntry>();
  /** The frozen portions of one bag, the bean among them; empty for one bean. */
  public readonly portions = input<readonly BeanEntry[]>([]);
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** A portion of the bag chosen: its sheet opens. */
  public readonly portion = output<BeanEntry>();

  protected readonly segments = SEGMENTS;

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  private readonly usage = computed(
    () => this.usageStore.usage().get(this.bean().config.uuid) ?? NO_USAGE,
  );
  /** The values chosen for the card that this bean has. */
  protected readonly shown = computed(
    () =>
      new Set(
        beanCardKeys(
          this.settings().bean_visible_list_view_parameters,
          this.bean(),
        ),
      ),
  );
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
    const settings = this.settings();
    const rated = this.shown().has('rating');
    if (!rated && !this.bean().favourite) {
      return undefined;
    }
    const display = ratingDisplay(
      this.bean().rating,
      settings.bean_rating,
      settings.bean_rating_steps,
      this.language(),
    );
    return rated
      ? { ...display, label: this.labels().rating }
      : { ...display, stars: false, text: '', label: '' };
  });

  protected readonly age = computed(() => {
    const bean = this.bean();
    if (!this.shown().has('roastingDate')) {
      return undefined;
    }
    const days = beanAgeInDays(bean, Date.now(), this.usage().lastBrewAt);
    const text = countKey('BEAN_AGE.DAYS', days, this.language());
    const shown = this.t(text.key, text.params);
    return { shown, heard: `${this.labels().age} ${shown}` };
  });

  /** The other chosen values, as shown and as said. */
  protected readonly cells = computed((): Fact[] =>
    [...this.shown()]
      .filter((key) => !BEAN_CARD_PLACED.includes(key))
      .map((key) => {
        const label = this.t(beanCardLabel(key));
        const value = beanCardValue(this.bean(), key);
        return {
          label,
          value: this.value(value, this.dateFormats()),
          heard: `${label} ${this.value(value, spokenFormats(this.dateFormats()))}`,
        };
      }),
  );

  /** "Remaining, enough for 12 brews": said, and shown only in the detail. */
  private readonly remainingSaid = computed(() => {
    if (!this.shown().has('weight')) {
      return '';
    }
    const text = remainingText(this.remaining(), this.language());
    return text ? this.t(text.key, text.params) : '';
  });

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));

  /** What an opened card adds: roast date, brews and last use. */
  protected readonly facts = computed((): Fact[] => {
    const bean = this.bean();
    const usage = this.usage();
    const facts: Fact[] = [];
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
      day.isSame(moment(), 'year') ? formats.date : formats.withYear,
    );
  }

  private lastUsed(
    at: number,
    formats: { date: string; withYear: string },
  ): string {
    return preparationLastUsed(at, (key) => this.t(key), formats) ?? '';
  }

  private t(key: string, params?: Record<string, unknown>): string {
    // Read, so a change of the language says the card anew.
    this.language();
    return this.translate.instant(key, params) as string;
  }

  public constructor() {
    addIcons({ heart, star });
  }
}

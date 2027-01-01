import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import {
  CardFavouriteMarkComponent,
  CardHeartComponent,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../components/ui/card-values/card-values.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  ListRowComponent,
  SublineGroup,
} from '../../../components/ui/list-row/list-row.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { beanBar, brewable } from '../../../stores/beans/bean-action-rules';
import {
  bagCardValue,
  bagDay,
  bagFrozenDate,
  BeanCardValue,
  beanLevelChosen,
  beanLevelKeys,
  beanLine,
  beanOrigin,
  beanRemaining,
  ORIGIN_KEYS,
  Part,
  portionDifferingKeys,
  portionLines,
  portionsDiffer,
  portionsNote,
  portionsRest,
  portionsUsage,
  signOf,
  VISIBLE_PORTIONS,
  withStates,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanCardKey,
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  hasPhotos,
  isFrozen,
  shownAgeInDays,
} from '../../../stores/beans/bean-rules';
import {
  BeanUsage,
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountText,
  asShown,
  costValue,
  countFigure,
  dayText,
  ratingText,
  restText,
  ValueText,
} from '../../../stores/core/value-text';
import {
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { shownFlavors } from '../../cupping/cupping-texts';
import { BeanCardCell, beanCardView, beanRestLine } from './bean-card-texts';
import { BeanRestComponent } from './bean-rest.component';

type BeanEntry = DeepReadonly<IBean>;

/** Values with a long text, over the full width of the card. */
const WIDE: readonly BeanCardKey[] = ['aromatics', 'cupped_flavor', 'url'];

/**
 * The card of a bean: its photo, if it has one, the name, and below it the facts
 * of the bean (frozen, thawed, decaffeinated) before roaster and roast type,
 * in at most two lines, a sign before the state of a frozen, thawed or self-roasted
 * bean; heart and rating at the end of the head; the rest of the bag below the head, then the values of the view
 * chosen for the list (`level`). Compact shows the age below the name
 * instead. Opened, up to four more values, roast date, brews and last use
 * follow, then Edit · Brew (Thaw, Restore) · "…" as the last line; a long
 * press opens the sheet of "…" as well. The portions of one bag in one
 * state (`portions`) share one card, which counts them with their grams and
 * lists them opened; each portion opens its own sheet, and one that is
 * brewed with has "Brew" at the end of its row. The button of the card has
 * a short name; the values follow it as a term–value list. The page carries
 * out the actions.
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
    TranslatePipe,
    BeanRestComponent,
    CardFavouriteMarkComponent,
    CardHeartComponent,
    CardRatingComponent,
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    ChoiceRowComponent,
    MoreRowComponent,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      objectCard
      valuesRead
      fitSubline
      [line]="level() !== 'compact'"
      [titleLines]="level() === 'detailed' ? 2 : 1"
      [tileAtLargeText]="false"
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
      @if (photo(); as path) {
        <app-thumb
          bqLead
          size="row"
          icon="beanconqueror-nodo-coffee-bean"
          [photo]="path"
        />
      }
      @if (view().rating; as rating) {
        <app-card-rating bqRating [rating]="rating" />
      }
      @if (heartTaps()) {
        <app-card-heart
          bqMarks
          [on]="!!bean().favourite"
          [label]="'CARD_FAVOURITE' | translate: { name: bean().name }"
          (toggled)="favourite.emit()"
        />
      } @else if (bean().favourite) {
        <app-card-favourite-mark bqMarks />
      }
      @if (rest(); as rest) {
        <app-bean-rest bqBelow [rest]="rest" [small]="level() === 'compact'" />
      }
      @if (view().cells.length > 0) {
        <app-card-values bqValues [values]="view().cells" />
      }
      @if (view().more.length > 0) {
        <app-card-values bqExtra [values]="view().more" />
      }
      @if (portions().length > 1) {
        <div bqExtra class="bag">
          @if (bagLine(); as day) {
            <p class="frozen-on">{{ day }}</p>
          }
          <ul
            class="portions"
            [id]="portionsId()"
            [attr.aria-label]="portionsName()"
          >
            @for (portion of visiblePortionRows(); track portion.uuid) {
              <li>
                <app-choice-row
                  [label]="portion.label"
                  [valueLabel]="portion.frozenId"
                  [description]="portion.description"
                  [said]="portion.said"
                  [controlId]="'portion-' + portion.uuid"
                  [action]="portion.brew"
                  [actionName]="portion.brewSaid"
                  (opened)="portion.open()"
                  (act)="portion.brewWith()"
                />
              </li>
            }
          </ul>
          @if (portionsExpandable()) {
            <app-more-row
              label="BEAN_CARD_PORTIONS_ALL"
              [count]="portionRows().length"
              [controls]="portionsId()"
              [expanded]="allPortions()"
              (expandedChange)="showAllPortions($event)"
            />
          }
        </div>
      }
      @if (actionsShown()) {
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
  private readonly translate = inject(TranslateService);
  private readonly usageStore = inject(BeanUsageStore);
  private readonly today = inject(AppClock).today;
  private readonly settings = inject(SettingsStore).settings;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly t = appText();

  public readonly bean = input.required<BeanEntry>();
  /** The portions of one bag in one state, the bean among them; empty for one bean. */
  public readonly portions = input<readonly BeanEntry[]>([]);
  /** The number of each portion among all of its bag, thawed ones too. */
  public readonly portionNumbers = input<ReadonlyMap<string, number>>(
    new Map(),
  );
  /** The view of the list: which values show closed and opened. */
  public readonly level = input<CardLevel>('standard');
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  /** The card offers the heart and, opened, its actions; not in a preview only to look at. */
  public readonly withActions = input(true);
  /** Example values in a preview, not a stored bean: the edge is dashed. */
  public readonly sample = input(false);
  /** The list names the state in a head above the card: no "Archived" beside the name. */
  public readonly stateInHead = input(false);
  public readonly toggled = output<void>();
  /** A button of an opened card: its role. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** A portion of the bag chosen: its sheet opens. */
  public readonly portion = output<BeanEntry>();
  /** "Brew" of a portion of the bag: a brew with it. */
  public readonly brew = output<BeanEntry>();
  /** The heart of the card was tapped. */
  public readonly favourite = output<void>();

  private readonly language = appLanguage();

  private readonly usage = computed(
    () => this.usageStore.usage().get(this.bean().config.uuid) ?? NO_USAGE,
  );
  /** Brew usage of the card: summed across portions when grouped. */
  private readonly groupUsage = computed(() => {
    const bag = this.portions();
    if (bag.length <= 1) {
      return this.usage();
    }
    const map = this.usageStore.usage();
    return portionsUsage(bag, (uuid) => map.get(uuid) ?? NO_USAGE);
  });
  /** All portions of a long bag listed; folded again whenever the card opens or closes. */
  protected readonly allPortions = linkedSignal({
    source: this.expanded,
    computation: () => false,
  });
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
  private readonly noteOn = computed(() => this.onCard().note === true);
  /** The note of the card: of a bag only where all its portions share it. */
  private readonly note = computed(() =>
    this.portions().length > 1
      ? (portionsNote(this.portions()) ?? '')
      : String(this.bean().note ?? '').trim(),
  );
  /** The chosen values the portions of the bag hold differently. */
  private readonly differing = computed(
    () =>
      new Set(
        portionDifferingKeys(
          this.cardSettings(),
          this.level(),
          this.portions(),
        ),
      ),
  );
  private readonly ratingMax = computed(() => this.settings().bean_rating);
  private readonly ratingSteps = computed(
    () => this.settings().bean_rating_steps,
  );
  private readonly currency = computed(() => this.settings().currency);

  /** The values of the view, closed and opened below. */
  private readonly keys = computed(() =>
    beanLevelKeys(
      this.cardSettings(),
      this.bean(),
      this.level(),
      this.portions(),
    ),
  );
  private readonly remaining = computed(() =>
    beanRemaining(this.bean(), this.usage()),
  );
  /** The grams the brews used of a bean, as its rest counts them. */
  private readonly usedOf = computed(() => {
    const usage = this.usageStore.usage();
    return (bean: BeanEntry) => (usage.get(bean.config.uuid) ?? NO_USAGE).grams;
  });
  /** A bag of portions in any state: its portions. */
  private readonly portionsOfBag = computed(() => {
    const bag = this.portions();
    return bag.length > 1 ? portionsRest(bag, this.usedOf()) : undefined;
  });
  private readonly frozen = computed(() => isFrozen(this.bean()));
  protected readonly panelId = computed(
    () => `bean-${this.bean().config.uuid}-actions`,
  );
  protected readonly portionsId = computed(
    () => `bean-${this.bean().config.uuid}-portions`,
  );
  protected readonly photo = computed(() =>
    hasPhotos(this.bean()) ? this.bean().attachments[0] : undefined,
  );
  /** Opened, the bar; a bag of portions acts through each portion. */
  protected readonly actionsShown = computed(
    () => this.expanded() && this.heartTaps(),
  );
  /**
   * The heart can be tapped; that of a bag would be the one of its first portion alone,
   * which another order of the list changes.
   */
  protected readonly heartTaps = computed(
    () => this.withActions() && this.portions().length <= 1,
  );
  protected readonly bar = computed((): CardAction[] =>
    beanBar(this.bean(), this.settings().freeze_coffee_beans === true).map(
      (entry) => ({ id: entry.role, label: entry.translationKey }),
    ),
  );

  private readonly dateFormats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));

  /** The age of the bean, read on the day of the clock; none where it has none to show. */
  private readonly ageDays = computed(() =>
    shownAgeInDays(this.bean(), this.today(), this.groupUsage().lastBrewAt),
  );

  /** Where each value stands in the view, and the cells. */
  protected readonly view = computed(() => {
    const bean = this.bean();
    return beanCardView({
      level: this.level(),
      expanded: this.expanded(),
      keys: this.keys(),
      chosen: beanLevelChosen(this.cardSettings(), this.level()),
      value: (key) => this.cell(bean, key, this.portions()),
      facts: this.facts(),
      origin: () => this.originCell(bean),
      note: this.noteOn() ? this.note() : '',
      t: this.t,
    });
  });

  /** The rest of the bag below the head, where the view shows it and its weight is known. */
  protected readonly rest = computed(() => {
    const portions = this.portionsOfBag();
    const frozen = this.frozen();
    const known = this.remaining().level !== undefined;
    if (!portions && !(known && (this.view().rest || frozen))) {
      return undefined;
    }
    return beanRestLine({
      weight: this.bean().weight,
      remaining: this.remaining(),
      compact: this.level() === 'compact',
      portions,
      frozen,
      language: this.language(),
      t: this.t,
    });
  });

  /** The line below the name, as shown and said (`beanLine`). */
  private readonly lineParts = computed(() => {
    const view = this.view();
    const compact = this.level() === 'compact';
    const line = beanLine(
      this.bean(),
      view.inLine,
      compact
        ? {
            age: view.ageInLine ? this.ageInLine() : undefined,
            since: this.frozenSince(),
          }
        : undefined,
      this.portions().length > 1,
    );
    return withStates(this.bean(), line).map((part) => ({
      ...this.linePart(part),
      sign: signOf(part),
      yields: 'yields' in part ? part.yields : undefined,
    }));
  });

  /** Facts first, then the others; the roaster yields where it is tight. */
  protected readonly subtitle = computed((): SublineGroup[] =>
    this.lineParts().map((part) => ({
      pieces: [part.text],
      unit: '',
      short: part.short,
      sign: part.sign,
      yields: part.yields,
    })),
  );

  private readonly archived = computed(() =>
    this.bean().finished ? this.t('ARCHIVED') : '',
  );

  /** "Archived" beside the name of an archived bean, found by the search. */
  protected readonly side = computed(() =>
    this.stateInHead() ? '' : this.archived(),
  );

  /** "26 Tage alt"; none without a roast date or with an age that cannot be. */
  private readonly ageInLine = computed(() => {
    const days = this.ageDays();
    if (days === undefined) {
      return undefined;
    }
    const text = countKey('BEAN_AGE.DAYS_OLD', days, this.language());
    return this.t(text.key, text.params);
  });

  /** "seit 9. Okt.": the day a frozen bag was frozen. */
  private readonly frozenSince = computed(() => {
    const day = bagFrozenDate(
      this.portions().length > 0 ? this.portions() : [this.bean()],
    );
    return day
      ? this.t('BEAN_CARD_FROZEN_SINCE', {
          date: this.day(moment(day).unix()).shown,
        })
      : '';
  });

  /**
   * What an opened card adds after its further values: roast date, brews
   * and last use; of a bean frozen on its own the day it was frozen and its
   * paused age.
   */
  private readonly facts = computed((): BeanCardCell[] => {
    const bean = this.bean();
    if (this.frozen() && this.portions().length <= 1) {
      return this.frozenFacts(bean);
    }
    const usage = this.groupUsage();
    const facts: BeanCardCell[] = [];
    if (bean.roastingDate && !portionsDiffer(this.portions(), 'roastingDate')) {
      const day = this.day(moment(bean.roastingDate).unix());
      facts.push({
        key: 'roastDate',
        label: this.t('BEAN_DATA_ROASTING_DATE'),
        shown: day.shown,
        spoken: day.spoken,
      });
    }
    if (usage.brews > 0) {
      const brews = numberText(usage.brews, this.language(), { max: 0 });
      facts.push({
        key: 'brews',
        label: this.t('BEAN_CARD_BREWS'),
        shown: brews,
        spoken: brews,
        figure: { number: brews, unit: '' },
      });
    }
    const last = usage.lastBrewAt;
    if (last !== undefined) {
      const shown = this.lastUsed(last, this.dateFormats());
      facts.push({
        key: 'lastUse',
        label: this.t('LAST_USE'),
        shown,
        spoken: this.lastUsed(last, spokenFormats(this.dateFormats())),
      });
    }
    return facts;
  });

  /** "Eingefroren am 17. Dez.", "Bohnenalter 29 Tage · pausiert". */
  private frozenFacts(bean: BeanEntry): BeanCardCell[] {
    const facts: BeanCardCell[] = [];
    if (bean.frozenDate) {
      const day = this.day(moment(bean.frozenDate).unix());
      facts.push({
        key: 'frozenOn',
        label: this.t('BEAN_CARD_FROZEN_ON_LABEL'),
        shown: day.shown,
        spoken: day.spoken,
      });
    }
    const age = this.cell(bean, 'roastingDate', this.portions());
    // Keyed as the roast date: only compact adds it, the others show the age.
    return age.shown ? [...facts, { ...age, key: 'roastDate' }] : facts;
  }

  protected readonly portionsName = computed(() =>
    this.t('A11Y.BEANS_OF_GROUP', { name: this.bean().name }),
  );

  /**
   * "Frozen on 24 Nov" or "Thawed · 1 Dec", once above the portions;
   * compact names the state below the name.
   */
  protected readonly bagLine = computed(() => {
    const bag = bagDay(this.portions());
    if (!bag || this.level() === 'compact') {
      return '';
    }
    const date = bag.day ? this.day(moment(bag.day).unix()).shown : '';
    return bag.thawed
      ? [this.t('BEAN_CARD_THAWED'), date].filter((part) => !!part).join(' · ')
      : this.t('BEAN_CARD_FROZEN_ON', { date });
  });

  /**
   * "Portion 1 · 25 g" with the frozen id at the end of each row, which
   * opens the sheet of that portion; said "Portion 1, 25 g, Frozen ID KO1".
   * "Brew" at its end, where the sheet of the portion offers it, is said
   * "Brew, Portion 1, KO1". Each chosen value the portions hold differently,
   * then the portion's own brews and last use, follow with their names as a
   * quiet line, "Open date: 3 Dec · Brews: 2 · Last used: yesterday", which
   * is said after the row.
   */
  protected readonly portionRows = computed(() => {
    const idLabel = this.t('BEAN_DATA_FROZEN_ID');
    const brew = this.t('BEAN_ACTION_BREW');
    const differing = [...this.differing()];
    const usage = this.usageStore.usage();
    const notes =
      this.noteOn() &&
      this.level() === 'detailed' &&
      portionsNote(this.portions()) === undefined;
    return portionLines(
      this.portions(),
      this.portionNumbers(),
      this.usedOf(),
    ).map(({ portion, number, grams }) => {
      const name = this.t('BEAN_CARD_PORTION', { number });
      const weight = amountText(grams, 'g', this.language(), 1);
      const id = portion.frozenId;
      const note = notes ? String(portion.note ?? '').trim() : '';
      return {
        uuid: portion.config.uuid,
        label: [name, weight].filter((part) => !!part).join(' · '),
        frozenId: id,
        description: [
          ...differing.map((key) => this.portionValue(portion, key)),
          note ? `${this.t('NOTES')}: ${note}` : '',
          ...this.portionBrews(usage.get(portion.config.uuid) ?? NO_USAGE),
        ]
          .filter((part) => !!part)
          .join(' · '),
        said: [name, weight, id ? `${idLabel} ${id}` : '']
          .filter((part) => !!part)
          .join(', '),
        brew: brewable(portion) ? brew : '',
        brewSaid: this.t('PREPARATION_MACHINE_ACTION_FOR', {
          action: brew,
          name: spokenName([name, id]),
        }),
        open: () => this.portion.emit(portion),
        brewWith: () => this.brew.emit(portion),
      };
    });
  });

  protected readonly portionsExpandable = computed(
    () => this.portionRows().length > VISIBLE_PORTIONS,
  );

  protected readonly visiblePortionRows = computed(() =>
    this.allPortions()
      ? this.portionRows()
      : this.portionRows().slice(0, VISIBLE_PORTIONS),
  );

  /** Opened, the first portion it adds takes the focus, so the list reads on from there. */
  protected showAllPortions(open: boolean): void {
    this.allPortions.set(open);
    const first = this.portionRows()[VISIBLE_PORTIONS];
    if (open && first) {
      focusAfterRender(this.injector, () =>
        this.host.nativeElement.querySelector<HTMLElement>(
          `[id="portion-${first.uuid}"]`,
        ),
      );
    }
  }

  /** "Brews: 2 · Last used: yesterday" of a portion brewed with; none before. */
  private portionBrews(usage: BeanUsage): string[] {
    if (usage.brews <= 0) {
      return [];
    }
    const brews = numberText(usage.brews, this.language(), { max: 0 });
    const last =
      usage.lastBrewAt !== undefined
        ? this.lastUsed(usage.lastBrewAt, this.dateFormats())
        : '';
    return [
      `${this.t('BEAN_CARD_BREWS')}: ${brews}`,
      last ? `${this.t('LAST_USE')}: ${last}` : '',
    ];
  }

  /** "Open date: 3 Dec": a value of one portion with its name; '' without one. */
  private portionValue(portion: BeanEntry, key: BeanCardKey): string {
    // The age of the card would be that of the bag; a portion names its day.
    if (key === 'roastingDate') {
      return portion.roastingDate
        ? `${this.t('BEAN_DATA_ROASTING_DATE')}: ${this.day(moment(portion.roastingDate).unix()).shown}`
        : '';
    }
    const cell = this.cell(portion, key, []);
    return cell.shown ? `${cell.label}: ${cell.shown}` : '';
  }

  /**
   * Said after the name: the line below it in full words, then the rest of the bag and "Archived"; rating and values follow the button.
   */
  protected readonly said = computed(() => {
    const name = spokenName([
      ...this.lineParts().map((part) => part.text),
      this.bean().favourite ? this.t('CARD_IS_FAVOURITE') : undefined,
      this.rest()?.spoken,
      // Also under its head: a card reached on its own still says it.
      this.archived(),
    ]);
    return name ? `, ${name}` : '';
  });

  /** "Herkunft": the recorded values of the origin as one cell. */
  private originCell(bean: BeanEntry): BeanCardCell {
    const shown = beanOrigin(bean, ORIGIN_KEYS);
    return {
      key: 'origin',
      label: this.t('BEAN_CARD_ORIGIN'),
      shown,
      spoken: spokenName([shown]),
      wide: true,
    };
  }

  /**
   * A value of the card standing for `bean` or the portions of a bag
   * (`bag`) as a cell; its texts are empty without one, and on a bag where
   * its portions hold it differently.
   */
  private cell(
    bean: BeanEntry,
    key: BeanCardKey,
    bag: readonly BeanEntry[],
  ): BeanCardCell {
    const label = this.t(beanCardLabel(key));
    if (key !== 'cost' && portionsDiffer(bag, key)) {
      return { key, label, shown: '', spoken: '', wide: WIDE.includes(key) };
    }
    if (key === 'cupped_flavor') {
      const flavors = shownFlavors(bean.cupped_flavor, this.translate);
      const shown = flavors.map((flavor) => flavor.label).join(' · ');
      return { key, label, shown, spoken: shown, flavors, wide: true };
    }
    const words = this.words(bean, key, bag);
    return {
      key,
      label,
      shown: words?.shown ?? '',
      spoken: words?.spoken ?? '',
      figure: words?.figure,
      wide: WIDE.includes(key),
    };
  }

  /** A value of the card as shown and as said; undefined without one. */
  private words(
    bean: BeanEntry,
    key: BeanCardKey,
    bag: readonly BeanEntry[],
  ): ValueText | undefined {
    const language = this.language();
    switch (key) {
      case 'rating':
        return ratingDisplay(
          bean.rating,
          this.ratingMax(),
          this.ratingSteps(),
          language,
        ).empty
          ? undefined
          : ratingText(
              bean.rating,
              this.ratingMax(),
              this.ratingSteps(),
              language,
              this.t,
            );
      case 'roastingDate': {
        const days = this.ageDays();
        if (days === undefined) {
          return undefined;
        }
        const text = countKey('BEAN_AGE.DAYS', days, language);
        const age = this.t(text.key, text.params);
        // In the freezer it barely ages, which the card says.
        return countFigure(
          isFrozen(bean) ? `${age} · ${this.t('BEAN_CARD_PAUSED')}` : age,
          String(days),
        );
      }
      case 'weight': {
        // A bag counts what is left of all its portions, as its rest does.
        const rest =
          bag.length > 1
            ? this.portionsOfBag()
            : { grams: this.remaining().grams, weight: bean.weight };
        return rest
          ? restText(rest.grams, rest.weight, language, this.t)
          : undefined;
      }
      case 'roast_range': {
        const degree = bagCardValue(bean, bag, key);
        return degree && 'text' in degree
          ? asShown(numberText(Number(degree.text), language, { max: 1 }))
          : undefined;
      }
      default: {
        const value = bagCardValue(bean, bag, key);
        return value ? this.value(value) : undefined;
      }
    }
  }

  private part(part: Part): string {
    return 'key' in part ? this.t(part.key) : part.text;
  }

  private linePart(part: Part): { text: string; short?: string } {
    return 'key' in part && part.short
      ? { text: this.t(part.key), short: this.t(part.short) }
      : { text: this.part(part) };
  }

  private value(value: BeanCardValue): ValueText | undefined {
    if ('date' in value) {
      return this.day(moment(value.date).unix());
    }
    if ('flavors' in value) {
      return undefined;
    }
    return 'cost' in value
      ? costValue(value.cost, this.language(), this.currency())
      : asShown(this.part(value));
  }

  private day(at: number): ValueText {
    this.language();
    return dayText(at, this.dateFormats(), moment(this.today()));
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
}

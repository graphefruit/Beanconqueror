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

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { documentTextOutline, pencilOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { CardActionsComponent } from '../../../components/ui/card-actions/card-actions.component';
import {
  CardFavouriteMarkComponent,
  CardHeartComponent,
  CardRating,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../components/ui/card-values/card-values.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { IBean } from '../../../interfaces/bean/iBean';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  beanKeys,
  BeanRole,
  mainAction,
  packKeys,
} from '../../../stores/beans/bean-action-rules';
import {
  bagCardValue,
  bagDay,
  bagFrozenDate,
  beanCardValue,
  BeanCardValue,
  beanLevelKeys,
  beanLine,
  beanRemaining,
  gramsLeft,
  Part,
  perKgBasis,
  portionDifferingKeys,
  portionLines,
  portionsDiffer,
  portionsNote,
  portionsRest,
  portionsUsage,
  sharedFreezerLines,
  signOf,
  VISIBLE_PORTIONS,
  withStates,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanCardKey,
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import { PackCards } from '../../../stores/beans/bean-list-rules';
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
import {
  packsAsOne,
  packsDiffer,
  packsNote,
  packState,
  packSum,
} from '../../../stores/beans/pack-card-rules';
import { PackGroupStore } from '../../../stores/beans/pack-group.store';
import { PackPart } from '../../../stores/beans/pack-page-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { CardLevel } from '../../../stores/core/card-level-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  asShown,
  costPerKgText,
  countFigure,
  dateFormatsOf,
  dayText,
  figureText,
  restText,
  ValueText,
} from '../../../stores/core/value-text';
import {
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { shownFlavors } from '../../cupping/cupping-texts';
import {
  BeanPackRowsComponent,
  PackRow,
} from '../bean-pack-rows/bean-pack-rows.component';
import {
  BeanPackWaysComponent,
  PackWay,
} from '../bean-pack-rows/bean-pack-ways.component';
import {
  BeanCardLineComponent,
  BeanLinePart,
} from './bean-card-line.component';
import {
  BeanCardCell,
  beanCardView,
  beanRating,
  beanRestLine,
} from './bean-card-texts';
import { BeanQuietValuesComponent } from './bean-quiet-values.component';
import { BeanRestComponent } from './bean-rest.component';
import { BeanValueGroupsComponent } from './bean-value-groups.component';
import {
  cardValueText,
  freezerTexts,
  labelled,
  packAction,
  packLine,
  packRows,
  PackTextContext,
  packWays,
  portionRow,
  wordsOf,
} from './pack-card-texts';

type BeanEntry = DeepReadonly<IBean>;

/** Values with a long text, over the full width of the card. */
const WIDE: readonly BeanCardKey[] = ['aromatics', 'cupped_flavor', 'url'];

/** The main action of a portion or of one of several bags, from the key after its row. */
export interface PortionAction {
  readonly portion: BeanEntry;
  readonly role: BeanRole;
}

/**
 * The card of a bean: its picture, the name, and below it its state in the freezer, roaster
 * and roast category with the rating at the end; the other values of the view chosen for the
 * list (`level`) in a quiet line, in detailed by subject; what is left of the bag and its
 * age over a bar. Compact has no picture and keeps age, bar and rest in one line. The heart
 * is tapped closed and open. Opened, up to four more values, roast date, brews and last use
 * follow, then "All details", buying again, the main action in red, editing and "…"; a long
 * press opens the sheet of "…" as well. The portions of one bag in one state (`portions`)
 * share one card, which counts them with their grams and lists them opened; each opens its
 * own sheet and has its main action at the end of its row. Several bags of one coffee
 * (`packs`) share one as well: it counts them, shows rest and age of the first and what they
 * all have in common, and lists them opened. The button of the card has a
 * short name; the values follow it as a term–value list. Beside the details the card shown
 * there is marked and opens without the way to them. The page carries out the actions.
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
    BeanCardLineComponent,
    BeanPackRowsComponent,
    BeanPackWaysComponent,
    BeanQuietValuesComponent,
    BeanRestComponent,
    BeanValueGroupsComponent,
    CardFavouriteMarkComponent,
    CardHeartComponent,
    CardRatingComponent,
    IonIcon,
    ListRowComponent,
    CardActionsComponent,
    CardValuesComponent,
    MoreRowComponent,
    ThumbComponent,
  ],
  template: `
    <app-list-row
      objectCard
      valuesRead
      flow
      [line]="!compact()"
      [tileAtLargeText]="false"
      [class.bq-sample-card]="sample()"
      [class.stacked]="isGroup()"
      [title]="bean().name"
      [side]="side()"
      [said]="said()"
      [current]="current()"
      folds
      [expanded]="expanded()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      @if (!compact()) {
        <app-thumb
          bqLead
          size="row"
          [icon]="
            frozen()
              ? 'beanconqueror-nodo-snowflake'
              : 'beanconqueror-nodo-coffee-bean'
          "
          [photo]="photo()"
          [roast]="photo() || frozen() ? 0 : degree()"
          [frozen]="frozen()"
        />
      }
      @if (withActions()) {
        <app-card-heart
          bqMarks
          [on]="isFavourite()"
          [label]="'CARD_FAVOURITE' | translate: { name: bean().name }"
          (toggled)="favourite.emit()"
        />
      } @else if (isFavourite()) {
        <app-card-favourite-mark bqMarks />
      }
      @if (!compact() && (line().length > 0 || view().rating)) {
        <div bqBeside class="second">
          <app-bean-card-line [parts]="line()" />
          @if (view().rating; as rating) {
            <app-card-rating [rating]="rating" />
          }
        </div>
      }
      @if (!compact() && packs()) {
        <!-- prettier-ignore -->
        <p bqBeside class="packs" aria-hidden="true"><ion-icon name="beanconqueror-nodo-layers" />{{ packLine().shown }}</p>
      }
      @if (compact() && packs()) {
        <!-- prettier-ignore -->
        <p bqValues class="packs small" aria-hidden="true"><ion-icon name="beanconqueror-nodo-layers" />{{ packLine().shown }}</p>
      }
      @if (!compact() && view().quiet.length > 0) {
        <app-bean-quiet-values bqBeside [cells]="view().quiet" />
      }
      @if (rest() || age() || state().length > 0) {
        <app-bean-rest
          bqBelow
          [rest]="rest()"
          [age]="age()"
          [state]="state()"
          [small]="compact()"
        />
      }
      @if (compact() && (line().length > 0 || view().rating)) {
        <div bqValues class="second lower">
          <app-bean-card-line [parts]="line()" />
          @if (view().rating; as rating) {
            <app-card-rating [rating]="rating" />
          }
        </div>
      }
      @if (compact() && view().quiet.length > 0) {
        <app-bean-quiet-values bqValues [cells]="view().quiet" />
      }
      @if (view().groups.length > 0) {
        <app-bean-value-groups bqValues [groups]="view().groups" />
      }
      @if (level() === 'detailed' && note()) {
        <dl bqValues class="note">
          <dt>
            <ion-icon name="document-text-outline" aria-hidden="true" />
            <span class="visually-hidden">{{ 'NOTES' | translate }}</span>
          </dt>
          <dd>{{ note() }}</dd>
        </dl>
      }
      @if (view().more.length > 0) {
        <app-card-values bqExtra [values]="view().more" />
      }
      @for (line of freezer(); track line.label) {
        <p bqExtra class="freezer" [class.noted]="line.noted">
          <span>{{ line.label | translate }}</span>
          {{ line.text }}
        </p>
      }
      @if (expanded() && portions().length > 1) {
        <div bqExtra class="bag">
          @if (thawedLine(); as day) {
            <p class="thawed-on">{{ day }}</p>
          }
          <app-bean-pack-rows
            [rows]="visibleRows()"
            [label]="'A11Y.BEANS_OF_GROUP' | translate: { name: bean().name }"
            [listId]="portionsId()"
            (opened)="portion.emit(portionOf($event))"
            (acted)="act($event)"
          />
          @if (rows().length > visiblePortions) {
            <app-more-row
              label="BEAN_CARD_PORTIONS_ALL"
              [count]="rows().length"
              [controls]="portionsId()"
              [expanded]="allPortions()"
              (expandedChange)="showAllPortions($event)"
            />
          }
        </div>
      }
      @if (expanded() && packs()) {
        <app-bean-pack-rows
          bqExtra
          class="bag"
          [rows]="visiblePacks()"
          [fresh]="fresh()"
          [label]="'A11Y.BEANS_OF_GROUP' | translate: { name: bean().name }"
          [listId]="portionsId()"
          (opened)="portion.emit(portionOf($event))"
          (acted)="act($event)"
        />
      }
      @if (expanded() && ways().length > 0) {
        <app-bean-pack-ways
          bqExtra
          [ways]="ways()"
          (chosen)="allPacks.emit($event)"
        />
      }
      @if (expanded() && withActions()) {
        <app-card-actions
          [class.after-rows]="isGroup()"
          [class.after-values]="!isGroup() && current() !== undefined"
          [details]="!isGroup() && current() === undefined"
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
  private readonly packGroups = inject(PackGroupStore);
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
  /** Several bags of one coffee in one state, the bean the first of them. */
  public readonly packs = input<PackCards<BeanEntry> | undefined>();
  /** The uuid of one of them that has a row even where not all do. */
  public readonly kept = input<string>();
  /** The uuid of one of them just bought. */
  public readonly fresh = input<string>();
  /** The view of the list: which values show closed and opened. */
  public readonly level = input<CardLevel>('standard');
  public readonly expanded = input(false);
  /** Beside the details on a wide screen: whether they show this card. */
  public readonly current = input<boolean | undefined>(undefined);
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
  /** The main action of a portion of the bag: thawing it, or a brew with it. */
  public readonly portionAction = output<PortionAction>();
  /** To the page of all bags, or to its frozen or archived ones. */
  public readonly allPacks = output<PackPart | undefined>();
  /** The heart of the card was tapped. */
  public readonly favourite = output<void>();

  private readonly language = appLanguage();

  /** The bean whose values the card shows: the one bean, or what several bags share. */
  private readonly own = computed(() =>
    this.packs() ? packsAsOne(this.packs().beans) : this.bean(),
  );
  /** The beans the card stands for: the portions of a bag, or the one bean. */
  private readonly beans = computed(() =>
    this.portions().length > 1 ? this.portions() : [this.own()],
  );
  /** One card for several beans, listed in rows once it is opened. */
  protected readonly isGroup = computed(
    () => this.portions().length > 1 || !!this.packs(),
  );
  /** One heart for all bags of the coffee, also those without a place on this card. */
  protected readonly isFavourite = computed(() =>
    this.packGroups.isFavourite(this.bean()),
  );
  private readonly usageOf = computed(() => {
    const usage = this.usageStore.usage();
    return (uuid: string) => usage.get(uuid) ?? NO_USAGE;
  });
  private readonly usage = computed(() =>
    this.usageOf()(this.bean().config.uuid),
  );
  /** Brew usage of the card: summed across portions when grouped. */
  private readonly groupUsage = computed(() => {
    const bag = this.portions();
    if (bag.length <= 1) {
      return this.usage();
    }
    return portionsUsage(bag, this.usageOf());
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
  /** The note of the card: of a bag only where all its portions share it. */
  protected readonly note = computed(() =>
    this.onCard().note === true
      ? (portionsNote(this.beans()) ?? '').trim()
      : '',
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
      this.own(),
      this.level(),
      this.portions(),
    ),
  );
  private readonly remaining = computed(() =>
    beanRemaining(this.bean(), this.usage()),
  );
  /** The grams the brews used of a bean, as its rest counts them. */
  private readonly usedOf = computed(() => {
    const usageOf = this.usageOf();
    return (bean: BeanEntry) => usageOf(bean.config.uuid).grams;
  });
  protected readonly frozen = computed(() => isFrozen(this.own()));
  protected readonly compact = computed(() => this.level() === 'compact');
  public constructor() {
    addIcons({ documentTextOutline, pencilOutline });
  }

  protected readonly panelId = computed(
    () => `bean-${this.bean().config.uuid}-actions`,
  );
  protected readonly portionsId = computed(
    () => `bean-${this.bean().config.uuid}-portions`,
  );
  /** The first photo, where photos are on. */
  protected readonly photo = computed(() =>
    this.onCard().attachments !== false && hasPhotos(this.bean())
      ? this.bean().attachments[0]
      : undefined,
  );
  /** The degree of roast, whose colour the picture takes. */
  protected readonly degree = computed(
    () => positiveDecimal(this.own().roast_range) || 0,
  );
  protected readonly visiblePortions = VISIBLE_PORTIONS;
  private readonly freezing = computed(
    () => this.settings().freeze_coffee_beans === true,
  );
  protected readonly bar = computed(() => {
    const packs = this.packs()?.beans;
    const keys = packs
      ? packKeys(
          packs.every(
            (bean) =>
              bean.finished || packState(bean, this.usageOf()) === 'empty',
          ),
        )
      : beanKeys(this.bean(), this.freezing(), this.portions().length > 1);
    // Beside the details, which show them all already.
    return this.current() === undefined
      ? keys
      : keys.filter(({ id }) => id !== 'PACKS');
  });

  private readonly dateFormats = computed(() => dateFormatsOf(this.t));

  /** The age of the bean, read on the day of the clock; none where it has none to show. */
  private readonly ageDays = computed(() =>
    shownAgeInDays(this.bean(), this.today(), this.groupUsage().lastBrewAt),
  );

  /** Where each value stands in the view, and the cells. */
  protected readonly view = computed(() => {
    const view = beanCardView({
      level: this.level(),
      expanded: this.expanded(),
      keys: this.keys(),
      value: (key) => this.cell(this.own(), key, this.portions()),
      // The rows of several bags name their own.
      facts: this.expanded() && !this.packs() ? this.facts() : [],
    });
    return { ...view, rating: view.rating && this.rated(view.rating) };
  });

  /**
   * What is left of the bag, where the view shows it. Of archived portions only their number;
   * that a weight is missing only where the card shows more of the bean than its name.
   */
  protected readonly rest = computed(() => {
    const bag = this.portions();
    const grouped = bag.length > 1;
    if (!grouped && (this.bean().finished || !this.view().rest)) {
      return undefined;
    }
    if (!grouped && this.remaining().level === undefined && !this.showsMore()) {
      return undefined;
    }
    return beanRestLine({
      weight: this.bean().weight,
      remaining: this.remaining(),
      compact: this.compact(),
      portions: grouped
        ? bag.map((portion) => gramsLeft(portion, this.usedOf()(portion)))
        : undefined,
      pack: this.firstPack(),
      archived: this.bean().finished,
      frozen: this.frozen(),
      language: this.language(),
      t: this.t,
    });
  });

  /** How far the first of several bags is used, and whether the others have nothing left. */
  private readonly firstPack = computed(() => {
    const beans = this.packs()?.beans;
    return (
      beans && {
        state: packState(beans[0], this.usageOf()),
        last: packSum(beans.slice(1), this.usageOf()) === 0,
      }
    );
  });
  private readonly packTexts = computed((): PackTextContext => ({
    t: this.t,
    language: this.language(),
    day: (at) => this.day(at),
    usageOf: this.usageOf(),
    today: this.today(),
  }));
  /** "3 Packungen · 678 g" below the line of the name. */
  protected readonly packLine = computed(() =>
    this.packs() ? packLine(this.packs(), this.packTexts()) : undefined,
  );

  /** The card shows more of the bean than its name and its rest. */
  private readonly showsMore = computed(() => {
    const { rating, quiet, groups } = this.view();
    return (
      !!rating ||
      !!this.packs() ||
      quiet.length > 0 ||
      groups.length > 0 ||
      !!this.age() ||
      this.frozenState().length > 0 ||
      this.line().length > 0
    );
  });

  /** "26 Tage alt", in the freezer "· pausiert"; none without a roast date or with an age that cannot be. */
  private readonly ageText = computed((): ValueText | undefined => {
    const days = this.ageDays();
    if (days === undefined || portionsDiffer(this.portions(), 'roastingDate')) {
      return undefined;
    }
    const text = countKey('BEAN_AGE.DAYS_OLD', days, this.language());
    const age = this.t(text.key, text.params);
    return countFigure(
      this.frozen() ? `${age} · ${this.t('BEAN_CARD_PAUSED')}` : age,
      numberText(days, this.language(), { max: 0 }),
    );
  });
  /** That age beside the rest, where the view shows it; compact names a frozen bean by its state. */
  protected readonly age = computed(() =>
    this.keys().short.includes('roastingDate') &&
    !(this.compact() && this.frozen())
      ? this.ageText()
      : undefined,
  );

  /** The line below the name in its two parts (`beanLine`). */
  private readonly lineParts = computed(() => {
    const { state, others } = beanLine(
      this.own(),
      this.view().inLine,
      this.portions().length > 1,
    );
    const words = (parts: readonly Part[]): BeanLinePart[] =>
      parts.map((part) => ({ text: this.part(part), sign: signOf(part) }));
    return {
      state: words(state),
      others: words(
        withStates(this.own(), [...state, ...others]).slice(state.length),
      ),
    };
  });
  /** In compact, the state of a frozen bean in the place of its age, of a bag also since when. */
  private readonly frozenState = computed((): BeanLinePart[] => {
    if (!this.compact() || !this.frozen()) {
      return [];
    }
    const since = this.portions().length > 1 ? this.frozenSince() : '';
    return [...this.lineParts().state, ...(since ? [{ text: since }] : [])];
  });
  /** That state as it is shown, of a bag with the number of its portions, where its rest shows only the grams. */
  protected readonly state = computed((): BeanLinePart[] => {
    const state = this.frozenState();
    const count = this.portions().length;
    if (state.length === 0 || count <= 1) {
      return state;
    }
    const text = this.t(
      pluralKey('BEAN_CARD_PORTIONS', count, this.language()),
      { count },
    );
    return this.rest().strong === text ? state : [...state, { text }];
  });
  protected readonly line = computed((): BeanLinePart[] => {
    const { state, others } = this.lineParts();
    return this.compact() && this.frozen() ? others : [...state, ...others];
  });

  private readonly archived = computed(() =>
    this.bean().finished ? this.t('ARCHIVED') : '',
  );

  /** "Archived" beside the name of an archived bean, found by the search. */
  protected readonly side = computed(() =>
    this.stateInHead() ? '' : this.archived(),
  );

  /** "seit 9. Okt.": the day a frozen bag was frozen. */
  private readonly frozenSince = computed(() => {
    const day = bagFrozenDate(this.beans());
    return day
      ? this.t('BEAN_CARD_FROZEN_SINCE', {
          date: this.day(moment(day).unix()).shown,
        })
      : '';
  });

  /**
   * What an opened card adds after its further values: roast date, the day it was frozen and
   * its paused age where the closed card has no room for it, brews and last use.
   */
  private readonly facts = computed((): BeanCardCell[] => {
    const bean = this.bean();
    const usage = this.groupUsage();
    const last = usage.lastBrewAt;
    const age =
      this.frozen() && !this.age() && !this.keys().more.includes('roastingDate')
        ? this.ageText()
        : undefined;
    const brews = numberText(usage.brews, this.language(), { max: 0 });
    return [
      ...(portionsDiffer(this.portions(), 'roastingDate')
        ? []
        : this.dayFact(
            'roastDate',
            'BEAN_DATA_ROASTING_DATE',
            bean.roastingDate,
          )),
      // Compact says since when a bag is frozen.
      ...(this.frozen() && !(this.compact() && this.portions().length > 1)
        ? this.dayFact(
            'frozenOn',
            'BEAN_CARD_FROZEN_ON_LABEL',
            bagFrozenDate(this.beans()),
          )
        : []),
      ...(age
        ? [{ key: 'age', label: this.t(beanCardLabel('roastingDate')), ...age }]
        : []),
      ...(usage.brews > 0
        ? [
            {
              key: 'brews',
              label: this.t('BEAN_CARD_BREWS'),
              ...figureText(brews),
            },
          ]
        : []),
      ...(last !== undefined
        ? [
            {
              key: 'lastUse',
              label: this.t('LAST_USE'),
              shown: this.lastUsed(last, this.dateFormats()),
              spoken: this.lastUsed(last, spokenFormats(this.dateFormats())),
            },
          ]
        : []),
    ];
  });

  private dayFact(
    key: string,
    label: string,
    stored: string | undefined,
  ): BeanCardCell[] {
    const day = stored ? this.day(moment(stored).unix()) : undefined;
    return day?.shown ? [{ key, label: this.t(label), ...day }] : [];
  }

  /** Container and note of the freezer, each a line of its own; what portions hold differently stands in their rows. */
  protected readonly freezer = computed(() => {
    const { container, note } = sharedFreezerLines(this.beans());
    return [
      {
        label: 'BEAN_DATA_FROZEN_STORAGE_TYPE',
        text: container ? this.t(container) : '',
        noted: false,
      },
      { label: 'BEAN_DATA_FROZEN_NOTE', text: note ?? '', noted: true },
    ].filter((line) => line.text !== '');
  });

  /** "Aufgetaut · 1. Dez." once above thawed portions. */
  protected readonly thawedLine = computed(() => {
    const bag = bagDay(this.portions());
    if (!bag?.thawed || this.compact()) {
      return '';
    }
    const date = bag.day ? this.day(moment(bag.day).unix()).shown : '';
    return [this.t('BEAN_CARD_THAWED'), date]
      .filter((part) => !!part)
      .join(' · ');
  });

  /**
   * The portions in the order of their numbers: "Portion 1" with its frozen id, its state
   * and what is left of it, said "Portion 1, 25 g, Frozen ID KO1". The key after it is the
   * main action of the portion, said "Thaw, Portion 1, KO1". Each chosen value the portions
   * hold differently, container and note of the freezer where they differ, then its own
   * brews and last use follow with their names as a quiet line, which is said after the row.
   */
  protected readonly rows = computed((): PackRow[] => {
    const differing = [...this.differing()];
    const usage = this.usageStore.usage();
    const shared = sharedFreezerLines(this.portions());
    const notes =
      this.onCard().note === true &&
      this.level() === 'detailed' &&
      portionsNote(this.portions()) === undefined;
    const joined = (texts: readonly string[], by: string) =>
      texts.filter((text) => !!text).join(by);
    return portionLines(
      this.portions(),
      this.portionNumbers(),
      this.usedOf(),
    ).map((line, _index, lines) => {
      const { portion } = line;
      const row = portionRow(line, lines, this.packTexts());
      const main = mainAction(portion, this.freezing());
      return {
        ...row,
        description: joined(
          [
            ...differing.map((key) => this.portionValue(portion, key)?.shown),
            ...this.unshared(portion, shared),
            notes
              ? this.labelled(
                  'NOTES',
                  asShown(String(portion.note ?? '').trim()),
                )?.shown
              : '',
            ...this.portionBrews(usage.get(portion.config.uuid) ?? NO_USAGE),
          ],
          ' · ',
        ),
        action: this.t(main.translationKey),
        actionSaid: this.t('PREPARATION_MACHINE_ACTION_FOR', {
          action: this.t(main.translationKey),
          name: spokenName([row.name, portion.frozenId]),
        }),
      };
    });
  });

  /**
   * The bags of one coffee, each with what it holds other than the others, but not its cost,
   * and with container and note of the freezer, which stay its own.
   */
  protected readonly packRows = computed((): PackRow[] => {
    const beans = this.packs()?.beans ?? [];
    const keys = portionDifferingKeys(
      this.cardSettings(),
      this.level(),
      beans,
      packsDiffer,
    ).filter((key) => key !== 'cost' && key !== 'roastingDate');
    const isPartlyDecaf =
      !this.own().decaffeinated && beans.some((bean) => bean.decaffeinated);
    const notes =
      this.onCard().note === true &&
      this.level() === 'detailed' &&
      packsNote(beans) === undefined;
    const ownValues = (bean: BeanEntry) =>
      [
        isPartlyDecaf && bean.decaffeinated
          ? asShown(this.t('BEAN_DATA_DECAFFEINATED'))
          : undefined,
        ...keys
          // Without a roast date the row is named by the day it was bought.
          .filter((key) => key !== 'buyDate' || !!bean.roastingDate)
          .map((key) => this.portionValue(bean, key)),
        ...this.freezerValues(bean),
        notes ? this.labelled('NOTES', asShown(bean.note?.trim())) : undefined,
      ].filter((value) => value !== undefined);
    return packRows(beans, ownValues, this.packTexts());
  });

  /** Five at most, among them the one just bought; the page of the bags has them all. */
  protected readonly visiblePacks = computed(() => {
    const rows = this.packRows();
    const first = rows.slice(0, VISIBLE_PORTIONS);
    const kept = rows.find(({ uuid }) => uuid === this.kept());
    return !kept || first.includes(kept)
      ? first
      : [...first.slice(0, -1), kept];
  });

  /** The quiet rows below the bags: to all of them, to the frozen and to the archived ones. */
  protected readonly ways = computed((): PackWay[] => {
    const packs = this.packs();
    return packs && this.withActions()
      ? packWays(
          packs,
          this.settings().show_archived_beans === true,
          this.packTexts(),
        )
      : [];
  });

  /** Container and note of the freezer of a portion where the others have others. */
  private unshared(
    portion: BeanEntry,
    shared: ReturnType<typeof sharedFreezerLines>,
  ): (string | undefined)[] {
    const { container, note } = freezerTexts(portion, this.t);
    return [
      shared.container === undefined ? container?.shown : undefined,
      shared.note === undefined ? note?.shown : undefined,
    ];
  }

  /** Container and note of the freezer of a bag, and the day a portion was thawed. */
  private freezerValues(bean: BeanEntry): (ValueText | undefined)[] {
    const { container, note } = freezerTexts(bean, this.t);
    const isThawedPortion = !!bean.frozenGroupId && !!bean.unfrozenDate;
    return [
      isThawedPortion && !this.compact()
        ? this.labelled(
            'BEAN_DATA_UNFROZEN_DATE',
            this.day(moment(bean.unfrozenDate).unix()),
          )
        : undefined,
      container,
      note,
    ];
  }

  private labelled(
    label: string,
    value: ValueText | undefined,
  ): ValueText | undefined {
    return labelled(label, value, this.t);
  }

  protected readonly visibleRows = computed(() =>
    this.allPortions() ? this.rows() : this.rows().slice(0, VISIBLE_PORTIONS),
  );

  protected portionOf(uuid: string): BeanEntry {
    return (this.packs()?.beans ?? this.portions()).find(
      (portion) => portion.config.uuid === uuid,
    );
  }

  protected act(uuid: string): void {
    const portion = this.portionOf(uuid);
    const { role } = this.packs()
      ? packAction(portion, this.usageOf())
      : mainAction(portion, this.freezing());
    this.portionAction.emit({ portion, role });
  }

  /** Opened, the first portion it adds takes the focus, so the list reads on from there. */
  protected showAllPortions(open: boolean): void {
    this.allPortions.set(open);
    const first = this.rows()[VISIBLE_PORTIONS];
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

  /** "Open date: 3 Dec": a value of one portion with its name; undefined without one. */
  private portionValue(
    portion: BeanEntry,
    key: BeanCardKey,
  ): ValueText | undefined {
    // The age of the card would be that of the bag; a portion names its day.
    if (key === 'roastingDate') {
      return portion.roastingDate
        ? this.labelled(
            'BEAN_DATA_ROASTING_DATE',
            this.day(moment(portion.roastingDate).unix()),
          )
        : undefined;
    }
    // Of the cost only what it is: the price of a kilogram stands on the card.
    const cost = key === 'cost' ? beanCardValue(portion, key) : undefined;
    return this.labelled(
      beanCardLabel(key),
      cost ? this.value(cost) : this.cell(portion, key, []),
    );
  }

  /**
   * Said after the name: the line below it, then what is left of the bag, its age, that it
   * is a favourite, and "Archived"; rating and values follow the button.
   */
  protected readonly said = computed(() => {
    const name = spokenName([
      ...this.frozenState().map((part) => part.text),
      ...this.line().map((part) => part.text),
      this.packLine()?.spoken,
      // A missing weight is only shown, as what else was not recorded is not said.
      this.rest()?.strong || this.packs() ? this.rest()?.spoken : undefined,
      this.age()?.spoken,
      this.isFavourite() ? this.t('CARD_IS_FAVOURITE') : undefined,
      // Also under its head: a card reached on its own still says it.
      this.archived(),
    ]);
    return name ? `, ${name}` : '';
  });

  /** The rating, on a scale of stars with the share of them that is filled. */
  private rated(rating: BeanCardCell): CardRating {
    return { ...rating, stars: this.ratingOf(this.own())?.stars };
  }

  private ratingOf(bean: BeanEntry) {
    return beanRating(
      bean.rating,
      { max: this.ratingMax(), steps: this.ratingSteps() },
      this.language(),
      this.t,
    );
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
      const shown = flavors.map((flavor) => flavor.label).join(', ');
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
      // On the closed card only where a photo has taken the place of its colour.
      ...(key === 'roast_range' && (this.photo() || this.named(key))
        ? { roast: positiveDecimal(bean.roast_range) }
        : {}),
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
        return this.ratingOf(bean);
      case 'roastingDate':
        return this.ageText();
      case 'weight': {
        // A bag counts what is left of all its portions, as its rest does.
        const rest =
          bag.length > 1
            ? portionsRest(bag, this.usedOf())
            : { grams: this.remaining().grams, weight: bean.weight };
        return rest
          ? restText(rest.grams, rest.weight, language, this.t)
          : undefined;
      }
      case 'roast_range':
        return this.degreeWords(bagCardValue(bean, bag, key));
      case 'cost':
        return this.costWords(bean, bag);
      default: {
        const value = bagCardValue(bean, bag, key);
        return value ? this.value(value) : undefined;
      }
    }
  }

  /** The value stands under its name: in detailed, or among those an open card adds. */
  private named(key: BeanCardKey): boolean {
    return this.level() === 'detailed' || !this.keys().short.includes(key);
  }

  /** "3,5" in the quiet line, under its name "3,5 von 5". */
  private degreeWords(
    degree: BeanCardValue | undefined,
  ): ValueText | undefined {
    if (!degree || !('text' in degree)) {
      return undefined;
    }
    const number = numberText(positiveDecimal(degree.text), this.language(), {
      max: 1,
    });
    return this.named('roast_range')
      ? countFigure(
          this.t('A11Y.RANGE_VALUE_OF_MAX', { value: number, max: 5 }),
          number,
        )
      : figureText(number);
  }

  /** The cost, of a bag that of all its portions, with the price of a kilogram where there is one. */
  private costWords(
    bean: BeanEntry,
    bag: readonly BeanEntry[],
  ): ValueText | undefined {
    const value = bagCardValue(bean, bag, 'cost');
    const basis = perKgBasis(bag.length > 1 ? bag : [bean]);
    return basis
      ? costPerKgText(
          basis.cost,
          basis.weight,
          this.language(),
          this.currency(),
          this.t,
        )
      : value && this.value(value);
  }

  private part(part: Part): string {
    return wordsOf(part, this.t);
  }

  private value(value: BeanCardValue): ValueText | undefined {
    return cardValueText(value, {
      ...this.packTexts(),
      currency: this.currency(),
    });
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

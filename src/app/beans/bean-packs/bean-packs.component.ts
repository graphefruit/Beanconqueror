import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  Signal,
  untracked,
  viewChild,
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
  archiveOutline,
  chevronForwardOutline,
  unlinkOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import {
  CardHeartComponent,
  CardRatingComponent,
} from '../../../components/ui/card-marks/card-marks.component';
import { CardValuesComponent } from '../../../components/ui/card-values/card-values.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { bringIntoView } from '../../../components/ui/list-row/reveal-card';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import {
  focusAfterRender,
  focusWhenShown,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIAnalytics } from '../../../services/uiAnalytics';
import type { UIBeanHelper } from '../../../services/uiBeanHelper';
import { BeanRole, ShowBean } from '../../../stores/beans/bean-action-rules';
import {
  PortionLine,
  portionLines,
  portionsCost,
  portionsDiffer,
} from '../../../stores/beans/bean-card-rules';
import { BEAN_DETAIL_ICONS } from '../../../stores/beans/bean-detail-rules';
import { isFrozen } from '../../../stores/beans/bean-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore, toLegacyBean } from '../../../stores/beans/bean.store';
import { packGrinds } from '../../../stores/beans/pack-brew-rules';
import { bagCostsDiffer, packSum } from '../../../stores/beans/pack-card-rules';
import { bagKey } from '../../../stores/beans/pack-group-rules';
import { PackGroupStore } from '../../../stores/beans/pack-group.store';
import {
  packPageFoot,
  PackPart,
  PackPlace,
  packSections,
} from '../../../stores/beans/pack-page-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  costValue,
  dateFormatsOf,
  dayText,
  ValueText,
} from '../../../stores/core/value-text';
import { MillStore } from '../../../stores/mills/mill.store';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { portionNumbers } from '../../../stores/roasts/roast-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanRestComponent } from '../bean-card/bean-rest.component';
import {
  gramsOf,
  join,
  packName,
  packRow,
  portionRow,
} from '../bean-card/pack-card-texts';
import type { BeanMenu } from '../bean-menu';
import {
  BeanPackRowsComponent,
  PackRow,
} from '../bean-pack-rows/bean-pack-rows.component';
import { BeanDetailValues } from '../beans-detail/bean-detail-values';
import { PacksHead } from './bean-packs-head';
import {
  BAG_KEYS,
  GrindLine,
  grindLine,
  inCommon,
  ownValues,
  packHistory,
  PacksPageContext,
  SHARED_KEYS,
} from './bean-packs-texts';

type BeanEntry = DeepReadonly<IBean>;

/** Before the uuid in the id of a row; the card of the bags may stand beside it. */
const ROW_ID = 'pack-';

/** The bags of one list: a split bag under a line of its own. */
interface RowList {
  readonly key: string;
  /** "Geröstet 19. Dez." and "160 g in 2 Portionen" above its portions. */
  readonly head?: { readonly name: string; readonly amount: string };
  readonly said: string;
  /** What its portions have in common and the other bags do not. */
  readonly shared?: ValueText;
  readonly rows: readonly PackRow[];
}

function byUuid<T extends { readonly config: { readonly uuid: string } }>(
  entries: Signal<readonly T[]>,
): Signal<ReadonlyMap<string, T>> {
  return computed(
    () => new Map(entries().map((entry) => [entry.config.uuid, entry])),
  );
}

/** What was asked for: a part of the page, each time anew. */
export interface PackTarget {
  readonly part: PackPart;
}

/**
 * All bags of one coffee, or all portions of one bag: the head as on their card, the bags in
 * stock, the frozen ones with their portions, the archived ones folded, how the coffee was
 * ground, and the values that the bags of the head share; what a frozen or an archived one has
 * other than those stands at it. A row opens the sheet of its bag. It opens over
 * the list or the details of one of them, on a wide screen beside the list (`inPane`), and
 * closes once fewer than two are left.
 */
@Component({
  selector: 'app-bean-packs',
  templateUrl: './bean-packs.component.html',
  styleUrl: './bean-packs.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.in-pane]': 'inPane()' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    BeanPackRowsComponent,
    BeanRestComponent,
    CardHeartComponent,
    CardRatingComponent,
    CardValuesComponent,
    DetailBarComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    FoldSectionComponent,
    SaveLineComponent,
    ThumbComponent,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
  ],
})
export class BeanPacksComponent {
  public static readonly COMPONENT_ID: string = 'bean-packs';

  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly beanStore = inject(BeanStore);
  private readonly packGroups = inject(PackGroupStore);
  private readonly usageStore = inject(BeanUsageStore);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly mills = byUuid(inject(MillStore).entries);
  private readonly preparations = byUuid(inject(PreparationStore).entries);
  private readonly settings = inject(SettingsStore).settings;
  private readonly today = inject(AppClock).today;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly t = appText();
  private readonly language = appLanguage();

  /** The key of the group or the bag (`PackGroupStore.keyOf`). */
  public readonly packs = input.required<string>();
  /** Handed over, as both lead back to this page. */
  public readonly menu =
    input.required<Pick<BeanMenu, 'pick' | 'pickPacks' | 'run'>>();
  /** Opens the details of a bean over this page; beside the list `acted` does. */
  public readonly details = input<UIBeanHelper['detailBean']>();
  /** The part of it to go to, once: `reached` tells that it did. */
  public readonly target = input<PackTarget>();
  public readonly modalId = input(BeanPacksComponent.COMPONENT_ID);
  /** In the right column beside the list, which edits and shows a single bean there. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Id of the name, by which the column is named. */
  public readonly titleId = input<string | null>(null);
  /** Shows a bean in the list this lies over or stands beside. */
  public readonly showInList = input<ShowBean | undefined>(undefined);
  /** Called once what closed this was taken back. */
  public readonly undoneInList = input<(() => void) | undefined>(undefined);
  public readonly acted = output<{
    readonly bean: BeanEntry;
    readonly role: BeanRole;
  }>();
  public readonly reached = output<void>();
  /** In the column: the bag that leads now that another one left it. */
  public readonly leads = output<string>();

  /** The window has gone to the part it was opened for. */
  private isLed = false;
  private readonly content = viewChild(IonContent);

  protected readonly large = largeTextOfApp();
  protected readonly icons = BEAN_DETAIL_ICONS;
  protected readonly rowId = ROW_ID;
  protected readonly actions = BEAN_ACTION;
  protected readonly menuOpen = signal(false);
  protected readonly archiveOpen = signal(false);
  /** The bag just bought or thawed, or the frozen ones the user was led to, light up. */
  protected readonly fresh = signal<string | undefined>(undefined);
  protected readonly freshFrozen = signal(false);

  private readonly here = computed(() => this.packGroups.place(this.packs()));
  /** As it was last, while the page closes. */
  protected readonly place = linkedSignal<PackPlace | undefined, PackPlace>({
    source: this.here,
    computation: (here, before) => here ?? before?.value,
  });
  private readonly usageOf = computed(() => {
    const usage = this.usageStore.usage();
    return (uuid: string) => usage.get(uuid) ?? NO_USAGE;
  });
  private readonly showArchive = computed(
    () => this.settings().show_archived_beans === true,
  );
  private readonly parameters = computed(
    () => this.settings().bean_manage_parameters,
  );
  protected readonly sections = computed(() =>
    packSections(this.place(), this.usageOf(), this.showArchive()),
  );
  private readonly ratingScale = computed(() => ({
    max: this.settings().bean_rating,
    steps: this.settings().bean_rating_steps,
  }));
  private readonly currency = computed(() => this.settings().currency);
  private readonly texts = computed((): PacksPageContext => {
    const language = this.language();
    const formats = dateFormatsOf(this.t);
    const today = this.today();
    return {
      t: this.t,
      language,
      day: (at) => dayText(at, formats, moment(today)),
      usageOf: this.usageOf(),
      today,
      currency: this.currency(),
      rating: this.ratingScale(),
      translate: this.translate,
      mills: this.mills(),
      preparations: this.preparations(),
    };
  });

  /** A group of bags, not one bag in portions. */
  protected readonly grouped = computed(() => this.place().group !== undefined);
  protected readonly head = new PacksHead(
    () => this.sections(),
    () => this.grouped(),
    () => this.texts(),
    () => this.parameters(),
  );

  protected readonly isFavourite = computed(() =>
    this.packGroups.isFavourite(this.head.first()),
  );

  /** Whether the bags shown cost differently, each with all its portions; one bag has no other. */
  private readonly costsDiffer = computed(() => {
    const { packs, frozen, archived } = this.sections();
    const shown = new Set(
      [...packs, ...frozen.flat(), ...archived].map(bagKey),
    );
    return (
      this.grouped() &&
      bagCostsDiffer(
        this.place().beans.filter((bean) => shown.has(bagKey(bean))),
      )
    );
  });
  protected readonly packRows = computed(() =>
    this.sections().packs.map((bean) => this.rowOf(bean)),
  );
  protected readonly thawedRows = computed(() =>
    this.sections().thawed.map((bean) => this.rowOf(bean)),
  );
  protected readonly archivedRows = computed(() =>
    this.archiveOpen()
      ? this.sections().archived.map((bean) => this.rowOf(bean))
      : [],
  );
  protected readonly frozenLists = computed((): RowList[] => {
    const numbers = portionNumbers(this.beanStore.entries());
    const isGroup = this.grouped();
    return this.sections().frozen.map((bag) => {
      const [first] = bag;
      const isSplit = bag.length > 1 || !isGroup;
      const name = packName(first, this.texts());
      const sum = packSum(bag, this.usageOf());
      const amounts = [
        sum === undefined ? undefined : gramsOf(sum, bag.length, this.texts()),
        this.costOf(bag),
      ].filter((text) => text !== undefined);
      const amount = join(amounts);
      const lines = portionLines(
        bag,
        numbers,
        ({ config }) => this.usageOf()(config.uuid).grams,
      );
      const own = lines.map(({ portion }) => this.ownOf(portion));
      const shared = isSplit ? inCommon(own) : [];
      return {
        key: bagKey(first),
        ...(isSplit && isGroup
          ? { head: { name: name.shown, amount: amount.shown } }
          : {}),
        said: join([name, ...amounts]).spoken,
        ...(shared.length > 0 ? { shared: join(shared) } : {}),
        rows: isSplit
          ? lines.map((line, index) =>
              this.portionOf(
                line,
                lines,
                own[index].filter(
                  ({ shown }) => !shared.some((value) => value.shown === shown),
                ),
              ),
            )
          : [this.rowOf(first)],
      };
    });
  });
  /** The heads of the frozen and the archived bags count them, never their portions. */
  protected readonly frozenHead = computed(() => {
    const count = this.sections().frozen.length;
    return {
      count: !this.grouped() ? 0 : count,
      said: !this.grouped()
        ? ''
        : this.t(
            countKey(
              'BEAN_PACK_FROZEN_HEAD_SCREEN_READER',
              count,
              this.language(),
            ).key,
            { count },
          ),
    };
  });
  protected readonly archiveHead = computed(() => {
    const count = new Set(this.sections().archived.map(bagKey)).size;
    return {
      count,
      said: this.t(
        countKey('BEAN_PACK_ARCHIVE_HEAD_SCREEN_READER', count, this.language())
          .key,
        { count },
      ),
    };
  });

  private readonly brewsOfAll = computed(() => [
    ...new Set(
      this.place().beans.flatMap(({ config }) =>
        this.brewUsage.storedBrewsOf('bean', config.uuid),
      ),
    ),
  ]);
  /** "Brühungen aller Packungen 12", a brew with two of the bags once as in their list; none without brews. */
  protected readonly brews = computed(() => {
    const count = this.brewsOfAll().length;
    return count > 0
      ? {
          count: numberText(count, this.language(), { max: 0 }),
          said: this.t('BEAN_PACK_ALL_BREWS_SCREEN_READER', {
            brewCount: count,
          }),
        }
      : undefined;
  });

  protected readonly grinds = computed((): GrindLine[] => {
    const { group, beans } = this.place();
    if (group === undefined) {
      return [];
    }
    return packGrinds(
      this.brewsOfAll(),
      beans,
      this.mills(),
      this.preparations(),
    ).map((grind) => grindLine(grind, this.texts()));
  });

  protected readonly values = new BeanDetailValues(
    () => this.head.shared(),
    // What several bags share holds no cupping.
    () => Promise.resolve(),
    (key) =>
      SHARED_KEYS.has(key) ||
      (!this.grouped() &&
        BAG_KEYS.has(key) &&
        !portionsDiffer(
          this.sections().lead,
          key === 'age' ? 'roastingDate' : (key as 'roastingDate'),
        )),
  );

  protected readonly foot = computed(() =>
    packPageFoot(this.place(), this.sections(), this.usageOf()),
  );

  public constructor() {
    addIcons({ archiveOutline, chevronForwardOutline, unlinkOutline });
    closeWhenGone(
      () => this.here(),
      // Beside the list the bean chosen there follows.
      () => this.inPane() || this.dismiss(),
    );
    effect(() => {
      const target = this.target();
      // Focus set before a window has opened is lost.
      if (target && this.inPane()) {
        untracked(() => {
          this.goTo(target.part);
          this.reached.emit();
        });
      }
    });
  }

  public ionViewDidEnter(): void {
    this.uiAnalytics.trackEvent(
      BEAN_TRACKING.TITLE,
      BEAN_TRACKING.ACTIONS.DETAIL,
    );
    const target = this.target();
    if (target && !this.isLed) {
      this.isLed = true;
      this.goTo(target.part);
    }
  }

  private rowOf(bean: BeanEntry): PackRow {
    const texts = this.texts();
    return packRow(
      bean,
      this.ownOf(bean, this.costsDiffer()),
      texts,
      this.historyOf(bean),
    );
  }

  private ownOf(bean: BeanEntry, hasCost = false): ValueText[] {
    return ownValues(bean, this.head.shared(), hasCost, this.texts());
  }

  /** What the portions of a bag cost together, where the bags were paid differently. */
  private costOf(bag: readonly BeanEntry[]): ValueText | undefined {
    const cost = this.costsDiffer() ? portionsCost(bag) : undefined;
    return cost === undefined
      ? undefined
      : costValue(cost, this.language(), this.currency());
  }

  /** The page of a bag in portions says nothing of how they were ground. */
  private historyOf(bean: BeanEntry) {
    if (!this.grouped()) {
      return {};
    }
    return packHistory(
      bean,
      this.brewUsage.storedBrewsOf('bean', bean.config.uuid),
      this.texts(),
    );
  }

  /** A portion with what is its `own`; it is brewed with straight from the freezer, too. */
  private portionOf(
    line: PortionLine<BeanEntry>,
    lines: readonly PortionLine<BeanEntry>[],
    own: readonly ValueText[],
  ): PackRow {
    const { description, descriptionSaid, grind } = this.rowOf(line.portion);
    const row = portionRow(line, lines, this.texts());
    return {
      ...row,
      line: [...row.line, ...own.map(({ shown }) => ({ text: shown }))],
      said: spokenName([row.said, ...own.map(({ spoken }) => spoken)]),
      description,
      descriptionSaid,
      ...(grind ? { grind } : {}),
    };
  }

  /** The part that was asked for: the frozen bags light up, the archived ones unfold. */
  private goTo(part: PackPart): void {
    if (part === 'archive') {
      this.archiveOpen.set(true);
    } else {
      this.freshFrozen.set(true);
    }
    const find = () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        part === 'archive'
          ? '.archive button'
          : '.frozen-bags app-bean-pack-rows .open',
      );
    void this.bring(
      () => (part === 'archive' ? find() : find()?.closest('app-detail-group')),
      find,
    );
  }

  private async bring(
    find: () => Element | null | undefined,
    focus: () => HTMLElement | null | undefined,
  ): Promise<void> {
    focusAfterRender(this.injector, focus);
    await bringIntoView(this.content(), find, () => undefined);
  }

  /** The bag just bought, frozen or thawed: its row comes into view, lights up and takes the focus. */
  private showRow(uuid: string): void {
    const find = () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        `[id="${ROW_ID}${CSS.escape(uuid)}"]`,
      );
    this.fresh.set(uuid);
    void this.bring(() => find()?.closest('li'), find);
  }

  /** Once a bag has left its place: the first row, unless the focus is still on the page. */
  private focusFirst(): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        'app-bean-pack-rows .open',
      ),
    );
  }

  /** The sheet of a bag or a portion. */
  protected async openRow(uuid: string): Promise<void> {
    const bean = this.beanStore.byUuid().get(uuid);
    if (!bean) {
      return;
    }
    const isPortion = isFrozen(bean)
      ? this.frozenLists().some(
          ({ rows, head }) =>
            (!!head || !this.grouped()) &&
            rows.some((row) => row.uuid === uuid),
        )
      : !!bean.frozenGroupId;
    const role = await this.menu().pick(bean, {
      portion: isPortion,
      ...(isPortion && isFrozen(bean) ? {} : { pack: true }),
    });
    await this.run(role, bean);
  }

  /** The sheet of "…". */
  protected async more(): Promise<void> {
    this.menuOpen.set(true);
    const role = await this.menu().pickPacks(this.head.first(), {
      inDetail: true,
      grouped: this.grouped(),
    });
    this.menuOpen.set(false);
    await this.run(role);
  }

  protected async run(
    role: BeanRole | undefined,
    bean = this.head.first(),
  ): Promise<void> {
    if (
      this.inPane() &&
      (role === BEAN_ACTION.EDIT || role === BEAN_ACTION.DETAIL)
    ) {
      this.acted.emit({ bean, role });
      return;
    }
    if (role === BEAN_ACTION.DETAIL) {
      // Its way to all bags closes it, so that no windows pile up.
      await this.details()?.(toLegacyBean(bean), this.show, this.undone, true);
      return;
    }
    await this.menu().run(
      bean,
      role,
      () => this.here() && this.focusFirst(),
      this.show,
      this.undone,
    );
  }

  protected async showPhotos({ currentTarget }: Event): Promise<void> {
    await this.menu().run(this.head.first(), BEAN_ACTION.PHOTO_GALLERY);
    // WebKit does not focus a tapped button, so there is nothing to give it back to.
    (currentTarget as HTMLElement).focus();
  }

  /** A bag that is here now is shown here, one that is not in the list. */
  private readonly show: ShowBean = (uuid, isBought) => {
    const place = this.here();
    if (place?.beans.some(({ config }) => config.uuid === uuid)) {
      this.showRow(uuid);
      return undefined;
    }
    if (place && !isBought) {
      this.leads.emit(this.head.first().config.uuid);
      this.focusFirst();
      return undefined;
    }
    if (place && !this.inPane()) {
      this.dismiss();
    }
    return this.showInList()?.(uuid, isBought);
  };

  private readonly undone = (): void => {
    if (this.destroyRef.destroyed) {
      this.undoneInList()?.();
      return;
    }
    focusWhenShown(
      this.host.nativeElement.querySelector<HTMLElement>(
        'app-detail-head .name',
      ),
    );
  };

  protected dismiss(): void {
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      this.modalId(),
    );
  }
}

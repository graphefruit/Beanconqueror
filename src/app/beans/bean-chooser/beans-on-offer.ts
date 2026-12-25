import {
  computed,
  inject,
  Injectable,
  linkedSignal,
  Signal,
  signal,
} from '@angular/core';

import moment from 'moment';

import { SEARCH_FROM } from '../../../data/search';
import type { IBean } from '../../../interfaces/bean/iBean';
import { listStatusAnnouncer } from '../../../services/a11y/list-status';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  beanChoices,
  offeredBeans,
  openFromStart,
  type BeanOffer,
  type ChoiceWords,
} from '../../../stores/beans/bean-choice-rules';
import type { BeanListing } from '../../../stores/beans/bean-filter-sheet-rules';
import { beansByName } from '../../../stores/beans/bean-list-rules';
import {
  BeanStore,
  readOnlyLegacyBean,
} from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanChoiceFilter } from './bean-choice-filter';

type BeanEntry = DeepReadonly<IBean>;
/** What the chooser is told; whether the app keeps frozen beans apart is a setting. */
type Offer = Omit<BeanOffer, 'withFrozen'>;

/** The groups below the beans in stock, folded until somebody asks for them. */
const FOLDED = [
  { state: 'frozen', name: 'FROZEN_BEANS', icon: 'snow-outline' },
  { state: 'archive', name: 'TAB_ARCHIVE', icon: 'archive-outline' },
] as const;
export type FoldedState = (typeof FOLDED)[number]['state'];
type Folds = Partial<Record<FoldedState, boolean>>;

/**
 * The beans that a brew can be made with, as search, filter and sort leave them, and which of
 * their groups are unfolded.
 */
@Injectable()
export class BeansOnOffer {
  private readonly beanStore = inject(BeanStore);
  private readonly beanSort = inject(BeanSortFilterHelperService);
  private readonly filter = inject(BeanChoiceFilter);
  private readonly clock = inject(AppClock);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly language = appLanguage();

  private readonly asked = signal<Signal<Offer> | undefined>(undefined);
  private readonly offer = computed(
    (): Offer =>
      this.asked()?.() ?? { chosen: [], excluded: [], withArchive: false },
  );

  public readonly query = signal('');
  public readonly isSearching = computed(() => this.query().trim() !== '');

  public readonly all = computed(() =>
    offeredBeans(this.beanStore.entries(), {
      ...this.offer(),
      withFrozen: this.settings().freeze_coffee_beans,
    }),
  );
  /** Built once per change of the beans, as what sorts and filters them reads them. */
  private readonly sortable = computed(() =>
    beansByName(this.all()).map(readOnlyLegacyBean),
  );
  private readonly found = computed(() => this.passing(this.filter.listing()));
  private readonly groups = computed(() =>
    beanChoices(this.found(), this.offer().chosen),
  );
  public readonly open = computed(() => this.groups().open);
  /** What somebody has folded or unfolded, apart for a search, which shows all that it finds. */
  private readonly folds = {
    rest: signal<Folds>({}),
    search: linkedSignal<boolean, Folds>({
      source: this.isSearching,
      computation: () => ({}),
    }),
  };
  public readonly folded = computed(() => {
    const groups = this.groups();
    const openAtRest = openFromStart(groups, this.offer().chosen);
    const isSearching = this.isSearching();
    const folds = isSearching ? this.folds.search() : this.folds.rest();
    return FOLDED.filter(({ state }) => groups[state].length > 0).map(
      ({ state, name, icon }) => ({
        state,
        icon,
        name: this.t(name),
        said: `${this.t(name)}, ${this.counted(groups[state].length)}`,
        beans: groups[state],
        isUnfolded: folds[state] ?? (isSearching || openAtRest.includes(state)),
      }),
    );
  });

  public readonly isSearchable = computed(
    () => this.all().length >= SEARCH_FROM,
  );
  public readonly isNarrowed = computed(
    () => this.isSearching() || this.filter.chips().length > 0,
  );
  /** "4 of 12 beans". */
  public readonly status = computed(() => {
    const total = this.all().length;
    const { key } = countKey('BEAN_LIST_STATUS', total, this.language());
    return this.t(key, { shown: this.found().length, total });
  });
  /** Says the status once it has settled. */
  public readonly statusSaid = listStatusAnnouncer('bean-choice', () => ({
    narrowed: this.isNarrowed(),
    status: this.status(),
    count: this.counted(this.found().length),
  }));
  /** Why there is nothing to choose from, if that is so. */
  public readonly empty = computed(() => {
    if (this.found().length > 0) {
      return '';
    }
    if (this.isSearching()) {
      return this.t('BEAN_LIST_NO_HITS', { query: this.query().trim() });
    }
    if (this.isNarrowed()) {
      return this.t('BEAN_LIST_NONE_SHOWN');
    }
    const isAnyStored = this.beanStore.entries().length > 0;
    return this.t(isAnyStored ? 'BEAN_CHOICE.NONE_LEFT' : 'BEAN_LIST_EMPTY');
  });

  /** For the lines below the names. */
  public readonly words = computed((): ChoiceWords => {
    const format = this.settings().date_format;
    return {
      at: this.clock.today(),
      t: this.t,
      language: this.language(),
      day: (stored) => moment(stored).format(format),
    };
  });

  public follow(offer: Signal<Offer>): void {
    this.asked.set(offer);
  }

  public fold(state: FoldedState, isUnfolded: boolean): void {
    const folds = this.isSearching() ? this.folds.search : this.folds.rest;
    folds.update((before) => ({ ...before, [state]: isUnfolded }));
  }

  public readonly countOf = (listing: BeanListing): number =>
    this.passing(listing).length;

  private passing({ filter, sort }: BeanListing): BeanEntry[] {
    const byUuid = this.beanStore.byUuid();
    return this.beanSort
      .initializeBeansView(
        'all',
        this.sortable(),
        this.query().toLowerCase(),
        sort,
        filter,
        this.settings().bean_rating,
      )
      .map((bean) => byUuid.get(bean.config.uuid))
      .filter((bean): bean is BeanEntry => bean !== undefined);
  }

  private counted(count: number): string {
    const text = countKey('BEAN_LIST_COUNT', count, this.language());
    return this.t(text.key, text.params);
  }
}

import { computed, inject, Service, Signal } from '@angular/core';

import moment from 'moment';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { BeanStore } from '../beans/bean.store';
import { AppClock } from '../core/app-clock';
import { collectionVersion, readSettled, StoreHub } from '../core/store-hub';
import { HOME_ROWS } from '../home/home-rules';
import { MillStore } from '../mills/mill.store';
import { PreparationStore } from '../preparations/preparation.store';
import { SettingsStore } from '../settings/settings.store';
import { beanUuidsOfBrew, hasBeanParts } from './brew-bean-rules';
import { BrewReferences, brewReferences, segmentOf } from './brew-list-rules';
import { brewTime, recentBrews, StoredBrew } from './brew-overview-rules';

/** What the Home tab shows of the brews. */
export interface BrewOverview {
  readonly count: number;
  /**
   * The latest `config.unix_timestamp` of all brews, in seconds; undefined
   * without brews.
   */
  readonly lastBrewAt: number | undefined;
  /** The 3 newest brews that `keep` accepts, in their stored form. */
  readonly recent: readonly StoredBrew[];
  /** The brews of the week, from Monday on. */
  readonly week: number;
  /** The newest brew of each method, by the uuid of the method, whatever `keep` says. */
  readonly newestByMethod: ReadonlyMap<string, StoredBrew>;
}

/** A week as unix seconds, from its start up to its end. */
export interface WeekSpan {
  readonly from: number;
  readonly to: number;
}

const NO_WEEK: WeekSpan = { from: 0, to: 0 };

/** The newest brew of each method, in one pass. */
function newestOfMethods(
  brews: readonly StoredBrew[],
): Map<string, StoredBrew> {
  const newest = new Map<string, StoredBrew>();
  for (const brew of brews) {
    const method = brew.method_of_preparation;
    if (typeof method !== 'string' || method === '') {
      continue;
    }
    const known = newest.get(method);
    if (!known || brewTime(brew) > brewTime(known)) {
      newest.set(method, brew);
    }
  }
  return newest;
}

/**
 * The overview in one pass for the count, time and week, one for the newest
 * and one for the newest of each method. A stored entry that is no object
 * (damaged import) counts with time 0, as the empty brew legacy code builds
 * from it, but is never one of the newest.
 */
export function buildBrewOverview(
  storedBrews: readonly unknown[],
  keep: (brew: StoredBrew) => boolean,
  week: WeekSpan = NO_WEEK,
): BrewOverview {
  const brews = storedBrews.filter(
    (entry): entry is StoredBrew => entry !== null && typeof entry === 'object',
  );
  let lastBrewAt = brews.length < storedBrews.length ? 0 : undefined;
  let inWeek = 0;
  for (const brew of brews) {
    const at = brewTime(brew);
    if (lastBrewAt === undefined || at > lastBrewAt) {
      lastBrewAt = at;
    }
    if (at >= week.from && at < week.to) {
      inWeek++;
    }
  }
  return {
    count: storedBrews.length,
    lastBrewAt,
    recent: recentBrews(brews, keep, HOME_ROWS),
    week: inWeek,
    newestByMethod: newestOfMethods(brews),
  };
}

/**
 * A deep copy of a stored brew as a `Brew`, for legacy code that changes and
 * saves it, so that it never changes the stored entry.
 */
export function toLegacyBrew(stored: StoredBrew): Brew {
  const brew = new Brew();
  brew.initializeByObject(JSON.parse(JSON.stringify(stored)) as IBrew);
  return brew;
}

const EMPTY: BrewOverview = {
  count: 0,
  lastBrewAt: undefined,
  recent: [],
  week: 0,
  newestByMethod: new Map(),
};

/** Whether a brew is in the current segment of the brew list. */
function isCurrentBrew(brew: StoredBrew, references: BrewReferences): boolean {
  const row = {
    bean: brew.bean,
    beans: hasBeanParts(brew) ? beanUuidsOfBrew(brew) : undefined,
    mill: brew.mill,
    method_of_preparation: brew.method_of_preparation,
  };
  return segmentOf(row, references) === 'open';
}

/**
 * Count, last brew time, the brews of the week, the newest brews and the
 * newest of each method for the Home tab, from the
 * stored brews without building brew instances. Without
 * `show_archived_brews_on_dashboard`, the newest leave out brews whose bean,
 * grinder or preparation method is archived; a brew whose bean, grinder or
 * method is gone stays in, as with the brew instances of legacy code.
 */
@Service()
export class BrewOverviewStore {
  private readonly brews = inject(UIBrewStorage);
  private readonly settings = inject(SettingsStore);
  private readonly beans = inject(BeanStore);
  private readonly mills = inject(MillStore);
  private readonly preparations = inject(PreparationStore);
  private readonly today = inject(AppClock).today;
  private readonly version = collectionVersion(this.brews);

  // A new object after each change, so that the overview is built anew.
  private readonly stored = readSettled(
    inject(StoreHub),
    this.brews,
    this.version,
    () => ({ entries: this.brews.getRawEntries() }),
    { entries: [] as readonly unknown[] },
  );

  public readonly overview: Signal<BrewOverview> = computed(() => {
    const { entries } = this.stored();
    if (entries.length === 0) {
      return EMPTY;
    }
    const monday = moment(this.today()).startOf('isoWeek');
    const week = {
      from: monday.unix(),
      to: monday.clone().add(1, 'week').unix(),
    };
    if (this.settings.settings().show_archived_brews_on_dashboard !== false) {
      return buildBrewOverview(entries, () => true, week);
    }
    const references = brewReferences(
      this.beans.entries(),
      this.mills.entries(),
      this.preparations.entries(),
    );
    return buildBrewOverview(
      entries,
      (brew) => isCurrentBrew(brew, references),
      week,
    );
  });
}

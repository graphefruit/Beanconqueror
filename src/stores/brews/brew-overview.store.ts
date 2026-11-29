import { computed, inject, Service, Signal, signal } from '@angular/core';

import { Brew } from '../../classes/brew/brew';
import { IBrew } from '../../interfaces/brew/iBrew';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { BeanStore } from '../beans/bean.store';
import { readSettled, StoreHub } from '../core/store-hub';
import { MillStore } from '../mills/mill.store';
import { PreparationStore } from '../preparations/preparation.store';
import { SettingsStore } from '../settings/settings.store';
import { StatisticRangeStore } from '../statistics/statistic-range.store';
import {
  brewsInPeriod,
  brewTime,
  recentBrews,
  StoredBrew,
} from './brew-overview-rules';

/** What the Home tab shows of the brews. */
export interface BrewOverview {
  readonly count: number;
  /**
   * The latest `config.unix_timestamp` of all brews, in seconds; undefined
   * without brews.
   */
  readonly lastBrewAt: number | undefined;
  /** The 10 newest brews that `keep` accepts, in their stored form. */
  readonly recent: readonly StoredBrew[];
}

/**
 * The overview in one pass for the count and time, one for the newest. A
 * stored entry that is no object (damaged import) counts with time 0, as the
 * empty brew legacy code builds from it, but is never one of the newest.
 */
export function buildBrewOverview(
  storedBrews: readonly unknown[],
  keep: (brew: StoredBrew) => boolean,
): BrewOverview {
  const brews = storedBrews.filter(
    (entry): entry is StoredBrew => entry !== null && typeof entry === 'object',
  );
  let lastBrewAt = brews.length < storedBrews.length ? 0 : undefined;
  for (const brew of brews) {
    const at = brewTime(brew);
    if (lastBrewAt === undefined || at > lastBrewAt) {
      lastBrewAt = at;
    }
  }
  return {
    count: storedBrews.length,
    lastBrewAt,
    recent: recentBrews(brews, keep),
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

const EMPTY: BrewOverview = { count: 0, lastBrewAt: undefined, recent: [] };

function archivedUuids(
  entries: readonly {
    readonly finished: boolean;
    readonly config: { readonly uuid: string };
  }[],
): ReadonlySet<string> {
  return new Set(
    entries
      .filter((entry) => entry.finished !== false)
      .map((entry) => entry.config.uuid),
  );
}

/**
 * Count, last brew time and the newest brews for the Home tab, from the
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
  private readonly range = inject(StatisticRangeStore).range;
  private readonly version = signal(0);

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
    if (this.settings.settings().show_archived_brews_on_dashboard !== false) {
      return buildBrewOverview(entries, () => true);
    }
    const beans = archivedUuids(this.beans.entries());
    const mills = archivedUuids(this.mills.entries());
    const preparations = archivedUuids(this.preparations.entries());
    return buildBrewOverview(
      entries,
      (brew) =>
        !beans.has(brew.bean as string) &&
        !mills.has(brew.mill as string) &&
        !preparations.has(brew.method_of_preparation as string),
    );
  });

  /** The brews in the period last chosen in the statistics. */
  public readonly countInPeriod: Signal<number> = computed(() =>
    brewsInPeriod(this.stored().entries, this.range()),
  );

  public constructor() {
    const markStale = () => this.version.update((version) => version + 1);
    // Stores live as long as the app, so there is nothing to unsubscribe.
    this.brews.attachOnEvent().subscribe(markStale);
    // The first read of the brews sends no event.
    this.brews.storageReady().then(markStale, markStale);
  }
}

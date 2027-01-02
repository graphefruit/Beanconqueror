import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { UILog } from '../../services/uiLog';
import { DeepReadonly } from '../core/read-only';
import { SettingsCommands } from '../settings/settings-commands';
import { newFrozenId, withFrozenId } from './bean-form-rules';
import { BeanUsageStore } from './bean-usage.store';
import { BeanStore } from './bean.store';
import {
  bagOf,
  boughtAgain,
  joined,
  PackChange,
  packChanges,
  packChangesUndone,
  packsOf,
  separated,
  takenOut,
} from './pack-group-rules';
import {
  declinedAfter,
  declinedBagEntry,
  DeclinedChange,
  declinedNameEntry,
  declinedOfBags,
} from './pack-suggestion-rules';

/** What a command changed, to take it back. */
export interface PacksDone {
  readonly changes: readonly PackChange[];
  /** The bag bought again, as it was stored. */
  readonly bought?: DeepReadonly<IBean>;
  readonly declined: DeclinedChange;
}

/**
 * `inUse`: the bag bought has been brewed with, changed or frozen in portions
 * since; nothing was undone.
 */
export type PacksUndo = 'undone' | 'inUse' | 'failed';

type StoredBeans = readonly DeepReadonly<IBean>[];

const newGroup = () => crypto.randomUUID();

/**
 * Joining the bags of one coffee, separating them, and buying one again. Each
 * is one save of the beans, as they are stored when the write runs; undefined
 * when nothing was saved: then nothing changed. Which suggestions are
 * declined is saved after it, in the settings: when that fails, the bags stay
 * as the user wanted them and the app may suggest to join them again.
 */
@Service()
export class PackGroupCommands {
  private readonly beans = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore);
  private readonly settings = inject(SettingsCommands);
  private readonly uiLog = inject(UILog);

  /**
   * Stores `bean` as another bag of the coffee `from`, on one card with it
   * when `join` is set.
   */
  public async buyAgain(
    from: string,
    bean: IBean,
    join: boolean,
  ): Promise<PacksDone | undefined> {
    let changes: readonly PackChange[] = [];
    const { saved, added } = await this.beans.change((entries) => {
      const plan = boughtAgain(
        entries,
        from,
        withFrozenId(bean, newFrozenId),
        join,
        newGroup,
      );
      changes = packChanges(entries, plan?.update ?? []);
      return plan && { add: [plan.add], update: plan.update };
    });
    if (!saved) {
      return undefined;
    }
    const bought = this.beans.byUuid().get(added[0]);
    const declined = await this.decline((entries) =>
      join
        ? { lift: bagOf(entries, from) }
        : { decline: bagOf(entries, added[0]) },
    );
    return { changes, bought, declined };
  }

  /**
   * Puts the bags of these beans on one card with the one of `from`, or with
   * each other, together with the bags they were joined with before. The bags of `leftOut`
   * are not suggested for it again.
   */
  public join(
    uuids: readonly string[],
    from?: string,
    leftOut: readonly string[] = [],
  ): Promise<PacksDone | undefined> {
    return this.write(
      (entries) => joined(entries, uuids, from, newGroup),
      (entries, changes) => ({
        lift: packsOf(entries, changes[0].uuid)?.flat() ?? [],
        decline: leftOut.flatMap((uuid) => bagOf(entries, uuid)),
      }),
    );
  }

  /**
   * Suggests the bags of the coffee `key` (`coffeeKey`) no longer, or `again`. Resolves
   * whether that was saved.
   */
  public async declineName(key: string, again = false): Promise<boolean> {
    const entries = [declinedNameEntry(key)];
    const { added, removed } = await this.changeDeclined(() =>
      again ? { added: [], removed: entries } : { added: entries, removed: [] },
    );
    return added.length + removed.length > 0;
  }

  /** Takes the bag of this bean off the card of its group. */
  public takeOut(uuid: string): Promise<PacksDone | undefined> {
    return this.write(
      (entries) => takenOut(entries, uuid),
      (entries) => ({ decline: bagOf(entries, uuid) }),
    );
  }

  /** Gives every bag of the group its own card again. */
  public separate(group: string): Promise<PacksDone | undefined> {
    return this.write(
      (entries) => separated(entries, group),
      (entries, changes) => {
        const uuids = new Set(changes.map(({ uuid }) => uuid));
        return {
          decline: entries.filter(({ config }) => uuids.has(config.uuid)),
        };
      },
    );
  }

  /** Takes a command back with one save; a change made since then stays. */
  public async undo(done: PacksDone): Promise<PacksUndo> {
    const bought = done.bought?.config.uuid;
    let inUse = false;
    const { saved } = await this.beans.change((entries) => {
      const current = entries.find(({ config }) => config.uuid === bought);
      // An entry keeps its object as long as nobody changes it, and a bag
      // frozen whole in portions gives way to them.
      inUse =
        !!bought &&
        (current !== done.bought || !!this.usage.usage().get(bought)?.brews);
      return inUse
        ? undefined
        : {
            update: packChangesUndone(entries, done.changes),
            remove: bought ? [bought] : [],
          };
    });
    if (!saved) {
      return inUse ? 'inUse' : 'failed';
    }
    await this.changeDeclined(() => ({
      added: done.declined.removed,
      removed: done.declined.added,
    }));
    return 'undone';
  }

  private async write(
    plan: (entries: StoredBeans) => readonly IBean[] | undefined,
    concerned: (
      entries: StoredBeans,
      changes: readonly PackChange[],
    ) => { lift?: StoredBeans; decline?: StoredBeans },
  ): Promise<PacksDone | undefined> {
    let changes: readonly PackChange[] = [];
    const { saved } = await this.beans.change((entries) => {
      const update = plan(entries);
      changes = packChanges(entries, update ?? []);
      return update && { update };
    });
    return saved
      ? {
          changes,
          declined: await this.decline((entries) =>
            concerned(entries, changes),
          ),
        }
      : undefined;
  }

  /** Declines suggestions for some bags and allows them for others again. */
  private decline(
    concerned: (entries: StoredBeans) => {
      lift?: StoredBeans;
      decline?: StoredBeans;
    },
  ): Promise<DeclinedChange> {
    const { lift = [], decline = [] } = concerned(this.beans.entries());
    const entries = [...new Set(decline.map(declinedBagEntry))];
    return this.changeDeclined((declined) => ({
      added: entries.filter((entry) => !declined.includes(entry)),
      removed: declinedOfBags(declined, lift),
    }));
  }

  /** Resolves what was changed: nothing when it could not be saved. */
  private async changeDeclined(
    build: (declined: readonly string[]) => DeclinedChange,
  ): Promise<DeclinedChange> {
    const none: DeclinedChange = { added: [], removed: [] };
    let change = none;
    let failure: unknown;
    try {
      const saved = await this.settings.change((current) => {
        const declined = current.bean_pack_suggestions_declined;
        change = build(declined);
        return {
          bean_pack_suggestions_declined: declinedAfter(
            declined,
            change,
            this.beans.entries(),
          ),
        };
      });
      if (saved) {
        return change;
      }
    } catch (error) {
      failure = error;
    }
    this.uiLog.error('Bean packs - Declined suggestions not saved', failure);
    return none;
  }
}

import { inject, Service } from '@angular/core';

import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { newFrozenId } from './bean-form-rules';
import {
  FreezeDone,
  FreezeEnd,
  FreezeFields,
  FreezeMode,
  FreezePlan,
  FreezeSize,
  portionsFreezePlan,
  undoFreezeChanges,
  wholeFreezePlan,
} from './bean-freeze-rules';
import { ThawMode, thawPlan, ThawRequest } from './bean-thaw-rules';
import { BeanUsageStore, NO_USAGE } from './bean-usage.store';
import { BeanStore } from './bean.store';

export interface FreezeRequest {
  readonly mode: FreezeMode;
  readonly sizes: readonly FreezeSize[];
  readonly fields: FreezeFields;
  /** The copied photos of each portion, by its index. */
  readonly photos?: readonly (readonly string[])[];
}

export interface Frozen {
  readonly done: FreezeDone;
  readonly end: FreezeEnd | 'whole';
  /** The frozen ids, of the portions in their order. */
  readonly ids: readonly string[];
}

export interface Thawed {
  readonly done: FreezeDone;
  readonly mode: ThawMode;
  /** The uuid of the bean thawed: the part, or the bean itself. */
  readonly uuid: string;
  /** The grams of a part; 0 for the whole bean. */
  readonly grams: number;
}

/**
 * Freezing and thawing a bean and taking either back. Each freezing is one save of the
 * portions and of the bag, as it is stored when the write runs.
 */
@Service()
export class BeanFreezeCommands {
  private readonly beans = inject(BeanStore);
  private readonly usage = inject(BeanUsageStore);

  /** Undefined when nothing was saved: then nothing changed. */
  public async freeze(
    uuid: string,
    request: FreezeRequest,
  ): Promise<Frozen | undefined> {
    let before: DeepReadonly<IBean> | undefined;
    let plan: FreezePlan | undefined;
    const { saved, added } = await this.beans.change((entries) => {
      before = entries.find((bean) => bean.config.uuid === uuid);
      plan = before && this.plan(before, request);
      return (
        plan && {
          add: plan.add,
          update: plan.update ? [plan.update] : [],
          remove: plan.remove ? [plan.remove] : [],
        }
      );
    });
    if (!saved || !plan || !before) {
      return undefined;
    }
    return {
      done: { before, after: plan.update, portions: added },
      end: plan.end,
      ids:
        plan.end === 'whole'
          ? [plan.update?.frozenId ?? '']
          : plan.add.map((portion) => portion.frozenId),
    };
  }

  /**
   * Thaws the bean `uuid` with one save of the part and of what stays
   * frozen. Undefined when nothing was saved: then nothing changed.
   */
  public async thaw(
    uuid: string,
    request: ThawRequest,
  ): Promise<Thawed | undefined> {
    let before: DeepReadonly<IBean> | undefined;
    let plan: ReturnType<typeof thawPlan>;
    const { saved, added } = await this.beans.change((entries) => {
      before = entries.find((bean) => bean.config.uuid === uuid);
      const use = this.usage.usage().get(uuid) ?? NO_USAGE;
      plan =
        before &&
        thawPlan(before, request, use.grams, {
          id: newFrozenId,
          group: () => crypto.randomUUID(),
        });
      return plan && { add: plan.add ? [plan.add] : [], update: [plan.update] };
    });
    if (!saved || !plan || !before) {
      return undefined;
    }
    return {
      done: { before, after: plan.update, portions: added },
      mode: plan.mode,
      uuid: added[0] ?? uuid,
      grams: plan.add?.weight ?? 0,
    };
  }

  /**
   * Takes a freezing or a thawing back with one save. Resolves false when it could not:
   * a portion has been brewed with since, or the save failed.
   */
  public async undo(done: FreezeDone): Promise<boolean> {
    const usage = this.usage.usage();
    const { saved } = await this.beans.change((entries) => {
      const undo = undoFreezeChanges(
        done,
        entries,
        (uuid) => (usage.get(uuid) ?? NO_USAGE).brews > 0,
      );
      return (
        undo && {
          remove: undo.remove,
          update: undo.update ? [undo.update] : [],
          restore: undo.restore ? [undo.restore] : [],
        }
      );
    });
    return saved;
  }

  private plan(
    bean: DeepReadonly<IBean>,
    request: FreezeRequest,
  ): FreezePlan | undefined {
    if (request.mode === 'whole') {
      return wholeFreezePlan(bean, request.fields, newFrozenId);
    }
    const use = this.usage.usage().get(bean.config.uuid) ?? NO_USAGE;
    return portionsFreezePlan(
      bean,
      {
        sizes: request.sizes,
        fields: request.fields,
        brewedGrams: use.grams,
        brews: use.brews,
        photos: request.photos,
      },
      { id: newFrozenId, group: () => crypto.randomUUID() },
    );
  }
}

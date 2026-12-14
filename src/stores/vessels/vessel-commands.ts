import { inject, Service } from '@angular/core';

import { Vessel } from '../../classes/vessel/vessel';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { isArchived } from '../core/archive-rules';
import { finishedAs } from '../core/collection-store';
import { StoreHub } from '../core/store-hub';
import { brewsWithVesselChanged, nextSortIndex } from './vessel-rules';
import { VesselStore } from './vessel.store';

/**
 * The writes of the vessel area; deleting is DeleteCommands'. Each resolves
 * whether it was saved; when not, the stored vessels are as they were.
 * Asking, toasts and the backup stay with the caller.
 */
@Service()
export class VesselCommands {
  private readonly vessels = inject(VesselStore);
  private readonly brews = inject(UIBrewStorage);
  private readonly hub = inject(StoreHub);

  /**
   * A new vessel at the end of the own order; the storage gives it its
   * uuid and time. Resolves the uuid, or undefined when it was not saved.
   */
  public add(
    vessel: Pick<IVessel, 'name' | 'weight'>,
  ): Promise<string | undefined> {
    return this.vessels.add(
      Object.assign(new Vessel(), {
        name: vessel.name,
        weight: vessel.weight,
        sort_index: nextSortIndex(this.vessels.entries()),
      }),
    );
  }

  /**
   * Name and empty weight. Every brew points at the vessel, so each shows
   * the change at once; the beverage quantities stay as they are.
   */
  public edit(
    uuid: string,
    fields: Pick<IVessel, 'name' | 'weight'>,
  ): Promise<boolean> {
    return this.vessels.update(uuid, (stored) => {
      stored.name = fields.name;
      stored.weight = fields.weight;
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.vessels.update(uuid, finishedAs(true));
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.vessels.update(uuid, finishedAs(false));
  }

  /** The new places of the own order, by uuid, in one save. */
  public reorder(places: ReadonlyMap<string, number>): Promise<boolean> {
    if (places.size === 0) {
      return Promise.resolve(true);
    }
    return this.vessels.replace((entries) =>
      entries
        .filter((vessel) => places.has(vessel.config.uuid))
        .map((vessel) => ({
          ...(structuredClone(vessel) as IVessel),
          sort_index: places.get(vessel.config.uuid) ?? vessel.sort_index,
        })),
    );
  }

  /**
   * The brews of `sources` point at the current vessel `target` (in one
   * save), then the sources are archived, as merged grinders are. Resolves
   * `moved` when only archiving failed: the brews are with the target then,
   * and merging again finishes it.
   */
  public merge(
    target: string,
    sources: readonly string[],
  ): Promise<'merged' | 'moved' | 'unchanged'> {
    return this.hub.write(async () => {
      const vessels = this.vessels.entries();
      const from = new Set(sources.filter((uuid) => uuid !== target));
      if (
        !vessels.some((v) => v.config.uuid === target && !isArchived(v)) ||
        from.size === 0 ||
        [...from].some((uuid) => !vessels.some((v) => v.config.uuid === uuid))
      ) {
        return 'unchanged';
      }
      const brews = brewsWithVesselChanged(
        this.brews.getRawEntries(),
        from,
        target,
      );
      if (!(await this.brews.applyChanges({ updateStored: brews })).saved) {
        return 'unchanged';
      }
      const archived = await this.vessels.replace((entries) =>
        entries
          .filter((vessel) => from.has(vessel.config.uuid))
          .map((vessel) => ({
            ...(structuredClone(vessel) as IVessel),
            finished: true,
          })),
      );
      return archived ? 'merged' : 'moved';
    });
  }
}

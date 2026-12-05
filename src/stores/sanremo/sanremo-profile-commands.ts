import { inject, Service } from '@angular/core';

import { DeepReadonly } from '../core/read-only';
import {
  newOwnProfile,
  ownProfileRecipe,
  SanremoOwnProfile,
  withRecipe,
} from './own-profile-rules';
import { SanremoLibraryProfile } from './profile-library';
import { SanremoRecipe } from './profile-share';
import { SanremoProfileStore } from './sanremo-profile.store';
import {
  duplicateSlotRecords,
  SanremoSlotRecord,
  slotRecord,
} from './slot-journal-rules';

/**
 * The only writes of own Sanremo YOU profiles and the slot journal. Nothing
 * replaces another profile: a new one gets a free name. A failed save has
 * been reported by the collection; each command resolves whether it saved.
 */
@Service()
export class SanremoProfileCommands {
  private readonly store = inject(SanremoProfileStore);

  public addRecipe(
    recipe: SanremoRecipe,
    from: { origin?: string; ceilingLoweredFrom?: number | null } = {},
  ): Promise<string | undefined> {
    return this.store.add(newOwnProfile(recipe, this.names(), from));
  }

  /** "Save as own": a copy to edit, which remembers where it came from. */
  public copyShipped(
    shipped: DeepReadonly<SanremoLibraryProfile>,
  ): Promise<string | undefined> {
    return this.addRecipe(
      {
        name: shipped.name,
        author: '',
        notes: shipped.info ?? '',
        doseGrams: null,
        brewTempC: shipped.tempC,
        profile: shipped.profile,
      },
      {
        origin: shipped.id,
        ceilingLoweredFrom: shipped.ceilingLowered
          ? shipped.originalCeiling
          : null,
      },
    );
  }

  public async duplicate(uuid: string): Promise<string | undefined> {
    const entry = this.find(uuid);
    const recipe = entry && ownProfileRecipe(entry);
    return recipe
      ? this.addRecipe(recipe, {
          origin: entry.origin ?? undefined,
          ceilingLoweredFrom: entry.ceilingLoweredFrom,
        })
      : undefined;
  }

  public saveRecipe(uuid: string, recipe: SanremoRecipe): Promise<boolean> {
    return this.store.update(uuid, (draft) => {
      Object.assign(draft, withRecipe(draft as SanremoOwnProfile, recipe));
    });
  }

  /** Resolves the removed entry for Undo, undefined when nothing was removed. */
  public async remove(
    uuid: string,
  ): Promise<DeepReadonly<SanremoOwnProfile> | undefined> {
    const entry = this.find(uuid);
    return entry && (await this.store.remove(uuid)) ? entry : undefined;
  }

  public restore(entry: DeepReadonly<SanremoOwnProfile>): Promise<boolean> {
    return this.store.restore(
      JSON.parse(JSON.stringify(entry)) as SanremoOwnProfile,
    );
  }

  /**
   * What lies on a slot of the machine now, in place of its record, with
   * older records of the same slot dropped in the same save.
   */
  public recordSlot(
    machine: string,
    slot: number,
    profile: {
      readonly id: string;
      readonly name: string;
      readonly data: string;
    },
    state: SanremoSlotRecord['state'],
    at: number,
  ): Promise<boolean> {
    const ofSlot = this.store
      .slots()
      .filter((record) => record.machine === machine && record.slot === slot);
    const stale = new Set(duplicateSlotRecords(ofSlot));
    const kept = ofSlot.find((record) => !stale.has(record.config.uuid));
    return this.store.writeRecord(
      slotRecord(machine, slot, profile, state, at, kept),
      [...stale],
    );
  }

  private names(): string[] {
    return this.store.profiles().map((profile) => profile.name);
  }

  private find(uuid: string): DeepReadonly<SanremoOwnProfile> | undefined {
    return this.store.profiles().find((entry) => entry.config.uuid === uuid);
  }
}

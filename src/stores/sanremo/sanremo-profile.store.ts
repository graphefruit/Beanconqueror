import { computed, inject, Service } from '@angular/core';

import { UILog } from '../../services/uiLog';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly } from '../core/read-only';
import { StoreHub } from '../core/store-hub';
import { SanremoOwnProfile } from './own-profile-rules';
import { SanremoProfileStorage } from './sanremo-profile-storage';
import { SanremoSlotRecord } from './slot-journal-rules';

export type SanremoStoredEntry = SanremoOwnProfile | SanremoSlotRecord;

/**
 * The own Sanremo YOU profiles and the slot journal as read-only plain data.
 * Entries of a kind this version does not know stay stored and are left out.
 */
@Service()
export class SanremoProfileStore extends CollectionStore<SanremoStoredEntry> {
  private readonly storage: SanremoProfileStorage;

  public readonly profiles = computed(() =>
    this.entries().filter(
      (entry): entry is DeepReadonly<SanremoOwnProfile> =>
        entry.kind === 'profile',
    ),
  );

  public readonly slots = computed(() =>
    this.entries().filter(
      (entry): entry is DeepReadonly<SanremoSlotRecord> =>
        entry.kind === 'slot',
    ),
  );

  public constructor() {
    const storage = inject(SanremoProfileStorage);
    const uiLog = inject(UILog);
    super(
      storage,
      (json) => JSON.parse(json) as SanremoStoredEntry,
      uiLog,
      (entry) => entry,
      inject(StoreHub),
    );
    this.storage = storage;
    // The storage logs a failed read and refuses writes until it was read.
    storage.readOnce().catch(() => undefined);
  }

  /** Adds the entry again under its uuid, e.g. after Undo. */
  public restore(entry: SanremoStoredEntry): Promise<boolean> {
    return this.inTurn(async () => {
      const { saved } = await this.storage.addAndConfirm(entry, {
        uuid: entry.config.uuid,
        unix_timestamp: entry.config.unix_timestamp,
      });
      return saved;
    });
  }

  /**
   * One save: the record `build` returns added or put in place of its uuid,
   * and `remove` taken out. `build` gets the slot records as they are when
   * the writes before, and a reload of the stores, have ended.
   */
  public writeRecord(
    build: (slots: readonly DeepReadonly<SanremoSlotRecord>[]) => {
      record: SanremoSlotRecord;
      remove: readonly string[];
    },
  ): Promise<boolean> {
    return this.inTurn(async () => {
      const { record, remove } = build(this.slots());
      const { saved } = await this.storage.applyChanges({
        ...(record.config.uuid ? { update: [record] } : { add: [record] }),
        remove,
      });
      return saved;
    });
  }
}

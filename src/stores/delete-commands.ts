import { inject, Service } from '@angular/core';

import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { ReferenceGraph } from '../classes/brew/referenceGraph';
import {
  LAST_RESTORE_STORAGE_KEY,
  PENDING_DELETION_STORAGE_KEY,
} from '../classes/changeTracking/localStorageKeys';
import { StorageClass } from '../classes/storageClass';
import { IBrew } from '../interfaces/brew/iBrew';
import { IRestoreNote } from '../interfaces/changeTracking/iRestoreNote';
import { UIAccessoryStorage } from '../services/uiAccessoryStorage';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIBrewStorage } from '../services/uiBrewStorage';
import { UIExportImportHelper } from '../services/uiExportImportHelper';
import { UIGraphStorage } from '../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../services/uiGreenBeanStorage';
import { UILog } from '../services/uiLog';
import { UIMillStorage } from '../services/uiMillStorage';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../services/uiRoastingMachineStorage';
import { UIStorage } from '../services/uiStorage';
import { UIVesselStorage } from '../services/uiVesselStorage';
import { UIWaterStorage } from '../services/uiWaterStorage';
import { brewsWithoutAccessory } from './accessories/accessory-rules';
import { brewsListing } from './brews/brew-listed-rules';
import { referencedGraph } from './brews/brew-usage-rules';
import { isStoredObject } from './core/stored-entry-fields';
import {
  beansRoastedFrom,
  brewsAfterBeanDeleted,
  brewsDeletedWith,
  Owner,
  StoredEntry,
} from './delete-rules';
import { roastedOn } from './roasting-machines/roasting-machine-rules';

/**
 * One save of a collection: entries removed, replaced by changed copies, or
 * both.
 */
type Change = [
  storage: StorageClass,
  change: {
    remove?: string[];
    update?: (Bean | Brew)[];
    /** Changed copies in their stored form, see `StorageChanges`. */
    updateStored?: Record<string, unknown>[];
  },
];

/**
 * What became of a deletion. After `reported` a collection has told the user
 * about the failure, and the caller shows no message of its own; after
 * `failed` nobody has.
 */
export type Deletion = 'deleted' | 'failed' | 'reported';

/** Stored while an entry and the entries depending on it are deleted. */
interface PendingDeletion {
  collection: string;
  uuid: string;
  started_at: number;
}

/**
 * An interruption is noticed at the next start. An older note is one that
 * was left behind, and nothing is deleted that long after the user asked.
 */
const PENDING_DELETION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes an entry together with the entries that depend on it, with one
 * save per collection: the dependent entries first, so an entry never
 * disappears while others still point to it, then the entry. A roasting
 * machine, a water, a vessel and a shared accessory take no entries along:
 * the beans roasted on the machine and the brews made with one of the others
 * are kept without them, and a brew has nothing depending on it.
 *
 * Every command resolves what became of it and never rejects: `deleted`
 * only when all of it is gone. Nothing is deleted when the entry is unknown,
 * when one of the collections does not take writes or when the first one
 * could not be saved. Only when a later one could not be saved, the entry is
 * left without the dependent entries deleted until then.
 */
@Service()
export class DeleteCommands {
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiGreenBeanStorage = inject(UIGreenBeanStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiRoastingMachineStorage = inject(UIRoastingMachineStorage);
  private readonly uiStorage = inject(UIStorage);
  private readonly uiWaterStorage = inject(UIWaterStorage);
  private readonly uiVesselStorage = inject(UIVesselStorage);
  private readonly uiAccessoryStorage = inject(UIAccessoryStorage);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiExportImportHelper = inject(UIExportImportHelper);
  private readonly uiLog = inject(UILog);

  /** The collections whose entries take brews along. */
  private readonly owners = new Map<StorageClass, Owner>([
    [this.uiBeanStorage, 'bean'],
    [this.uiMillStorage, 'mill'],
    [this.uiPreparationStorage, 'preparation'],
    [this.uiGreenBeanStorage, 'greenBean'],
  ]);

  /** The collections whose brews are kept without the entry, by its field. */
  private readonly keptWithout = new Map<StorageClass, 'water' | 'vessel'>([
    [this.uiWaterStorage, 'water'],
    [this.uiVesselStorage, 'vessel'],
  ]);

  /** The number of brews that deleting the entry now would take along. */
  public brewCount(_owner: Owner, _uuid: string): number {
    return brewsDeletedWith(_owner, _uuid, this.stored()).length;
  }

  /**
   * For the question before deleting a bean or a green bean: the brews it
   * would take along, and those that would keep their other beans.
   */
  public beanBrewCounts(
    _owner: 'bean' | 'greenBean',
    _uuid: string,
  ): { deleted: number; kept: number } {
    const brews = brewsAfterBeanDeleted(_owner, _uuid, this.stored());
    return {
      deleted: brews.deleteBrews.length,
      kept: brews.rewriteBrews.length,
    };
  }

  /** The bean and its brews. */
  public deleteBean(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiBeanStorage, _uuid);
  }

  /** The mill and the brews ground with it. */
  public deleteMill(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiMillStorage, _uuid);
  }

  /** The preparation method and the brews made with it. */
  public deletePreparation(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiPreparationStorage, _uuid);
  }

  /** The green bean, the beans roasted from it and their brews. */
  public deleteGreenBean(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiGreenBeanStorage, _uuid);
  }

  /** The roasting machine; the beans roasted on it are kept without it. */
  public deleteRoastingMachine(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiRoastingMachineStorage, _uuid);
  }

  /** The water; the brews made with it are kept without it. */
  public deleteWater(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiWaterStorage, _uuid);
  }

  /** The vessel; the brews made with it are kept without one. */
  public deleteVessel(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiVesselStorage, _uuid);
  }

  /** The brews that name the shared accessory and would be kept without it. */
  public accessoryBrewCount(_uuid: string): number {
    return brewsListing(
      this.uiBrewStorage.getRawEntries(),
      'accessories',
      _uuid,
    ).length;
  }

  /**
   * The shared accessory; the brews that name it are kept without it. Those
   * made with a tool it stands for keep the tool. Brews that share their uuid
   * stay as they are, still naming it.
   */
  public deleteAccessory(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiAccessoryStorage, _uuid);
  }

  /**
   * The reference curve of the library, not its file; the brews brewed
   * against it are kept with none as their reference.
   */
  public deleteGraph(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiGraphStorage, _uuid);
  }

  /** The brew; nothing depends on it. */
  public deleteBrew(_uuid: string): Promise<Deletion> {
    return this.delete(this.uiBrewStorage, _uuid);
  }

  /**
   * Called once when the app starts, and only after every collection was
   * read completely, as it decides by the entries in memory: finishes a
   * deletion that the app did not return from. It only ever goes forward:
   * the entry is deleted when nothing depends on it any more, and never
   * what depends on it. The note is removed first, so it is acted on at
   * most once, and nothing is done
   *
   * - when a backup was imported since, or restoring one was begun at this
   *   start and not completed,
   * - when the note lies in the future, as the clock was set back since,
   *   or is older than PENDING_DELETION_MAX_AGE_MS,
   * - when the note, or the one about the last import, cannot be read or
   *   the note cannot be removed.
   *
   * Never rejects. It shows nothing itself, but reading the notes ends in
   * the database dialog of UIStorage when the database cannot be read.
   */
  public async finishInterrupted(): Promise<void> {
    try {
      const note: unknown = await this.uiStorage.getOrFail(
        PENDING_DELETION_STORAGE_KEY,
      );
      if (note === null || note === undefined) {
        return;
      }
      await this.uiStorage.remove(PENDING_DELETION_STORAGE_KEY);
      const { collection, uuid, started_at } = note as Partial<PendingDeletion>;
      const storage = [
        ...this.owners.keys(),
        this.uiRoastingMachineStorage,
        this.uiWaterStorage,
        this.uiVesselStorage,
        this.uiAccessoryStorage,
        this.uiGraphStorage,
        this.uiBrewStorage,
      ].find((_storage) => _storage.DB_PATH === collection);
      if (
        !storage ||
        typeof uuid !== 'string' ||
        typeof started_at !== 'number' ||
        !Number.isFinite(started_at)
      ) {
        this.uiLog.error('DeleteCommands - Interrupted - invalid note dropped');
        return;
      }
      const restore = (await this.uiStorage.getOrFail(
        LAST_RESTORE_STORAGE_KEY,
      )) as Partial<IRestoreNote> | null;
      const restored =
        restore !== null &&
        restore !== undefined &&
        !(restore.last_restore_at < started_at);
      const age = Date.now() - started_at;
      const finish =
        !this.uiExportImportHelper.restoreAtStartFailed() &&
        !restored &&
        age >= 0 &&
        age <= PENDING_DELETION_MAX_AGE_MS &&
        storage.getByUUID(uuid) !== undefined &&
        this.dependents(storage, uuid).every(
          ([, change]) =>
            (change.remove?.length ?? 0) +
              (change.update?.length ?? 0) +
              (change.updateStored?.length ?? 0) ===
            0,
        ) &&
        (await storage.removeManyByUUID([uuid]));
      this.uiLog.log(
        `DeleteCommands - Interrupted - ${storage.DB_PATH} - ${finish ? 'entry deleted' : 'nothing deleted'}`,
      );
    } catch (ex) {
      this.uiLog.error('DeleteCommands - Interrupted - Unsuccessfully', ex);
    }
  }

  private stored(): { beans: StoredEntry[]; brews: StoredEntry[] } {
    return {
      beans: this.uiBeanStorage.getRawEntries() as StoredEntry[],
      brews: this.uiBrewStorage.getRawEntries() as StoredEntry[],
    };
  }

  /** What goes along with an entry of the collection, or changes with it. */
  private dependents(_storage: StorageClass, _uuid: string): Change[] {
    if (_storage === this.uiBrewStorage) {
      return [];
    }
    if (_storage === this.uiRoastingMachineStorage) {
      // Copies: the beans in memory stay as they are when the save fails.
      const beans = roastedOn(this.uiBeanStorage.getAllEntries(), _uuid).map(
        (_bean) => {
          const changed = new Bean();
          changed.initializeByObject(_bean);
          changed.bean_roast_information.roaster_machine = '';
          return changed;
        },
      );
      return [[this.uiBeanStorage, { update: beans }]];
    }
    if (_storage === this.uiGraphStorage) {
      return [[this.uiBrewStorage, { update: this.brewsWithoutGraph(_uuid) }]];
    }
    if (_storage === this.uiAccessoryStorage) {
      const brews = brewsWithoutAccessory(
        this.uiBrewStorage.getRawEntries(),
        _uuid,
      );
      return [[this.uiBrewStorage, { updateStored: brews }]];
    }
    const brewField = this.keptWithout.get(_storage);
    if (brewField) {
      const brews = this.changedBrews(
        (_brew) => _brew[brewField] === _uuid,
        (_changed) => (_changed[brewField] = ''),
      );
      return [[this.uiBrewStorage, { update: brews }]];
    }
    const owner = this.owners.get(_storage);
    const stored = this.stored();
    const brews: Change = [
      this.uiBrewStorage,
      owner === 'bean' || owner === 'greenBean'
        ? this.brewsAfterBeanDeleted(owner, _uuid, stored)
        : { remove: brewsDeletedWith(owner, _uuid, stored) },
    ];
    return owner === 'greenBean'
      ? [
          brews,
          [
            this.uiBeanStorage,
            { remove: beansRoastedFrom(stored.beans, _uuid) },
          ],
        ]
      : [brews];
  }

  /**
   * Copies of the brews brewed against the reference curve, with none as
   * their reference.
   */
  private brewsWithoutGraph(_uuid: string): Brew[] {
    return this.changedBrews(
      (_brew) => referencedGraph(_brew) === _uuid,
      (_changed) => (_changed.reference_flow_profile = new ReferenceGraph()),
    );
  }

  /**
   * Changed copies of the stored brews that match: the brews in memory stay
   * as they are when the save fails. Only the matching ones are built.
   */
  private changedBrews(
    _matches: (_brew: Record<string, unknown>) => boolean,
    _change: (_changed: Brew) => void,
  ): Brew[] {
    return this.uiBrewStorage
      .getRawEntries()
      .filter(isStoredObject)
      .filter(_matches)
      .map((_brew) => {
        const changed = new Brew();
        changed.initializeByObject(_brew as unknown as IBrew);
        _change(changed);
        return changed;
      });
  }

  /**
   * The brews deleted with a bean, and in one save with them copies of the
   * brews that keep their other beans: the brews in memory stay as they are
   * when the save fails.
   */
  private brewsAfterBeanDeleted(
    _owner: 'bean' | 'greenBean',
    _uuid: string,
    _stored: { beans: StoredEntry[]; brews: StoredEntry[] },
  ): Change[1] {
    const { deleteBrews, rewriteBrews } = brewsAfterBeanDeleted(
      _owner,
      _uuid,
      _stored,
    );
    if (rewriteBrews.length === 0) {
      return { remove: deleteBrews };
    }
    const update = rewriteBrews.map(({ uuid, beans }) => {
      const changed = new Brew();
      changed.initializeByObject(this.uiBrewStorage.getByUUID(uuid));
      changed.bean = beans.bean;
      changed.grind_weight = beans.grind_weight;
      changed.bean_weight_in = beans.bean_weight_in;
      if (beans.bean_parts) {
        changed.bean_parts = beans.bean_parts;
      } else {
        delete changed.bean_parts;
      }
      return changed;
    });
    return { update, remove: deleteBrews };
  }

  private async delete(
    _storage: StorageClass,
    _uuid: string,
  ): Promise<Deletion> {
    const shown = StorageClass.getMessagesShown();
    if (await this.remove(_storage, _uuid)) {
      return 'deleted';
    }
    return StorageClass.getMessagesShown() === shown ? 'failed' : 'reported';
  }

  /** Resolves whether all of it is gone. */
  private async remove(
    _storage: StorageClass,
    _uuid: string,
  ): Promise<boolean> {
    try {
      if (!_storage.getByUUID(_uuid)) {
        return false;
      }
      const changes = (): Change[] => [
        ...this.dependents(_storage, _uuid),
        [_storage, { remove: [_uuid] }],
      ];
      // An empty list removes nothing but tells whether the collection
      // takes writes.
      for (const [storage] of changes()) {
        if (!(await storage.removeManyByUUID([]))) {
          return false;
        }
      }
      const note: PendingDeletion = {
        collection: _storage.DB_PATH,
        uuid: _uuid,
        started_at: Date.now(),
      };
      // Rejects when the note cannot be stored: nothing is deleted then.
      await this.uiStorage.set(PENDING_DELETION_STORAGE_KEY, note);
      try {
        // Looked up anew: what came to depend on the entry while the note
        // was written goes along.
        for (const [storage, change] of changes()) {
          const { remove, update, updateStored } = change;
          const saved = await (updateStored || (update && remove)
            ? storage.applyChanges(change).then((_result) => _result.saved)
            : remove
              ? storage.removeManyByUUID(remove)
              : storage.updateMany(update));
          if (!saved) {
            return false;
          }
        }
        return true;
      } finally {
        // Whatever the result: the user sees it and decides what is next.
        // Tried again, so a single failure does not leave the note behind.
        // A note left behind lets the next start delete the entry, also
        // when this command failed.
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            await this.uiStorage.remove(PENDING_DELETION_STORAGE_KEY);
            break;
          } catch (ex) {
            this.uiLog.error('DeleteCommands - note not removed', ex);
          }
        }
      }
    } catch (ex) {
      this.uiLog.error(
        `DeleteCommands - ${_storage.DB_PATH} - Unsuccessfully`,
        ex,
      );
      return false;
    }
  }
}

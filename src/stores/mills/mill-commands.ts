import { inject, Service } from '@angular/core';

import { Mill } from '../../classes/mill/mill';
import { StorageClass } from '../../classes/storageClass';
import { IGrindScale, IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIMillStorage } from '../../services/uiMillStorage';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { addedBurrs, keptBurrs, rebuiltBurrs, withScale } from './burr-rules';
import { mergeChanges, splitChanges } from './merge-rules';
import { MillStore, toLegacyMill } from './mill.store';

/** A grinder picked to become burrs of another, with the name of the burrs. */
export interface MergePick {
  readonly uuid: string;
  readonly name: string;
}

/** Names for new burrs: theirs, and that of the burrs so far ("Original"). */
export interface BurrNames {
  readonly name: string;
  readonly baseName: string;
}

/**
 * The writes of the grinder area. Each resolves whether it was saved; when
 * not, the stored grinder is as it was. Asking, toasts and tracking stay
 * with the caller. Deleting goes through `DeleteCommands`, as it takes the
 * brews along.
 */
@Service()
export class MillCommands {
  private readonly mills = inject(MillStore);
  private readonly brews = inject(UIBrewStorage);
  private readonly millStorage = inject(UIMillStorage);

  /** The storage gives the new grinder its uuid and time. */
  public async add(mill: IMill): Promise<boolean> {
    return (await this.mills.add(mill)) !== undefined;
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage. Stored burrs the form left out stay.
   */
  public edit(mill: IMill): Promise<boolean> {
    const fields: Partial<IMill> = JSON.parse(JSON.stringify(mill)) as IMill;
    delete fields.config;
    return this.mills.update(mill.config.uuid, (stored) => {
      const burrs = keptBurrs(stored.burrs, fields.burrs);
      Object.assign(stored, fields);
      if (burrs) {
        stored.burrs = burrs;
      }
    });
  }

  /**
   * Adds burrs with the scale and speed of the grinder; resolves their uuid,
   * undefined when nothing was saved. The first burrs of a grinder without
   * brews become its base burrs and have its uuid.
   */
  public async addBurr(
    millUuid: string,
    names: BurrNames,
  ): Promise<string | undefined> {
    const uuid = crypto.randomUUID();
    let added: string | undefined;
    const saved = await this.mills.update(millUuid, (mill) => {
      mill.burrs = addedBurrs(mill, {
        ...names,
        uuid,
        now: StorageClass.getUnixTimestamp(),
        hasBrews: this.hasBrews(millUuid),
      });
      added = mill.burrs[mill.burrs.length - 1].config.uuid;
    });
    return saved ? added : undefined;
  }

  public archiveBurr(
    millUuid: string,
    burrUuid: string,
    archived: boolean,
  ): Promise<boolean> {
    return this.changeBurr(millUuid, burrUuid, (burr) => {
      burr.archived = archived;
    });
  }

  /** "Installed now": new brews get these burrs from now on. */
  public installBurr(millUuid: string, burrUuid: string): Promise<boolean> {
    return this.changeBurr(millUuid, burrUuid, (burr) => {
      burr.installed_at = StorageClass.getUnixTimestamp();
    });
  }

  /**
   * "Rebuilt?" answered yes: new burrs with `scale`, the old brews keep the
   * scale they were made with. Resolves the uuid of the new burrs.
   */
  public async rebuild(
    millUuid: string,
    burrUuid: string | undefined,
    scale: IGrindScale,
    names: BurrNames,
  ): Promise<string | undefined> {
    const uuid = crypto.randomUUID();
    const saved = await this.mills.update(millUuid, (mill) => {
      mill.burrs = rebuiltBurrs(mill, burrUuid, scale, {
        ...names,
        uuid,
        now: StorageClass.getUnixTimestamp(),
      });
    });
    return saved ? uuid : undefined;
  }

  /** "Rebuilt?" answered no: the scale was wrong, also for old brews. */
  public correctScale(
    millUuid: string,
    burrUuid: string | undefined,
    scale: IGrindScale,
  ): Promise<boolean> {
    return this.mills.update(millUuid, (mill) => {
      Object.assign(mill, withScale(mill, burrUuid, scale));
    });
  }

  /**
   * `picks` become burrs of the current grinder `targetUuid`, their brews
   * move to it with their burrs set (in one save), then they are archived.
   * The target gets base burrs named `baseName` when it has none. Each step
   * leaves the data whole: when the brews are not saved, the target gets
   * its burrs from before back. Resolves `moved` when only archiving the
   * picks failed: the brews are with the target then, and merging again
   * finishes it.
   */
  public async merge(
    targetUuid: string,
    picks: readonly MergePick[],
    baseName: string,
  ): Promise<'merged' | 'moved' | 'unchanged'> {
    const mills = this.mills.entries();
    const target = mills.find(
      (mill) => mill.config.uuid === targetUuid && mill.finished === false,
    );
    const sources = picks.map((pick) => ({
      mill: mills.find(
        (mill) => mill.config.uuid === pick.uuid && pick.uuid !== targetUuid,
      ),
      name: pick.name,
    }));
    if (!target || sources.length === 0 || sources.some((one) => !one.mill)) {
      return 'unchanged';
    }
    const changes = mergeChanges(
      target,
      sources,
      baseName,
      this.brews.getRawEntries(),
    );
    if (!(await this.mills.replace(() => [changes.target]))) {
      return 'unchanged';
    }
    if (
      !(await this.brews.applyChanges({ updateStored: changes.brews })).saved
    ) {
      await this.restore(target);
      return 'unchanged';
    }
    return (await this.mills.replace(() => changes.sources))
      ? 'merged'
      : 'moved';
  }

  /**
   * Splits burrs `burrUuid` off grinder `targetUuid`: their brews go back to
   * the archived grinder with that uuid, which is brought back, or to a new
   * grinder made from the burrs; then the burrs are archived. Resolves the
   * name of the grinder the brews went to, undefined when it did not end:
   * when the brews are not saved, the grinder is as it was; when only
   * archiving the burrs failed, the brews are back and splitting again
   * finishes it.
   */
  public async split(
    targetUuid: string,
    burrUuid: string,
  ): Promise<string | undefined> {
    const mills = this.mills.entries();
    const target = mills.find((mill) => mill.config.uuid === targetUuid);
    const changes = target
      ? splitChanges(target, burrUuid, mills, this.brews.getRawEntries(), () =>
          toPlainData<IMill>(new Mill()),
        )
      : undefined;
    if (!changes) {
      return undefined;
    }
    const before = mills.find((mill) => mill.config.uuid === burrUuid);
    const placed = changes.isNew
      ? (
          await this.millStorage.addAndConfirm(toLegacyMill(changes.mill), {
            uuid: burrUuid,
            unix_timestamp: changes.mill.config.unix_timestamp,
          })
        ).saved
      : await this.mills.replace(() => [changes.mill]);
    if (!placed) {
      return undefined;
    }
    if (
      !(await this.brews.applyChanges({ updateStored: changes.brews })).saved
    ) {
      if (before) {
        await this.restore(before);
      } else {
        await this.mills.remove(burrUuid);
      }
      return undefined;
    }
    return (await this.mills.replace(() => [changes.target]))
      ? changes.mill.name
      : undefined;
  }

  public archive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, true);
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, false);
  }

  private setFinished(uuid: string, finished: boolean): Promise<boolean> {
    return this.mills.update(uuid, (mill) => {
      mill.finished = finished;
    });
  }

  private changeBurr(
    millUuid: string,
    burrUuid: string,
    change: (burr: IMillBurr) => void,
  ): Promise<boolean> {
    const known = this.mills
      .entries()
      .find((mill) => mill.config.uuid === millUuid)
      ?.burrs?.some((burr) => burr?.config?.uuid === burrUuid);
    if (!known) {
      return Promise.resolve(false);
    }
    return this.mills.update(millUuid, (mill) => {
      const burr = mill.burrs.find((one) => one?.config?.uuid === burrUuid);
      change(burr);
    });
  }

  /** Puts a grinder back as it was read before a write. */
  private restore(mill: DeepReadonly<IMill>): Promise<boolean> {
    return this.mills.replace(() => [structuredClone(mill) as IMill]);
  }

  private hasBrews(millUuid: string): boolean {
    return this.brews
      .getRawEntries()
      .some(
        (brew) => isStoredObject(brew) && field(brew, 'mill', '') === millUuid,
      );
  }
}

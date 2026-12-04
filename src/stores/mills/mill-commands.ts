import { inject, Service } from '@angular/core';

import { StorageClass } from '../../classes/storageClass';
import { IGrindScale, IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { addedBurrs, keptBurrs, rebuiltBurrs, withScale } from './burr-rules';
import { MillStore } from './mill.store';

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

  private hasBrews(millUuid: string): boolean {
    return this.brews
      .getRawEntries()
      .some(
        (brew) => isStoredObject(brew) && field(brew, 'mill', '') === millUuid,
      );
  }
}

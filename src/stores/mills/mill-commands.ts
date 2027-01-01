import { inject, Service } from '@angular/core';

import { Mill } from '../../classes/mill/mill';
import { IConnectedMillDevice } from '../../interfaces/mill/iConnectedMillDevice';
import { IMill } from '../../interfaces/mill/iMill';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIMillStorage } from '../../services/uiMillStorage';
import { finishedAs } from '../core/collection-store';
import { DeepReadonly, jsonCopy, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';
import {
  activeBurrs,
  installedBurr,
  keptBurrs,
  NewBurr,
  withInstalled,
} from './burr-rules';
import {
  FoundGrinder,
  isGrinderOf,
  linkedGrinder,
  ownerOf,
  storedGrinder,
  withoutGrinder,
} from './grinder-link-rules';
import { mergeChanges, splitChanges } from './merge-rules';
import { withoutTakenModel, withTakenModel } from './mill-form-rules';
import { MillStore, toLegacyMill } from './mill.store';

/** A grinder picked to become burrs of another, with the name of the burrs. */
export interface MergePick {
  readonly uuid: string;
  readonly name: string;
}

/** What splitting burrs off led to. */
export interface SplitResult {
  /** Name of the grinder the brews went to. */
  readonly name: string;
  /** Name of the burrs installed since then, when those before went. */
  readonly installed?: string;
  /** No brew went along: the burrs had none. */
  readonly withoutBrews?: true;
}

function unixNow(): number {
  return Math.floor(Date.now() / 1000);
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
  private readonly hub = inject(StoreHub);

  /**
   * A new grinder from the fields of the form; the storage gives it its
   * uuid, which is resolved, and its time. Undefined where it was not saved.
   */
  public add(
    fields: Partial<Omit<IMill, 'config'>>,
  ): Promise<string | undefined> {
    return this.mills.add(Object.assign(new Mill(), fields));
  }

  /**
   * Writes the fields the form changed onto the grinder as it is stored now,
   * so a change made elsewhere since the form opened stays. The change info
   * stays the stored one and is counted up by the storage. Stored burrs the
   * form left out stay.
   */
  public edit(uuid: string, fields: Partial<IMill>): Promise<boolean> {
    const changed = jsonCopy(fields);
    delete changed.config;
    return this.mills.update(uuid, (stored) => {
      const burrs = keptBurrs(stored.burrs, changed.burrs);
      Object.assign(stored, changed);
      if (burrs) {
        stored.burrs = burrs;
      }
    });
  }

  /** Installs active burrs of a grinder; the brews stay as they are. */
  public async installBurr(uuid: string, burrUuid: string): Promise<boolean> {
    const mill = this.mills.entries().find((one) => one.config.uuid === uuid);
    if (
      !mill ||
      !activeBurrs(mill).some((burr) => burr.config.uuid === burrUuid)
    ) {
      return false;
    }
    return this.mills.update(uuid, (stored) => {
      stored.burrs = withInstalled(stored.burrs, burrUuid, unixNow());
    });
  }

  /**
   * `device` becomes the Bluetooth device of the grinder, with `model` also
   * the scale, speed and bean feed of that model, and `rebuilt`, the burrs it
   * got with another scale. Every other grinder that
   * has the device loses it in the same save, archived ones too.
   */
  public connectGrinder(
    uuid: string,
    device: FoundGrinder,
    model?: string,
    rebuilt?: NewBurr,
  ): Promise<boolean> {
    const identity = { id: device.bluetoothId, name: device.bluetoothName };
    return this.changeMill(uuid, (mill, mills) => {
      const known = isGrinderOf(mill, identity)
        ? mill
        : ownerOf(mills, identity, uuid);
      const connected = jsonCopy({
        ...(model === undefined ? mill : withTakenModel(mill, model, rebuilt)),
        connectedMillDevice: linkedGrinder(device, storedGrinder(known)),
      }) as IMill;
      if (!storedGrinder(connected)) {
        return undefined;
      }
      const before = mills.filter(
        (other) => other.config.uuid !== uuid && isGrinderOf(other, identity),
      );
      return [connected, ...before.map(withoutGrinder)];
    });
  }

  /** Changes what the user sets for the Bluetooth device of the grinder. */
  public changeGrinder(
    uuid: string,
    patch: Partial<Pick<IConnectedMillDevice, 'label' | 'stayConnected'>>,
  ): Promise<boolean> {
    return this.changeMill(uuid, (mill) => {
      const changed = jsonCopy(mill as IMill);
      if (!storedGrinder(changed)) {
        return undefined;
      }
      Object.assign(changed.connectedMillDevice, jsonCopy(patch));
      return [changed];
    });
  }

  /** Takes the Bluetooth device from the grinder; the rest of it stays. */
  public forgetGrinder(uuid: string): Promise<boolean> {
    return this.changeMill(uuid, (mill) => [withoutGrinder(mill)]);
  }

  /**
   * Undo of `forgetGrinder`: `device` comes back, unless the grinder has one
   * again or another grinder has got this one since.
   */
  public restoreGrinder(
    uuid: string,
    device: DeepReadonly<IConnectedMillDevice>,
  ): Promise<boolean> {
    const identity = { id: device.bluetoothId, name: device.bluetoothName };
    return this.changeMill(uuid, (mill, mills) =>
      storedGrinder(mill) || ownerOf(mills, identity, uuid)
        ? undefined
        : [
            {
              ...jsonCopy(mill as IMill),
              connectedMillDevice: jsonCopy(device),
            },
          ],
    );
  }

  /**
   * Undo of the model taken by `connectGrinder`: the fields that still are as
   * the model has them get what they were in `before`. The device stays.
   */
  public takeModelBack(
    uuid: string,
    before: DeepReadonly<IMill>,
    model: string,
    rebuilt?: NewBurr,
  ): Promise<boolean> {
    return this.changeMill(uuid, (mill) => [
      withoutTakenModel(mill, before, model, rebuilt),
    ]);
  }

  /**
   * `picks` become burrs of the current grinder `targetUuid`, their brews
   * move to it with their burrs set (in one save), then they are archived.
   * The target gets base burrs named `baseName` when it has none. Each step
   * leaves the data whole: when the brews are not saved, the target gets
   * its burrs from before back, and each grinder its Bluetooth device.
   * Resolves `moved` when only archiving the picks failed: the brews are with
   * the target then, and merging again finishes it.
   */
  public merge(
    targetUuid: string,
    picks: readonly MergePick[],
    baseName: string,
  ): Promise<'merged' | 'moved' | 'unchanged'> {
    return this.hub.write(async () => {
      const mills = this.mills.entries();
      const target = mills.find(
        (mill) => mill.config.uuid === targetUuid && mill.finished !== true,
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
        unixNow(),
      );
      if (
        !(await this.mills.replace(() => [changes.target, ...changes.released]))
      ) {
        return 'unchanged';
      }
      if (
        !(await this.brews.applyChanges({ updateStored: changes.brews })).saved
      ) {
        const released = changes.released.map((one) => one.config.uuid);
        await this.restore(
          target,
          ...mills.filter((mill) => released.includes(mill.config.uuid)),
        );
        return 'unchanged';
      }
      return (await this.mills.replace(() => changes.sources))
        ? 'merged'
        : 'moved';
    });
  }

  /**
   * Splits burrs `burrUuid` off grinder `targetUuid`: their brews go back to
   * the archived grinder with that uuid, which is brought back, or to a new
   * grinder made from the burrs; then the burrs are archived. Resolves
   * where the brews went, undefined when it did not end:
   * when the brews are not saved, the grinder is as it was; when only
   * archiving the burrs failed, the brews are back and splitting again
   * finishes it.
   */
  public split(
    targetUuid: string,
    burrUuid: string,
  ): Promise<SplitResult | undefined> {
    return this.hub.write(async () => {
      const mills = this.mills.entries();
      const target = mills.find((mill) => mill.config.uuid === targetUuid);
      const changes = target
        ? splitChanges(
            target,
            burrUuid,
            mills,
            this.brews.getRawEntries(),
            () => toPlainData<IMill>(new Mill()),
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
      if (!(await this.mills.replace(() => [changes.target]))) {
        return undefined;
      }
      const installed = installedBurr(changes.target);
      return {
        name: changes.mill.name,
        ...(installed?.config.uuid !== installedBurr(target)?.config.uuid
          ? { installed: installed?.name }
          : {}),
        ...(changes.brews.length === 0 && { withoutBrews: true }),
      };
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.mills.update(uuid, finishedAs(true));
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.mills.update(uuid, finishedAs(false));
  }

  /**
   * Saves the grinders `build` makes of the one with this uuid and of all of
   * them, as they are then, with one save. Nothing is written and it resolves
   * false when it is not stored or `build` returns undefined.
   */
  private async changeMill(
    uuid: string,
    build: (
      mill: DeepReadonly<IMill>,
      mills: readonly DeepReadonly<IMill>[],
    ) => IMill[] | undefined,
  ): Promise<boolean> {
    const { saved } = await this.mills.change((mills) => {
      const mill = mills.find((one) => one.config.uuid === uuid);
      const update = mill && build(mill, mills);
      return update && { update };
    });
    return saved;
  }

  /** Puts grinders back as they were read before a write. */
  private restore(...mills: DeepReadonly<IMill>[]): Promise<boolean> {
    return this.mills.replace(() => structuredClone(mills) as IMill[]);
  }
}

import { inject, Service } from '@angular/core';

import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UILog } from '../../services/uiLog';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import {
  brewsWithoutTool,
  preparationsShowingTds,
  withWaterRecorded,
} from './preparation-rules';
import { PreparationStore } from './preparation.store';

/** What the custom parameters dialog of a method changes. */
const CUSTOM_PARAMETER_FIELDS = [
  'use_custom_parameters',
  'manage_parameters',
  'default_last_coffee_parameters',
  'brew_order',
  'visible_list_view_parameters',
  'repeat_coffee_parameters',
] as const satisfies readonly (keyof IPreparation)[];

/**
 * The writes of the preparation area. Each resolves whether it was saved;
 * when not, the stored method is as it was. Asking, toasts and tracking stay
 * with the caller. Deleting goes through `DeleteCommands`, as it takes the
 * brews along.
 */
@Service()
export class PreparationCommands {
  private readonly preparations = inject(PreparationStore);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiLog = inject(UILog);

  /**
   * The storage gives the new method its uuid and time. Resolves the uuid,
   * or undefined when it was not saved: adding a machine goes on with
   * connecting it.
   */
  public add(preparation: IPreparation): Promise<string | undefined> {
    return this.preparations.add(preparation);
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage.
   */
  public edit(preparation: IPreparation): Promise<boolean> {
    const fields: Partial<IPreparation> = JSON.parse(
      JSON.stringify(preparation),
    ) as IPreparation;
    delete fields.config;
    return this.preparations.update(preparation.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  /**
   * Stores the custom parameters of the method, without anything else the
   * caller holds of it.
   */
  public saveCustomParameters(
    preparation: Readonly<IPreparation>,
  ): Promise<boolean> {
    const fields = JSON.parse(
      JSON.stringify(
        Object.fromEntries(
          CUSTOM_PARAMETER_FIELDS.map((key) => [key, preparation[key]]),
        ),
      ),
    ) as Partial<IPreparation>;
    return this.preparations.update(preparation.config.uuid, (stored) => {
      Object.assign(stored, fields);
    });
  }

  /**
   * Stores the connected device that `change` makes of a copy of the stored
   * one, in turn with the other writes: two quick changes of the machine page both
   * stay, as each starts from what the one before saved.
   */
  public saveConnectedDevice(
    uuid: string,
    change: (
      device: IConnectedPreparationDevice,
    ) => IConnectedPreparationDevice,
  ): Promise<boolean> {
    return this.preparations.update(uuid, (stored) => {
      stored.connectedPreparationDevice = JSON.parse(
        JSON.stringify(change(stored.connectedPreparationDevice)),
      ) as IConnectedPreparationDevice;
    });
  }

  /**
   * Lets every method record the water of its brews, with one save. Resolves
   * whether it was saved; when not, no method changed.
   */
  public recordWater(): Promise<boolean> {
    return this.preparations.replace(withWaterRecorded);
  }

  /**
   * Shows the TDS parameter in every method, with one save; true without a
   * write when all show it. When not saved, every method is as it was.
   */
  public async showTdsEverywhere(): Promise<boolean> {
    try {
      return await this.preparations.replace(preparationsShowingTds);
    } catch (ex) {
      this.uiLog.error('Preparation - Show TDS - Unsuccessfully', ex);
      return false;
    }
  }

  public archive(uuid: string): Promise<boolean> {
    return this.preparations.update(uuid, (preparation) => {
      preparation.finished = true;
    });
  }

  /** Brings an archived method back into the current ones. */
  public unarchive(uuid: string): Promise<boolean> {
    return this.preparations.update(uuid, (preparation) => {
      preparation.finished = false;
    });
  }

  /**
   * Stores the tool in the method as it is stored, without what the form
   * changed: replaces the tool with its uuid, or adds it when the method
   * does not have it yet, as a tool added in the form and not saved yet.
   */
  public saveTool(
    preparationUuid: string,
    tool: Readonly<IPreparationTool>,
  ): Promise<boolean> {
    const copy = JSON.parse(JSON.stringify(tool)) as IPreparationTool;
    return this.preparations.update(preparationUuid, (preparation) => {
      const index = preparation.tools.findIndex(
        (stored) => stored.config.uuid === copy.config.uuid,
      );
      if (index < 0) {
        preparation.tools.push(copy);
      } else {
        preparation.tools[index] = copy;
      }
    });
  }

  /**
   * Takes the tool out of the brews of the method with one save, then out of
   * the method. Resolves whether both are saved; true without a write when
   * the stored method does not have the tool. Nothing changes when the
   * methods take no writes or the brews could not be saved; only when the
   * method could not be saved after them, it keeps the tool without brews.
   */
  public async deleteTool(
    preparationUuid: string,
    toolUuid: string,
  ): Promise<boolean> {
    try {
      // An empty list removes nothing but tells whether the methods take
      // writes, before the brews are changed.
      if (!(await this.uiPreparationStorage.removeManyByUUID([]))) {
        return false;
      }
      const stored = this.preparations
        .entries()
        .find((preparation) => preparation.config.uuid === preparationUuid);
      if (!stored) {
        return false;
      }
      if (!stored.tools.some((tool) => tool.config.uuid === toolUuid)) {
        return true;
      }
      const brews = brewsWithoutTool(
        this.uiBrewStorage.getRawEntries(),
        preparationUuid,
        toolUuid,
      );
      if (
        !(await this.uiBrewStorage.applyChanges({ updateStored: brews })).saved
      ) {
        return false;
      }
      return await this.preparations.update(preparationUuid, (preparation) => {
        preparation.tools = preparation.tools.filter(
          (tool) => tool.config.uuid !== toolUuid,
        );
      });
    } catch (ex) {
      this.uiLog.error('Preparation tool - Delete - Unsuccessfully', ex);
      return false;
    }
  }
}

import { inject, Service } from '@angular/core';

import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UILog } from '../../services/uiLog';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { BrewCardPatch } from '../brews/brew-card-rules';
import { withFields } from '../core/collection-store';
import { DeepReadonly, jsonCopy } from '../core/read-only';
import { Patch, withPatch } from '../settings/settings-rules';
import {
  brewsWithoutTool,
  preparationsShowingTds,
  RecordedField,
  withFieldRecorded,
} from './preparation-rules';
import { PreparationStore } from './preparation.store';

/** What the custom parameters dialog of a method changes. */
const CUSTOM_PARAMETER_FIELDS = [
  'use_custom_parameters',
  'manage_parameters',
  'default_last_coffee_parameters',
  'brew_order',
  'visible_list_view_parameters',
  'card_view',
  'repeat_coffee_parameters',
] as const satisfies readonly (keyof IPreparation)[];

type CustomParameterFields = Pick<
  IPreparation,
  (typeof CUSTOM_PARAMETER_FIELDS)[number]
>;

/**
 * A change of the own fields of a method: each set holds only the switches
 * that change. The views of the card come only whole, when the method takes
 * the fields of the template or gets its own back.
 */
export type CustomParametersPatch = Patch<
  Omit<CustomParameterFields, 'card_view'>
> & { card_view?: IPreparation['card_view'] };

/**
 * What a change comes to while its page takes the fields of the template for those of the
 * method: only this, should the method have its own by then.
 */
export interface OwnFieldsChange {
  readonly sets: CustomParametersPatch;
  readonly card?: BrewCardPatch;
}

/** Merges the switches that `patch` names; the views of the card come whole. */
function mergeSets(
  stored: IPreparation,
  { card_view, ...sets }: CustomParametersPatch,
): void {
  const merged = withPatch(stored as DeepReadonly<CustomParameterFields>, sets);
  for (const key of Object.keys(sets) as (keyof typeof sets)[]) {
    Object.assign(stored, { [key]: merged[key] });
  }
  if (card_view !== undefined) {
    stored.card_view = card_view;
  }
}

function mergeCardView(stored: IPreparation, patch: BrewCardPatch): void {
  const merged = withPatch(
    {
      visible_list_view_parameters: stored.visible_list_view_parameters,
      card_view: stored.card_view ?? {},
    },
    patch,
  );
  Object.assign(stored, merged);
}

/** Makes the connected device to store of a copy of the stored one. */
export type DeviceChange = (
  device: IConnectedPreparationDevice,
) => IConnectedPreparationDevice;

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
    return this.preparations.update(
      preparation.config.uuid,
      withFields<IPreparation>(preparation),
    );
  }

  /**
   * Stores a change of the custom parameters of the method into what is
   * stored then: only the switches it names change, so a change made
   * elsewhere in between, as of the views of the card, stays. A `patch` with all
   * fields of the template comes with `ifOwn`, the change alone: a method that got
   * its own fields elsewhere in between keeps them.
   */
  public saveCustomParameters(
    uuid: string,
    patch: CustomParametersPatch,
    ifOwn?: OwnFieldsChange,
  ): Promise<boolean> {
    const all = jsonCopy(patch);
    const change = ifOwn && jsonCopy(ifOwn);
    return this.preparations.update(uuid, (stored) => {
      if (!change || !stored.use_custom_parameters) {
        mergeSets(stored, all);
        return;
      }
      mergeSets(stored, change.sets);
      if (change.card) {
        mergeCardView(stored, change.card);
      }
    });
  }

  /**
   * Stores a change of the views of the card of the method into what is
   * stored then, so a change made elsewhere in between stays.
   */
  public saveCardView(uuid: string, patch: BrewCardPatch): Promise<boolean> {
    const copy = jsonCopy(patch);
    return this.preparations.update(uuid, (stored) =>
      mergeCardView(stored, copy),
    );
  }

  /**
   * Stores the connected device that `change` makes of a copy of the stored
   * one, in turn with the other writes: two quick changes of the machine page both
   * stay, as each starts from what the one before saved.
   */
  public saveConnectedDevice(
    uuid: string,
    change: DeviceChange,
  ): Promise<boolean> {
    return this.preparations.update(uuid, (stored) => {
      stored.connectedPreparationDevice = jsonCopy(
        change(stored.connectedPreparationDevice),
      );
    });
  }

  /**
   * Lets every method record the field of its brews, with one save. Resolves
   * whether it was saved; when not, no method changed.
   */
  public recordField(field: RecordedField): Promise<boolean> {
    return this.preparations.replace((preparations) =>
      withFieldRecorded(preparations, field),
    );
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
   * Stores the tools in the method as it is stored, without what the form
   * changed, with one save: replaces each tool with its uuid, or adds it when
   * the method does not have it yet, as a tool added in the form and not
   * saved yet.
   */
  public saveTool(
    preparationUuid: string,
    ...tools: Readonly<IPreparationTool>[]
  ): Promise<boolean> {
    const copies = jsonCopy(tools as IPreparationTool[]);
    return this.preparations.update(preparationUuid, (preparation) => {
      for (const copy of copies) {
        const index = preparation.tools.findIndex(
          (stored) => stored.config.uuid === copy.config.uuid,
        );
        if (index < 0) {
          preparation.tools.push(copy);
        } else {
          preparation.tools[index] = copy;
        }
      }
    });
  }

  /**
   * Stores the order of the tools as `uuids` lists them, and nothing else:
   * the tools are the ones stored then, so one deleted since the order was
   * opened stays deleted. One it does not list comes first.
   */
  public sortTools(
    preparationUuid: string,
    uuids: readonly string[],
  ): Promise<boolean> {
    const place = (tool: IPreparationTool) => uuids.indexOf(tool.config.uuid);
    return this.preparations.update(preparationUuid, (preparation) => {
      preparation.tools.sort((a, b) => place(a) - place(b));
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

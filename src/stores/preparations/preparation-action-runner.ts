import { inject, Service } from '@angular/core';

import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { IPreparationTool } from '../../interfaces/preparation/iPreparationTool';
import { DeepReadonly } from '../core/read-only';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, deleteWithUndo, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
  SPINNER,
} from '../equipment-action-runner';
import { PreparationCommands } from './preparation-commands';

/** A method as its actions name it. */
export type PreparationRef = EquipmentRef;

type Tool = DeepReadonly<IPreparationTool>;

/**
 * Archiving, bringing back and deleting a method from its card, menu or
 * detail (`EquipmentActionRunner`), and an accessory from its page, each with
 * Undo. Every deletion is backed up first, also of one without brews. Opens
 * no screen: the sheet before deleting one with brews is asked through `ask`,
 * which the page passes.
 */
@Service()
export class PreparationActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(PreparationCommands);
  private readonly deletes = inject(DeleteCommands);

  protected readonly tracking = PREPARATION_TRACKING;
  protected readonly undoTexts = {
    archived: 'PREPARATION_ARCHIVED_UNDO',
    unarchived: 'PREPARATION_UNARCHIVED_UNDO',
    deleted: 'PREPARATION_DELETED_UNDO',
  };

  /** The brew filters may name the method or accessory. */
  protected forget(): Promise<boolean> {
    return this.settings.resetFilters();
  }

  /**
   * Deletes the method once Undo is gone, after a backup of all data. Without
   * brews it asks the plain question first, with brews `ask`
   * (`deleteWithUndo`), which may archive instead. `hidden` is called once
   * the method has left the lists.
   */
  public delete(
    preparation: PreparationRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(preparation, {
      brews: () => this.deletes.brewCount('preparation', preparation.uuid),
      ask,
      run: () => this.deletes.deletePreparation(preparation.uuid),
      hidden,
      backupAlways: true,
    });
  }

  /** Archives an accessory of the method or brings it back, with Undo. */
  public async archiveTool(
    preparation: string,
    tool: Tool,
    archived: boolean,
  ): Promise<boolean> {
    const save = (to: boolean) => () =>
      this.commands.saveTool(preparation, {
        ...(structuredClone(tool) as IPreparationTool),
        archived: to,
      });
    if (!(await this.stored(save(archived)))) {
      return false;
    }
    void this.offerUndo(
      archived
        ? 'PREPARATION_TOOL_ARCHIVED_UNDO'
        : 'PREPARATION_TOOL_UNARCHIVED_UNDO',
      { uuid: tool.config.uuid, name: tool.name },
      save(!archived),
    );
    return true;
  }

  /**
   * Takes an accessory out of the method and its brews once Undo is gone,
   * after a backup of all data. Without brews it asks the plain question
   * first, with brews (`brews` counts them as they are then) `ask`, which may
   * archive it instead.
   */
  public deleteTool(
    preparation: string,
    tool: Tool,
    brews: () => number,
    ask: (brews: number) => Promise<DeleteChoice>,
  ): Promise<UndoableDeletion> {
    const uuid = tool.config.uuid;
    const count = brews();
    return deleteWithUndo(this.undoUi, {
      dependents: count,
      name: tool.name,
      dependentsNow: brews,
      ask: () => ask(count),
      archiveInstead: async () => {
        await this.archiveTool(preparation, tool, true);
      },
      backup: () => this.backup.backupBeforeChange(),
      backupAlways: true,
      hide: (hide) => this.hide(uuid, hide),
      offerUndo: () =>
        this.toast.showUndoToast('PREPARATION_TOOL_DELETED_UNDO', {
          name: tool.name,
        }),
      // A failure has been told once here, so the flow adds none.
      run: async () =>
        (await this.stored(() => this.commands.deleteTool(preparation, uuid)))
          ? 'deleted'
          : 'reported',
      track: () =>
        this.analytics.trackEvent(
          PREPARATION_TRACKING.TITLE,
          PREPARATION_TRACKING.ACTIONS.TOOL_DELETED,
        ),
      afterDeleted: async () => {
        await this.forget();
      },
      spinner: SPINNER,
    });
  }
}

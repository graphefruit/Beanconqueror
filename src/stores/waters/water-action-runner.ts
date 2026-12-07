import { inject, Service } from '@angular/core';

import WATER_TRACKING from '../../data/tracking/waterTracking';
import { UIAnalytics } from '../../services/uiAnalytics';
import { BrewUsageStore } from '../brews/brew-usage.store';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { WaterCommands } from './water-commands';

/**
 * Archiving, restoring and deleting a water from its card, menu or detail,
 * each with Undo (`EquipmentActionRunner`). Deleting keeps the brews made
 * with the water, without it.
 */
@Service()
export class WaterActionRunner extends EquipmentActionRunner {
  private readonly commands = inject(WaterCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly usage = inject(BrewUsageStore);
  private readonly analytics = inject(UIAnalytics);

  protected readonly undoTexts = {
    archived: 'WATER_ARCHIVED_UNDO',
    unarchived: 'WATER_UNARCHIVED_UNDO',
    deleted: 'WATER_DELETED_UNDO',
  };

  protected archiveEntry(uuid: string): Promise<boolean> {
    return this.commands.archive(uuid);
  }

  protected unarchiveEntry(uuid: string): Promise<boolean> {
    return this.commands.unarchive(uuid);
  }

  protected trackArchive(): void {
    this.analytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.ARCHIVE,
    );
  }

  /**
   * Deletes the water once Undo is gone; with brews only after `ask` and a
   * backup of all data. `hidden` is called once the water has left the
   * lists, while Undo is offered.
   */
  public delete(
    water: EquipmentRef,
    ask: (brews: number) => Promise<DeleteChoice>,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    return this.remove(water, {
      brews: () => this.usage.byWater().get(water.uuid)?.brews ?? 0,
      ask,
      run: () => this.deletes.deleteWater(water.uuid),
      track: () =>
        this.analytics.trackEvent(
          WATER_TRACKING.TITLE,
          WATER_TRACKING.ACTIONS.DELETE,
        ),
      hidden,
    });
  }
}

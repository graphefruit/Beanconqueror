import { inject, Service } from '@angular/core';

import GREEN_BEAN_TRACKING from '../../data/tracking/greenBeanTracking';
import { BeanStore } from '../beans/bean.store';
import { DeleteCommands } from '../delete-commands';
import { DeleteChoice, UndoableDeletion } from '../delete-flow';
import {
  EquipmentActionRunner,
  EquipmentRef,
} from '../equipment-action-runner';
import { roastIndex } from '../roasts/roast-history-rules';
import { GreenBeanCommands } from './green-bean-commands';
import {
  GreenBeanDeleteCounts,
  greenBeanDeleteCounts,
  roastedFrom,
} from './green-bean-rules';

/**
 * Archiving, taking back and deleting a green bean, each with Undo
 * (`EquipmentActionRunner`). Deleting backs up all data first: with roasts
 * after the sheet that names what goes along, without them unasked.
 */
@Service()
export class GreenBeanActionRunner extends EquipmentActionRunner {
  protected readonly commands = inject(GreenBeanCommands);
  private readonly deletes = inject(DeleteCommands);
  private readonly beans = inject(BeanStore);

  protected readonly tracking = GREEN_BEAN_TRACKING;
  protected readonly undoTexts = {
    archived: 'GREEN_BEAN_ARCHIVED_UNDO',
    unarchived: 'GREEN_BEAN_UNARCHIVED_UNDO',
    deleted: 'GREEN_BEAN_DELETED_UNDO',
  };

  /** No filter names a green bean. */
  protected forget(): Promise<boolean> {
    return Promise.resolve(true);
  }

  /** What deleting the green bean now takes along, as the user sees it. */
  public deleteCounts(uuid: string): GreenBeanDeleteCounts {
    const roasts =
      roastIndex(roastedFrom(this.beans.entries(), uuid)).byGreenBean.get(
        uuid,
      ) ?? [];
    return greenBeanDeleteCounts(
      roasts,
      this.deletes.beanBrewCounts('greenBean', uuid),
    );
  }

  /**
   * Deletes the green bean once Undo is gone. With roasted beans only after
   * `ask`; `along` names them in the message with Undo. `hidden` is called
   * once the green bean has left the lists, while Undo is offered.
   */
  public delete(
    greenBean: EquipmentRef,
    ask: (counts: GreenBeanDeleteCounts) => Promise<DeleteChoice>,
    along: (counts: GreenBeanDeleteCounts) => string,
    hidden: () => void = () => undefined,
  ): Promise<UndoableDeletion> {
    const counts = this.deleteCounts(greenBean.uuid);
    // A roast or brew added while Undo is offered keeps the green bean.
    const dependents = (now: GreenBeanDeleteCounts) =>
      now.beans + now.brews + now.keptBrews;
    return this.remove(greenBean, {
      brews: () => dependents(this.deleteCounts(greenBean.uuid)),
      ask: () => ask(counts),
      run: () => this.deletes.deleteGreenBean(greenBean.uuid),
      hidden,
      backupAlways: true,
      unasked: true,
      undoParams: { along: along(counts) },
    });
  }
}

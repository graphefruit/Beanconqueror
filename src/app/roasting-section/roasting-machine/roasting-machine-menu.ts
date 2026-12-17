import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  listOutline,
  pencilOutline,
  trashOutline,
} from 'ionicons/icons';

import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../../components/ui/action-sheet/action-sheet.component';
import ROASTING_MACHINE_TRACKING from '../../../data/tracking/roastingMachineTracking';
import { ROASTING_MACHINE_ACTION } from '../../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { DeepReadonly } from '../../../stores/core/read-only';
import { machineMenu } from '../../../stores/roasting-machines/roasting-machine-action-rules';
import { RoastingMachineActionRunner } from '../../../stores/roasting-machines/roasting-machine-action-runner';
import { RoastingMachineWording } from './roasting-machine-wording';

type Machine = DeepReadonly<IRoastingMachine>;

/**
 * The menu "…" of a roasting machine, of its card and of its detail: shows
 * the entries of `machineMenu` in the sheet "More actions" and carries out
 * archiving and deleting; the page opens details and the form.
 */
@Service()
export class RoastingMachineMenu {
  private readonly runner = inject(RoastingMachineActionRunner);
  private readonly words = inject(RoastingMachineWording);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);

  public constructor() {
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      listOutline,
      pencilOutline,
      trashOutline,
    });
  }

  /**
   * Shows the sheet "More actions" of `machine`, under its name and roasts;
   * the role of the entry picked. `inDetail`: where the details show already.
   */
  public pick(machine: Machine, inDetail = false): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      ROASTING_MACHINE_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const roasts = this.words.count(
      this.words.stats(machine.config.uuid).count,
    );
    return ActionSheetComponent.pick(this.modalController, {
      id: 'roasting-machine-actions',
      title: this.words.name(machine),
      subtitle: [roasts],
      subtitleSaid: roasts,
      groups: signal(
        sheetGroupsOf(machineMenu(machine, inDetail), (count) =>
          this.words.number(count),
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out archiving, taking out of the archive and deleting. `gone` is
   * called once the machine has left the list it was in: archived, taken
   * out, or hidden while deleting it can be undone.
   */
  public async run(
    machine: Machine,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref = { uuid: machine.config.uuid, name: this.words.name(machine) };
    switch (role as ROASTING_MACHINE_ACTION | undefined) {
      case ROASTING_MACHINE_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case ROASTING_MACHINE_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case ROASTING_MACHINE_ACTION.DELETE:
        // Hidden as soon as Undo is offered; the focus moves on then.
        await this.runner.delete(
          ref,
          this.words.withoutMachine(this.words.stats(ref.uuid).count),
          gone,
        );
        break;
      default:
        break;
    }
  }
}

import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  gitMergeOutline,
  listOutline,
  pencilOutline,
  reorderThreeOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import { VESSEL_ACTION } from '../../enums/vessel/vesselActions';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import { vesselMenu } from '../../stores/vessels/vessel-action-rules';
import { VesselActionRunner } from '../../stores/vessels/vessel-action-runner';
import { vesselLists, vesselSubline } from '../../stores/vessels/vessel-rules';
import { VesselStore } from '../../stores/vessels/vessel.store';
import { VesselMergeComponent } from './vessel-merge/vessel-merge.component';
import { VesselWording } from './vessel-wording';

/** The list of vessels in the profile; its vessels and pages are below it. */
export const VESSELS_ROUTE = '/home/profile/vessels';

/**
 * The menu "…" of a vessel, of its card and of its detail: shows the entries
 * of `vesselMenu` in the sheet "More actions" and carries out the one picked.
 */
@Service()
export class VesselMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(VesselActionRunner);
  private readonly vessels = inject(VesselStore);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(UIToast);
  private readonly words = inject(VesselWording);

  public constructor() {
    // The icons of the sheet (vessel-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      gitMergeOutline,
      listOutline,
      pencilOutline,
      reorderThreeOutline,
      trashOutline,
    });
  }

  /** Whether vessels can be merged: two current ones are there. */
  private canMerge(): boolean {
    const hidden = this.runner.hidden();
    return (
      vesselLists(
        this.vessels.entries().filter((one) => !hidden.has(one.config.uuid)),
      ).open.length >= 2
    );
  }

  /**
   * Shows the sheet "More actions" of `vessel`, below its name "238 g ·
   * 312 brews"; the role of the entry picked. `inDetail`: opened where the
   * details show already.
   */
  public pick(
    vessel: DeepReadonly<IVessel>,
    inDetail = false,
  ): Promise<string | undefined> {
    const brews = this.brews(vessel.config.uuid);
    const language = this.translate.getCurrentLang() ?? 'en';
    return ActionSheetComponent.pick(this.modalController, {
      id: 'vessel-actions',
      title: this.words.label(vessel).name,
      subtitle: vesselSubline(
        vessel,
        brews,
        undefined,
        this.words.shownWords(),
      ),
      subtitleSaid: vesselSubline(
        vessel,
        brews,
        undefined,
        this.words.saidWords(),
      ).join(', '),
      groups: signal(
        sheetGroupsOf(
          vesselMenu(vessel, { brews, merge: this.canMerge(), inDetail }),
          (count) => numberText(count, language, { max: 0 }),
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out `role`. `gone` is called once the vessel has left the list
   * it was in: archived, restored, or hidden while deleting it can be
   * undone.
   */
  public async run(
    vessel: DeepReadonly<IVessel>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref = { uuid: vessel.config.uuid, name: vessel.name };
    switch (role as VESSEL_ACTION | undefined) {
      case VESSEL_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'vessel');
        break;
      case VESSEL_ACTION.MERGE:
        await this.merge(ref.uuid);
        break;
      case VESSEL_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case VESSEL_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case VESSEL_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (brews) => this.askDelete(vessel, brews),
          gone,
        );
        if (result === 'archived') {
          gone();
        }
        break;
      }
      default:
        break;
    }
  }

  /** "Merge vessels" with `target` kept; a toast says it was done. */
  public async merge(target: string): Promise<void> {
    const kept = await VesselMergeComponent.open(
      this.modalController,
      this.tabletLayout.tablet(),
      target,
      this.translate.instant('VESSEL.MERGE') as string,
    );
    const vessel = this.vessels
      .entries()
      .find((entry) => entry.config.uuid === kept);
    if (vessel) {
      void this.toast.showInfoToast(
        this.translate.instant('VESSEL.MERGE_DONE', {
          name: vessel.name,
        }) as string,
        false,
      );
    }
  }

  /**
   * "Delete “Carafe”?": its N brews are left without a vessel; archiving
   * keeps it with them, or the sheet is cancelled. A vessel in the archive
   * is not offered to be archived.
   */
  private askDelete(
    vessel: DeepReadonly<IVessel>,
    brews: number,
  ): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        brews,
        deletePlural: 'VESSEL.DELETE_SHEET_DELETE',
        titlePlural: 'VESSEL.DELETE_SHEET_TITLE',
        textPlural: vessel.finished
          ? 'VESSEL.DELETE_SHEET_TEXT_ARCHIVED'
          : 'VESSEL.DELETE_SHEET_TEXT',
        params: { name: vessel.name },
        cancel: true,
        archived: vessel.finished,
      },
    );
  }

  private brews(uuid: string): number {
    return this.usage.byVessel().get(uuid)?.brews ?? 0;
  }
}

import { inject, Service, signal } from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  cameraOutline,
  copyOutline,
  listOutline,
  pencilOutline,
  reorderThreeOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import WATER_TRACKING from '../../../data/tracking/waterTracking';
import { WATER_ACTION } from '../../../enums/water/waterActions';
import { IWater } from '../../../interfaces/water/iWater';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { DeleteChoice } from '../../../stores/delete-flow';
import { waterMenu } from '../../../stores/waters/water-action-rules';
import { WaterActionRunner } from '../../../stores/waters/water-action-runner';
import { WaterCommands } from '../../../stores/waters/water-commands';
import { WaterFormComponent } from './water-form/water-form.component';

/**
 * The menu "…" of a water, of its card and of its detail: shows the entries
 * of `waterMenu` in the sheet "More actions" and carries out the one picked.
 */
@Service()
export class WaterMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(WaterActionRunner);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);
  private readonly commands = inject(WaterCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiLog = inject(UILog);

  public constructor() {
    // The icons of the sheet (water-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      cameraOutline,
      copyOutline,
      listOutline,
      pencilOutline,
      reorderThreeOutline,
      trashOutline,
    });
  }

  /**
   * Shows the sheet "More actions" of `water`; the role of the entry picked.
   * `inDetail`: opened where the details show already.
   */
  public pick(
    water: DeepReadonly<IWater>,
    inDetail = false,
  ): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const brews = this.usage.byWater().get(water.config.uuid)?.brews ?? 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    return ActionSheetComponent.pick(this.modalController, {
      id: 'water-actions',
      title: water.name,
      groups: signal(
        sheetGroupsOf(waterMenu(water, { brews, inDetail }), (count) =>
          numberText(count, language, { max: 0 }),
        ),
      ),
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out `role`. `gone` is called once the water has left the list it
   * was in: archived, restored, or hidden while deleting it can be undone.
   */
  public async run(
    water: DeepReadonly<IWater>,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref = { uuid: water.config.uuid, name: water.name };
    switch (role as WATER_ACTION | undefined) {
      case WATER_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'water');
        break;
      case WATER_ACTION.PHOTO_CHANGE:
        await this.addPhoto(water);
        break;
      case WATER_ACTION.DUPLICATE:
        await WaterFormComponent.open(this.modalController, { copyOf: water });
        break;
      case WATER_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case WATER_ACTION.UNARCHIVE:
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case WATER_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (brews) => this.askDelete(water.name, brews),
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

  /**
   * Takes or chooses a photo and stores it at once as the cover photo of
   * `water`, without its form (V5-12); whether it was stored. The files of
   * photos that could not be stored are deleted again.
   */
  public async addPhoto(water: DeepReadonly<IWater>): Promise<boolean> {
    const paths = await this.uiImage.pickPhotos();
    if (paths.length === 0) {
      return false;
    }
    const saved = await storedOrReported(this.uiAlert, () =>
      this.commands.addPhotos(water.config.uuid, paths),
    );
    if (saved) {
      return true;
    }
    for (const path of paths) {
      try {
        await this.uiFileHelper.deleteInternalFile(path);
      } catch (error) {
        // No water refers to it; a file that is left over does no harm.
        this.uiLog.warn('Photo not stored could not be deleted', error);
      }
    }
    return false;
  }

  /** "Delete “Tap”?" (V4 B2): its N brews keep their values without it. */
  private askDelete(name: string, brews: number): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        brews,
        deletePlural: 'WATER_DELETE_SHEET_DELETE',
        titlePlural: 'WATER_DELETE_SHEET_TITLE',
        textPlural: 'WATER_DELETE_SHEET_TEXT',
        params: { name },
      },
    );
  }
}

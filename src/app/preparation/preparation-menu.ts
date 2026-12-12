import { computed, inject, Service, signal } from '@angular/core';

import { ModalController, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  cafeOutline,
  copyOutline,
  flashOutline,
  imagesOutline,
  linkOutline,
  listOutline,
  optionsOutline,
  pencilOutline,
  powerOutline,
  reorderThreeOutline,
  settingsOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../services/machine-link.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIImage } from '../../services/uiImage';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import {
  preparationMenu,
  PreparationRole,
} from '../../stores/preparations/preparation-action-rules';
import {
  PreparationActionRunner,
  PreparationRef,
} from '../../stores/preparations/preparation-action-runner';
import {
  MachinePower,
  machinePowerMenu,
  switchesMachinePower,
} from '../../stores/preparations/preparation-device-rules';
import { toLegacyPreparation } from '../../stores/preparations/preparation.store';
import { BARISTA_MODE } from '../../stores/profile-hub-rules';
import {
  preparationDetailLink,
  preparationMachineLink,
} from './preparation-detail-page/preparation-detail-link';

type PreparationEntry = DeepReadonly<IPreparation>;

/** What the user is told after switching the machine: done, failed. */
const MACHINE_SWITCH_TOASTS = {
  on: [
    'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURN_ON_FAILED_NETWORK',
  ],
  off: [
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURN_OFF_FAILED_NETWORK',
  ],
} as const;

/**
 * The sheet "More actions" of a method, of its card and of its detail: the
 * entries of `preparationMenu`, and the one picked carried out. A machine
 * that can be switched is asked for its state when the sheet opens, at most
 * five seconds; what it answered is kept for its card (`powers`).
 */
@Service()
export class PreparationMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(PreparationActionRunner);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiImage = inject(UIImage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiToast = inject(UIToast);
  private readonly machineLink = inject(MachineLink);
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);

  private readonly learned = signal<ReadonlyMap<string, MachinePower>>(
    new Map(),
  );
  /** What each machine answered when its menu was opened last. */
  public readonly powers = this.learned.asReadonly();

  public constructor() {
    // The icons of the sheet (preparation-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      cafeOutline,
      copyOutline,
      flashOutline,
      imagesOutline,
      linkOutline,
      listOutline,
      optionsOutline,
      pencilOutline,
      powerOutline,
      reorderThreeOutline,
      settingsOutline,
      trashOutline,
    });
  }

  /**
   * Shows the sheet "More actions" of `preparation`; the role of the entry
   * picked. `inDetail`: opened where the details show already.
   */
  public async pick(
    preparation: PreparationEntry,
    inDetail = false,
  ): Promise<string | undefined> {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const uuid = preparation.config.uuid;
    const brews = this.usage.byPreparation().get(uuid)?.brews ?? 0;
    const switchable =
      !preparation.finished &&
      switchesMachinePower(preparation.connectedPreparationDevice);
    const power = signal<MachinePower>('checking');
    if (switchable) {
      void this.readPower(preparation).then((answer) => power.set(answer));
    }
    const language = this.translate.getCurrentLang() ?? 'en';
    // The state of a machine that is asked heads the group that switches it.
    const groups = computed(() =>
      sheetGroupsOf(
        preparationMenu(preparation, { brews, power: power(), inDetail }),
        (count) => numberText(count, language, { max: 0 }),
      ).map((group, index) =>
        index === 1 && switchable
          ? { ...group, status: machinePowerMenu(power()).status }
          : group,
      ),
    );
    return ActionSheetComponent.pick(this.modalController, {
      id: 'preparation-actions',
      title: preparation.name,
      groups,
      tablet: this.tabletLayout.tablet(),
    });
  }

  /**
   * Carries out `role`. `gone` is called once the method has left the list
   * it was in: archived, restored, or hidden while its deletion can be undone.
   * Resolves whether the machine was switched, so its state is asked again.
   */
  public async run(
    preparation: PreparationEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<boolean> {
    const ref: PreparationRef = {
      uuid: preparation.config.uuid,
      name: preparation.name,
    };
    if (await this.open(preparation, role as PreparationRole | undefined)) {
      return false;
    }
    switch (role as PreparationRole | undefined) {
      case PREPARATION_ACTION.TURN_MACHINE_ON:
        await this.switchPower(preparation, 'on');
        return true;
      case PREPARATION_ACTION.TURN_MACHINE_OFF:
        await this.switchPower(preparation, 'off');
        return true;
      case PREPARATION_ACTION.ARCHIVE:
        if (await this.runner.archive(ref)) {
          gone();
        }
        break;
      case 'UNARCHIVE':
        if (await this.runner.unarchive(ref)) {
          gone();
        }
        break;
      case PREPARATION_ACTION.DELETE: {
        // The card is hidden as soon as Undo is offered, and the focus moves
        // on then, not once the deletion is done.
        const result = await this.runner.delete(
          ref,
          (count) => this.askDelete(count, preparation.finished),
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
    return false;
  }

  /** Opens what `role` names; whether it named something to open. */
  private async open(
    preparation: PreparationEntry,
    role: PreparationRole | undefined,
  ): Promise<boolean> {
    switch (role) {
      case PREPARATION_ACTION.EDIT:
        await this.uiPreparationHelper.editPreparation(preparation);
        return true;
      case PREPARATION_ACTION.DETAIL:
        await this.navController.navigateForward(
          preparationDetailLink(preparation.config.uuid),
        );
        return true;
      case PREPARATION_ACTION.REPEAT:
        this.uiAnalytics.trackEvent(
          PREPARATION_TRACKING.TITLE,
          PREPARATION_TRACKING.ACTIONS.REPEAT,
        );
        await this.uiPreparationHelper.duplicatePreparation(preparation);
        return true;
      case PREPARATION_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(
          preparation.config.uuid,
          'preparation',
        );
        return true;
      case 'BREW':
        await this.uiBrewHelper.addBrewWithPreparation(
          toLegacyPreparation(preparation),
        );
        return true;
      case PREPARATION_ACTION.CUSTOM_PARAMETERS:
        await this.uiPreparationHelper.editCustomParameters(preparation);
        return true;
      case PREPARATION_ACTION.PHOTO_GALLERY:
        this.uiAnalytics.trackEvent(
          PREPARATION_TRACKING.TITLE,
          PREPARATION_TRACKING.ACTIONS.PHOTO_VIEW,
        );
        await this.uiImage.viewPhotos(toLegacyPreparation(preparation));
        return true;
      case PREPARATION_ACTION.CONNECT_DEVICE:
      case PREPARATION_ACTION.EDIT_DEVICE_CONNECTION:
        await this.machineSettings(preparation);
        return true;
      case 'BARISTA':
        await this.navController.navigateForward(BARISTA_MODE.link, {
          queryParams: { preparation: preparation.config.uuid },
        });
        return true;
      default:
        return false;
    }
  }

  private learn(uuid: string, power: MachinePower): void {
    const next = new Map(this.learned());
    next.set(uuid, power);
    this.learned.set(next);
  }

  /**
   * The settings of the machine: in the profile stack its page, over a brew
   * (`inModal`) and for a method without a machine the wizard as a modal.
   */
  public async machineSettings(
    preparation: PreparationEntry,
    inModal = false,
  ): Promise<void> {
    if (
      inModal ||
      preparation.connectedPreparationDevice.type === PreparationDeviceType.NONE
    ) {
      const connected =
        await this.uiPreparationHelper.connectDevice(preparation);
      // Only the Sanremo YOU's wizard ends on "Changeable on the machine
      // page", so in the profile stack it leads on to that page.
      if (inModal || connected !== PreparationDeviceType.SANREMO_YOU) {
        return;
      }
    }
    await this.navController.navigateForward(
      preparationMachineLink(preparation.config.uuid),
    );
  }

  /** Switches the machine and tells the user whether it worked. */
  public async switchPower(
    preparation: PreparationEntry,
    to: 'on' | 'off',
  ): Promise<void> {
    const switched = await this.machineLink.switchPower(preparation, to);
    if (switched) {
      this.learn(preparation.config.uuid, to);
    }
    void this.uiToast.showInfoToast(
      MACHINE_SWITCH_TOASTS[to][switched ? 0 : 1],
    );
  }

  /**
   * Asks a machine that can be switched whether it is on, and keeps the
   * answer; no answer in time counts as offline. Other machines are not asked.
   */
  public async readPower(preparation: PreparationEntry): Promise<MachinePower> {
    if (!switchesMachinePower(preparation.connectedPreparationDevice)) {
      return 'checking';
    }
    const power = await this.machineLink.readPower(preparation);
    this.learn(preparation.config.uuid, power);
    return power;
  }

  private askDelete(brews: number, archived: boolean): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      { brews, deletePlural: 'PREPARATION_LIST_DELETE_SHEET_DELETE', archived },
    );
  }
}

import { computed, inject, Service, signal } from '@angular/core';

import { ModalController, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  archiveOutline,
  arrowUndoOutline,
  copyOutline,
  createOutline,
  flashOutline,
  imagesOutline,
  linkOutline,
  listOutline,
  optionsOutline,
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
import { runCommonAction } from '../equipment/common-action';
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
 * five seconds. Its card (`powers`), its details and its page (`powerOf`) all
 * show what is asked and switched here, so none of them stays behind.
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
  /** What each machine answered last, for the cards. */
  public readonly powers = this.learned.asReadonly();
  /** The newest question to each machine, until it is answered. */
  private readonly questions = signal<ReadonlyMap<string, symbol>>(new Map());

  public constructor() {
    // The icons of the sheet (preparation-action-rules).
    addIcons({
      archiveOutline,
      arrowUndoOutline,
      copyOutline,
      flashOutline,
      imagesOutline,
      linkOutline,
      listOutline,
      optionsOutline,
      createOutline,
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
    if (
      await runCommonAction(this.runner, ref, role, {
        showBrews: () =>
          this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'preparation'),
        askDelete: (count) => this.askDelete(count, preparation.finished),
        gone,
      })
    ) {
      return false;
    }
    switch (role as PreparationRole | undefined) {
      case PREPARATION_ACTION.TURN_MACHINE_ON:
        await this.switchPower(preparation, 'on');
        return true;
      case PREPARATION_ACTION.TURN_MACHINE_OFF:
        await this.switchPower(preparation, 'off');
        return true;
      default:
        return false;
    }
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
    // An answer still on its way is older than this one.
    const questions = new Map(this.questions());
    questions.delete(uuid);
    this.questions.set(questions);
    this.learned.update((learned) => new Map(learned).set(uuid, power));
  }

  /** The state of the machine of a method, "checking" while it is asked. */
  public powerOf(uuid: string): MachinePower {
    return this.questions().has(uuid)
      ? 'checking'
      : (this.learned().get(uuid) ?? 'checking');
  }

  /**
   * The settings of the machine: in the profile stack its page, over a brew
   * (`inModal`) and for a method without a machine the wizard as a modal,
   * which in the profile stack leads on to the page of the machine it
   * connected.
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
      if (inModal || connected === PreparationDeviceType.NONE) {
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
    const [done, failed] = MACHINE_SWITCH_TOASTS[to];
    if (switched) {
      this.learn(preparation.config.uuid, to);
      void this.uiToast.showInfoToast(done);
    } else {
      void this.uiToast.showErrorToast(failed);
    }
  }

  /**
   * Asks a machine that can be switched whether it is on, and keeps the
   * answer to the newest question; no answer in time counts as offline.
   * Other machines are not asked.
   */
  public async readPower(preparation: PreparationEntry): Promise<MachinePower> {
    if (!switchesMachinePower(preparation.connectedPreparationDevice)) {
      return 'checking';
    }
    const uuid = preparation.config.uuid;
    const question = Symbol(uuid);
    this.questions.update((open) => new Map(open).set(uuid, question));
    const power = await this.machineLink.readPower(preparation);
    if (this.questions().get(uuid) === question) {
      this.learn(uuid, power);
    }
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

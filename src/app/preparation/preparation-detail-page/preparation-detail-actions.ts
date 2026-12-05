import { inject, Service } from '@angular/core';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { storedOrReported } from '../../../classes/storedOrReported';
import {
  ActionsPopoverComponent,
  popoverAction,
  popoverDivider,
  PopoverItem,
} from '../../../components/actions-popover/actions-popover.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  preparationMenu,
  PreparationRole,
} from '../../../stores/preparations/preparation-action-rules';
import {
  PreparationActionRunner,
  PreparationRef,
} from '../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import {
  MachinePower,
  switchesMachinePower,
  xeniaPower,
} from '../../../stores/preparations/preparation-device-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { BARISTA_MODE } from '../../../stores/profile-hub-rules';
import { PreparationCustomParametersComponent } from '../preparation-custom-parameters/preparation-custom-parameters.component';

/** How long the detail waits for the machine before it calls it offline. */
export const MACHINE_ANSWER_MS = 5000;

const SWITCH_TOASTS = {
  on: [
    'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_ON_UNSUCCESSFULLY',
  ],
  off: [
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY',
  ],
} as const;

type Method = DeepReadonly<IPreparation>;

/**
 * The actions of the detail of a method: the menu "…" with the entries of
 * `preparationMenu` (without "Details"), the main action of its foot or
 * bar, and the state and power switch of its machine.
 */
@Service()
export class PreparationDetailActions {
  private readonly modalController = inject(ModalController);
  private readonly navController = inject(NavController);
  private readonly translate = inject(TranslateService);
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(PreparationActionRunner);
  private readonly commands = inject(PreparationCommands);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly analytics = inject(UIAnalytics);
  private readonly log = inject(UILog);

  /** Shows the menu at the button `event` came from; the entry picked. */
  public async pick(
    preparation: Method,
    power: MachinePower,
    event: Event,
  ): Promise<PreparationRole | undefined> {
    this.track(PREPARATION_TRACKING.ACTIONS.POPOVER_ACTIONS);
    const brews =
      this.usage.byPreparation().get(preparation.config.uuid)?.brews ?? 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    const groups = preparationMenu(preparation, {
      brews,
      power,
      inDetail: true,
    });
    const items = groups.flatMap((group, index): PopoverItem[] => [
      ...(index > 0 ? [popoverDivider()] : []),
      ...group.map((entry) =>
        popoverAction({
          role: entry.role,
          // "Brews, 412": the menu's translate pipe keeps a text that is no
          // key as it is, and a screen reader reads no middle dot.
          translationKey:
            entry.count === undefined
              ? entry.translationKey
              : `${this.t(entry.translationKey)}, ${numberText(entry.count, language, { max: 0 })}`,
          icon: entry.icon,
          iconColor: entry.danger ? 'var(--bq-text-accent)' : undefined,
        }),
      ),
    ]);
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'preparation-detail-actions',
      openedBy: event,
      items,
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    return role as PreparationRole | undefined;
  }

  /**
   * Carries out `role`. `gone` is called once the method has left the list
   * it was in: archived, restored, or hidden while its deletion can be
   * undone. Resolves whether the machine was switched, so its state is asked
   * again.
   */
  public async run(
    preparation: Method,
    role: PreparationRole | undefined,
    gone: () => void,
  ): Promise<boolean> {
    const ref: PreparationRef = {
      uuid: preparation.config.uuid,
      name: preparation.name,
    };
    switch (role) {
      case PREPARATION_ACTION.EDIT:
        await this.uiPreparationHelper.editPreparation(preparation);
        break;
      case PREPARATION_ACTION.SHOW_BREWS:
        await this.uiBrewHelper.showAssociatedBrews(ref.uuid, 'preparation');
        break;
      case 'BREW':
        await this.uiBrewHelper.addBrewWithPreparation(
          toLegacyPreparation(preparation),
        );
        break;
      case 'BARISTA':
        await this.navController.navigateForward(BARISTA_MODE.link);
        break;
      case PREPARATION_ACTION.REPEAT:
        await this.duplicate(preparation);
        break;
      case PREPARATION_ACTION.TURN_MACHINE_ON:
        await this.switchPower(preparation, 'on');
        return true;
      case PREPARATION_ACTION.TURN_MACHINE_OFF:
        await this.switchPower(preparation, 'off');
        return true;
      case PREPARATION_ACTION.ARCHIVE:
      case 'UNARCHIVE':
      case PREPARATION_ACTION.DELETE:
        await this.leaveList(role, ref, gone);
        break;
      default:
        break;
    }
    return false;
  }

  /** Archives, restores or deletes the method, each with Undo. */
  private async leaveList(
    role: PreparationRole,
    ref: PreparationRef,
    gone: () => void,
  ): Promise<void> {
    switch (role) {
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
        const result = await this.runner.delete(
          ref,
          (brews) =>
            DeleteSheetComponent.ask(
              this.modalController,
              this.translate,
              this.tabletLayout.tablet(),
              { brews, deletePlural: 'PREPARATION_DETAIL_DELETE' },
            ),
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
   * Asks a machine that can be switched whether it is on; no answer in time
   * counts as offline. Other machines are not asked.
   */
  public async readPower(preparation: Method): Promise<MachinePower> {
    if (!switchesMachinePower(preparation.connectedPreparationDevice)) {
      return 'checking';
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<MachinePower>((resolve) => {
      timer = setTimeout(() => resolve('offline'), MACHINE_ANSWER_MS);
    });
    try {
      return await Promise.race([this.askPower(preparation), timeout]);
    } catch {
      // The device logs what went wrong; the detail tells the user.
      return 'offline';
    } finally {
      clearTimeout(timer);
    }
  }

  /** The machine is reached over the network, which can fail at any time. */
  public async switchPower(
    preparation: Method,
    to: 'on' | 'off',
  ): Promise<void> {
    let switched = false;
    try {
      const device = toLegacyPreparation(preparation).getConnectedDevice();
      switched = await (to === 'on'
        ? device.turnOnMachine()
        : device.turnOffMachine());
    } catch (error) {
      this.log.error(`Preparation - could not turn the machine ${to}`, error);
    }
    void this.toast.showInfoToast(SWITCH_TOASTS[to][switched ? 0 : 1]);
  }

  private async askPower(preparation: Method): Promise<MachinePower> {
    const device = toLegacyPreparation(preparation).getConnectedDevice();
    if (
      preparation.connectedPreparationDevice.type ===
      PreparationDeviceType.XENIA
    ) {
      return xeniaPower(await (device as XeniaDevice).getOverview());
    }
    const sanremo = device as SanremoYOUDevice;
    await sanremo.deviceConnected();
    return sanremo.isTurnedOff() ? 'off' : 'on';
  }

  /** The fields of the form of the method, in their dialog. */
  public async fields(preparation: Method): Promise<void> {
    this.track(PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS);
    const modal = await this.modalController.create({
      component: PreparationCustomParametersComponent,
      componentProps: { preparation },
      id: PreparationCustomParametersComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /** A copy as a new method: new ids, no photos. */
  private async duplicate(preparation: Method): Promise<void> {
    this.track(PREPARATION_TRACKING.ACTIONS.REPEAT);
    const stored = await storedOrReported(
      this.alert,
      async () =>
        (await this.commands.add(
          this.uiPreparationHelper.copyPreparation(
            toLegacyPreparation(preparation),
          ),
        )) !== undefined,
    );
    if (stored) {
      void this.toast.showInfoToast(
        'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
      );
    }
  }

  private track(action: string): void {
    this.analytics.trackEvent(PREPARATION_TRACKING.TITLE, action);
  }

  private t(key: string): string {
    return this.translate.instant(key) as string;
  }
}

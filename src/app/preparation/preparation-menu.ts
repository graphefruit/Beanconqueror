import { computed, inject, Service, Signal, signal } from '@angular/core';

import {
  ModalController,
  NavController,
  PopoverController,
} from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { storedOrReported } from '../../classes/storedOrReported';
import {
  ActionsPopoverComponent,
  popoverAction,
  popoverDivider,
  popoverHeader,
  PopoverItem,
  popoverStatus,
} from '../../components/actions-popover/actions-popover.component';
import { DeleteSheetComponent } from '../../components/ui/delete-sheet/delete-sheet.component';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UILog } from '../../services/uiLog';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { UIToast } from '../../services/uiToast';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteChoice } from '../../stores/delete-flow';
import {
  PreparationActionEntry,
  preparationMenu,
  PreparationRole,
  showsLongPressHint,
} from '../../stores/preparations/preparation-action-rules';
import {
  PreparationActionRunner,
  PreparationRef,
} from '../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import {
  MachinePower,
  machinePowerMenu,
  switchesMachinePower,
  xeniaPower,
} from '../../stores/preparations/preparation-device-rules';
import { duplicatePreparation } from '../../stores/preparations/preparation-type-rules';
import { toLegacyPreparation } from '../../stores/preparations/preparation.store';

type PreparationEntry = DeepReadonly<IPreparation>;

/** How long the menu waits for the machine before it calls it offline. */
export const MACHINE_ANSWER_MS = 5000;

/** Where this device notes that the hint on the long press was shown. */
export const LONG_PRESS_HINT_KEY = 'bq-preparation-longpress-hint';

/** What the user is told after switching the machine: done, failed. */
const MACHINE_SWITCH_TOASTS = {
  on: [
    'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_ON_UNSUCCESSFULLY',
  ],
  off: [
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY',
  ],
} as const;

/** How "More" or a long press opened the menu. */
export type MenuTrigger = 'more' | 'longPress';

/**
 * The menu of a method, of its card and of its detail: the entries of
 * `preparationMenu` at the button, and the one picked carried out. A machine
 * that can be switched is asked for its state when the menu opens, at most
 * five seconds; what it answered is kept for its card (`powers`).
 */
@Service()
export class PreparationMenu {
  private readonly usage = inject(BrewUsageStore);
  private readonly runner = inject(PreparationActionRunner);
  private readonly commands = inject(PreparationCommands);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly modalController = inject(ModalController);
  private readonly popoverController = inject(PopoverController);
  private readonly navController = inject(NavController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly translate = inject(TranslateService);

  private readonly learned = signal<ReadonlyMap<string, MachinePower>>(
    new Map(),
  );
  /** What each machine answered when its menu was opened last. */
  public readonly powers = this.learned.asReadonly();

  /** Shows the menu at `event`; the role of the entry picked. */
  public async pick(
    preparation: PreparationEntry,
    event: Event,
    trigger: MenuTrigger = 'more',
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
      void this.readMachinePower(preparation).then((answer) => {
        power.set(answer);
        this.learn(uuid, answer);
      });
    }
    const shown = computed(
      () =>
        new Set(
          preparationMenu(preparation, { brews, power: power(), inDetail })
            .flat()
            .map((entry) => entry.role),
        ),
    );
    const hint = showsLongPressHint(trigger, this.hintShown());
    if (hint) {
      this.noteHintShown();
    }
    const items = [
      popoverHeader({ translationKey: preparation.name }),
      popoverStatus({
        translationKey: signal('PREPARATION_LIST_LONG_PRESS_HINT'),
        visible: hint,
      }),
      ...this.itemsOf(
        this.groupsOf(preparation, brews, inDetail),
        (role) => shown().has(role),
        switchable ? power : undefined,
      ),
    ];
    // Below its card, flush with its inner edge; in the detail below "…".
    const target = event.target instanceof Element ? event.target : null;
    const card = target?.closest('app-list-row');
    const anchor = card ?? target?.closest('ion-button, button') ?? target;
    return ActionsPopoverComponent.pick(this.modalController, {
      id: 'preparation-popover-actions',
      openedBy: event,
      anchor: anchor
        ? { element: anchor, popovers: this.popoverController, card: !!card }
        : undefined,
      items,
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
  }

  /**
   * Carries out `role`. `gone` is called once the method has left the list
   * it was in: archived, restored, or hidden while its deletion can be undone.
   */
  public async run(
    preparation: PreparationEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const ref: PreparationRef = {
      uuid: preparation.config.uuid,
      name: preparation.name,
    };
    if (await this.open(preparation, role as PreparationRole | undefined)) {
      return;
    }
    switch (role as PreparationRole | undefined) {
      case PREPARATION_ACTION.REPEAT:
        await this.duplicate(preparation);
        break;
      case PREPARATION_ACTION.TURN_MACHINE_ON:
        await this.switchMachine(preparation, 'on');
        break;
      case PREPARATION_ACTION.TURN_MACHINE_OFF:
        await this.switchMachine(preparation, 'off');
        break;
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
          (count) => this.askDelete(count),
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
        await this.uiPreparationHelper.detailPreparation(preparation);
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
      case 'BARISTA':
        await this.navController.navigateForward('/baristamode');
        return true;
      default:
        return false;
    }
  }

  /**
   * The entries of `groups` with a divider between the groups; each shows
   * while `shows` says so. The state of a machine that is asked (`power`)
   * heads the group that switches it.
   */
  private itemsOf(
    groups: readonly PreparationActionEntry[][],
    shows: (role: PreparationRole) => boolean,
    power: Signal<MachinePower> | undefined,
  ): PopoverItem[] {
    return groups.flatMap((group, index) => [
      ...(index > 0 ? [popoverDivider()] : []),
      ...(index === 1 && power
        ? [
            popoverStatus({
              translationKey: computed(() => machinePowerMenu(power()).status),
            }),
          ]
        : []),
      ...group.map((entry) =>
        popoverAction({
          role: entry.role,
          translationKey: this.label(entry),
          icon: entry.icon,
          danger: entry.danger,
          visible: computed(() => shows(entry.role)),
        }),
      ),
    ]);
  }

  /**
   * Every entry the menu may show, in its groups, both switches included;
   * which show follows the state of the machine. Duplicate keeps the group
   * of the machine the second one.
   */
  private groupsOf(
    preparation: PreparationEntry,
    brews: number,
    inDetail: boolean,
  ): PreparationActionEntry[][] {
    const context = { brews, inDetail };
    const off = preparationMenu(preparation, { ...context, power: 'off' });
    const on = preparationMenu(preparation, { ...context, power: 'on' });
    return off.map((group, index) => [
      ...group,
      ...(on[index] ?? []).filter(
        (entry) => !group.some((one) => one.role === entry.role),
      ),
    ]);
  }

  /** "Brews · 412": the menu keeps a text that is no key as it is. */
  private label(entry: PreparationActionEntry): string {
    if (entry.count === undefined) {
      return entry.translationKey;
    }
    const language = this.translate.getCurrentLang() ?? 'en';
    return `${this.translate.instant(entry.translationKey) as string} · ${numberText(entry.count, language, { max: 0 })}`;
  }

  private learn(uuid: string, power: MachinePower): void {
    const next = new Map(this.learned());
    next.set(uuid, power);
    this.learned.set(next);
  }

  private hintShown(): boolean {
    try {
      return localStorage.getItem(LONG_PRESS_HINT_KEY) !== null;
    } catch {
      // Without storage the hint shows each time; nothing else depends on it.
      return false;
    }
  }

  private noteHintShown(): void {
    try {
      localStorage.setItem(LONG_PRESS_HINT_KEY, '1');
    } catch {
      // See hintShown.
    }
  }

  /** A copy as a new method: without machine and photos, the tools anew. */
  private async duplicate(preparation: PreparationEntry): Promise<void> {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.REPEAT,
    );
    const name = `${this.translate.instant('COPY') as string} ${preparation.name}`;
    const copy = duplicatePreparation(preparation, name, () =>
      crypto.randomUUID(),
    );
    if (
      await storedOrReported(
        this.uiAlert,
        async () => (await this.commands.add(copy)) !== undefined,
      )
    ) {
      void this.uiToast.showInfoToast(
        'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
      );
    }
  }

  /** The machine is reached over the network, which can fail at any time. */
  private async switchMachine(
    preparation: PreparationEntry,
    to: 'on' | 'off',
  ): Promise<void> {
    let switched = false;
    try {
      const device = toLegacyPreparation(preparation).getConnectedDevice();
      switched = await (to === 'on'
        ? device.turnOnMachine()
        : device.turnOffMachine());
    } catch (error) {
      this.uiLog.error(`Preparation - could not turn the machine ${to}`, error);
    }
    if (switched) {
      this.learn(preparation.config.uuid, to);
    }
    void this.uiToast.showInfoToast(
      MACHINE_SWITCH_TOASTS[to][switched ? 0 : 1],
    );
  }

  /** Asks the machine whether it is on; no answer in time counts as offline. */
  private async readMachinePower(
    preparation: PreparationEntry,
  ): Promise<MachinePower> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<MachinePower>((resolve) => {
      timer = setTimeout(() => resolve('offline'), MACHINE_ANSWER_MS);
    });
    try {
      return await Promise.race([this.askMachinePower(preparation), timeout]);
    } catch {
      // The device logs what went wrong; the menu tells the user.
      return 'offline';
    } finally {
      clearTimeout(timer);
    }
  }

  private async askMachinePower(
    preparation: PreparationEntry,
  ): Promise<MachinePower> {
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

  private askDelete(brews: number): Promise<DeleteChoice> {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      { brews, deletePlural: 'PREPARATION_LIST_DELETE_SHEET_DELETE' },
    );
  }
}

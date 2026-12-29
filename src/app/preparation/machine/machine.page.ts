import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { WIFI_FINDERS } from '../../../classes/preparationDevice/wifi-finders';
import { DeviceRowComponent } from '../../../components/ui/device-row/device-row.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { appText } from '../../../services/i18n/app-language';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  deviceRowView,
  machinePageSections,
  powerOutdated,
} from '../../../stores/preparations/machine-rules';
import {
  MachinePower,
  switchesMachinePower,
} from '../../../stores/preparations/preparation-device-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SrPageHeadComponent } from '../../sanremo/sr-page-head.component';
import {
  preparationDetailLink,
  PREPARATIONS_PATH,
} from '../preparation-detail-page/preparation-detail-link';
import { MachineAddressSheetComponent } from './machine-address-sheet.component';
import {
  DisconnectAnswer,
  MachineDisconnectSheetComponent,
} from './machine-disconnect-sheet.component';
import { MachineProblemComponent } from './machine-problem.component';
import { MachineSearchSheetComponent } from './machine-search-sheet.component';
import { openMachineSheet } from './machine-sheet';
import {
  MachineTestSheetComponent,
  TestReading,
} from './machine-test-sheet.component';
import { MachineWrites } from './machine-writes';
import { MachineGaggimateSectionComponent } from './sections/gaggimate-section.component';
import { MachineMeticulousSectionComponent } from './sections/meticulous-section.component';
import { MachineSanremoSectionComponent } from './sections/sanremo-section.component';
import { MachineStopSectionComponent } from './sections/stop-section.component';
import { MachineXeniaSectionComponent } from './sections/xenia-section.component';

const LINK_KEYS = {
  wifi: 'PREPARATION_MACHINE_LINK_WIFI',
  bluetooth: 'PREPARATION_MACHINE_LINK_BLUETOOTH',
  import: 'PREPARATION_MACHINE_LINK_IMPORT',
} as const;

const SWITCH_TOASTS = {
  on: [
    'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURN_ON_FAILED_NETWORK',
  ],
  off: [
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURN_OFF_FAILED_NETWORK',
  ],
} as const;

/** What the second step of the test reads, by machine. */
function testReading(type: PreparationDeviceType): TestReading {
  switch (type) {
    case PreparationDeviceType.METICULOUS:
      return 'profiles';
    case PreparationDeviceType.GAGGIMATE:
    case PreparationDeviceType.GAGGIUINO:
      return 'shot';
    default:
      return 'values';
  }
}

/**
 * The machine of a method: its connection
 * with the device row, the address, Test and Disconnect, then what belongs
 * to this machine, and that it applies on this device. A page of the
 * profile tab, or a modal over the barista mode and the devices. Each change
 * is stored at once; once the method has no machine, it closes.
 */
@Component({
  selector: 'app-machine-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DeviceRowComponent,
    MachineProblemComponent,
    MachineSanremoSectionComponent,
    MachineStopSectionComponent,
    MachineMeticulousSectionComponent,
    MachineXeniaSectionComponent,
    MachineGaggimateSectionComponent,
    SrPageHeadComponent,
    IonHeader,
    IonContent,
    IonIcon,
  ],
  styleUrl: './machine.page.scss',
  templateUrl: './machine.page.html',
})
export class MachinePage implements OnInit {
  private readonly store = inject(PreparationStore);
  private readonly link = inject(MachineLink);
  private readonly network = inject(LocalNetworkAccess);
  private readonly writes = inject(MachineWrites);
  private readonly text = appText();
  private readonly toast = inject(UIToast);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly navController = inject(NavController);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'machine-page';

  /** The method shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly inModal = !!this.hostModal;
  private readonly routeUuid =
    this.route?.snapshot.paramMap.get('uuid') ?? undefined;
  protected readonly preparation = computed(() => {
    const uuid = this.uuid() ?? this.routeUuid;
    return this.store.entries().find((entry) => entry.config.uuid === uuid);
  });
  protected readonly methodName = computed(
    () => this.preparation()?.name ?? '',
  );
  protected readonly type = computed(
    () =>
      this.preparation()?.connectedPreparationDevice.type ??
      PreparationDeviceType.NONE,
  );
  protected readonly machineName = computed(
    () => `PREPARATION_DEVICE.TYPE.${this.type()}`,
  );
  protected readonly sections = computed(() =>
    machinePageSections(this.type()),
  );
  protected readonly linkKey = computed(() => LINK_KEYS[this.sections().link]);
  // Shown as typed: the protocol the app adds is no part of what the user knows.
  protected readonly address = computed(() =>
    (this.preparation()?.connectedPreparationDevice.url ?? '').replace(
      /^https?:\/\//i,
      '',
    ),
  );

  private readonly switchable = computed(() =>
    switchesMachinePower(this.preparation()?.connectedPreparationDevice),
  );
  private readonly power = signal<MachinePower>('checking');
  protected readonly row = computed(() =>
    deviceRowView(this.power(), this.switchable()),
  );
  /** The sections talk to the machine as they open, so they wait for the permission. */
  protected readonly access = signal<'asking' | 'allowed' | 'blocked'>(
    this.network.needed ? 'asking' : 'allowed',
  );
  /** A Meticulous has no power control; its section tells whether it answers. */
  protected readonly silent = signal(false);
  private readonly meticulous = viewChild(MachineMeticulousSectionComponent);
  // A machine that does not answer may have a new address in the Wi-Fi.
  protected readonly lost = computed(
    () =>
      this.access() === 'allowed' &&
      (this.power() === 'offline' || this.silent()) &&
      WIFI_FINDERS[this.type()] !== undefined,
  );

  public constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline, closeOutline });
    // Disconnected or deleted, here or elsewhere: no machine is left to show.
    closeWhenGone(
      () => this.type() !== PreparationDeviceType.NONE,
      () => this.leave(),
    );
  }

  public ngOnInit(): void {
    void this.readPower();
  }

  private async readPower(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const allowed =
      !this.network.needed || (await this.link.allowed(preparation, 'unasked'));
    this.access.set(allowed ? 'allowed' : 'blocked');
    if (!this.switchable()) {
      return;
    }
    if (!allowed) {
      this.power.set('offline');
      return;
    }
    this.power.set('checking');
    this.power.set(await this.link.readPower(preparation));
  }

  protected async openSettings(): Promise<void> {
    await this.network.openSettings();
    await this.readPower();
  }

  /** The Sanremo part reached the machine, or lost it: the device row follows. */
  protected sanremoReached(reached: boolean): void {
    if (powerOutdated(this.power(), reached)) {
      void this.readPower();
    }
  }

  /** The button of the device row: switch, or ask again. */
  protected async act(): Promise<void> {
    const preparation = this.preparation();
    const action = this.row().action;
    if (!preparation || !action) {
      return;
    }
    if (action !== 'retry') {
      const switched = await this.link.switchPower(preparation, action);
      void this.toast.showInfoToast(SWITCH_TOASTS[action][switched ? 0 : 1]);
    }
    await this.readPower();
  }

  protected async editAddress(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const url = await openMachineSheet<string>(
      this.modalController,
      this.tablet.tablet(),
      MachineAddressSheetComponent,
      { preparation },
      this.text('PREPARATION_MACHINE_ADDRESS'),
    );
    await this.takeAddress(preparation, url);
  }

  /** Searches the Wi-Fi for the machine; only its address changes. */
  protected async findMachine(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const url = await openMachineSheet<string>(
      this.modalController,
      this.tablet.tablet(),
      MachineSearchSheetComponent,
      { preparation },
      this.text('SANREMO_MACHINE_FIND'),
    );
    await this.takeAddress(preparation, url);
  }

  private async takeAddress(
    preparation: DeepReadonly<IPreparation>,
    url: string | undefined,
  ): Promise<void> {
    if (url === undefined) {
      return;
    }
    await this.writes.connection(preparation, (device) => ({ ...device, url }));
    // The section reads a new address by itself, but not the same one again.
    if (url === preparation.connectedPreparationDevice.url) {
      void this.meticulous()?.refresh();
    }
    await this.readPower();
  }

  protected async test(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const name = this.text(this.machineName());
    await openMachineSheet(
      this.modalController,
      this.tablet.tablet(),
      MachineTestSheetComponent,
      { preparation, name, reading: testReading(this.type()) },
      this.text('PREPARATION_MACHINE_TEST_TITLE', { name }),
    );
  }

  protected async disconnect(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const name = this.text(this.machineName());
    const answer = await openMachineSheet<DisconnectAnswer>(
      this.modalController,
      this.tablet.tablet(),
      MachineDisconnectSheetComponent,
      { name, link: this.sections().link },
      this.text('PREPARATION_MACHINE_DISCONNECT_TITLE', { name }),
    );
    if (answer) {
      await this.writes.disconnect(preparation, answer === 'forget', {
        key:
          answer === 'forget'
            ? 'PREPARATION_MACHINE_FORGOTTEN_UNDO'
            : 'PREPARATION_MACHINE_DISCONNECTED_UNDO',
        params: { name },
      });
    }
  }

  protected async leave(): Promise<void> {
    if (this.hostModal) {
      await this.hostModal.dismiss(undefined, 'closed');
    } else {
      // Up to the method rather than back in the history: the start view
      // opens this page with nothing before it. A deleted method has no page
      // left to go up to.
      const uuid = this.preparation()?.config.uuid;
      await this.navController.navigateBack(
        uuid ? preparationDetailLink(uuid) : PREPARATIONS_PATH,
      );
    }
  }
}

export default MachinePage;

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonModalToken,
  IonSpinner,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  chevronBackOutline,
  closeOutline,
  wifiOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { WIFI_FINDERS } from '../../../classes/preparationDevice/wifi-finders';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { NoteCardComponent } from '../../../components/ui/note-card/note-card.component';
import { OpenRowComponent } from '../../../components/ui/open-row/open-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  MachinePageSections,
  machinePageSections,
  machineReport,
  MachineReport,
  machineStand,
  powerOutdated,
} from '../../../stores/preparations/machine-rules';
import {
  shownAddress,
  switchesMachinePower,
} from '../../../stores/preparations/preparation-device-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import {
  preparationDetailLink,
  PREPARATIONS_PATH,
} from '../preparation-detail-page/preparation-detail-link';
import { PreparationMenu } from '../preparation-menu';
import { MachineAddressSheetComponent } from './machine-address-sheet.component';
import {
  DisconnectAnswer,
  MachineDisconnectSheetComponent,
} from './machine-disconnect-sheet.component';
import { MachineProblemComponent } from './machine-problem.component';
import { MachineSearchSheetComponent } from './machine-search-sheet.component';
import { openMachineSheet } from './machine-sheet';
import { MachineTestSheetComponent } from './machine-test-sheet.component';
import { machineWay } from './machine-way';
import { MachineWrites } from './machine-writes';
import { MachineGaggimateSectionComponent } from './sections/gaggimate-section.component';
import { MachineMeticulousSectionComponent } from './sections/meticulous-section.component';
import {
  MachineSanremoSectionComponent,
  SanremoReport,
} from './sections/sanremo-section.component';
import { MachineStopSectionComponent } from './sections/stop-section.component';
import { MachineXeniaSectionComponent } from './sections/xenia-section.component';

const LINK_KEYS = {
  wifi: 'PREPARATION_MACHINE_LINK_WIFI',
  bluetooth: 'PREPARATION_MACHINE_LINK_BLUETOOTH',
  import: 'PREPARATION_MACHINE_LINK_WIFI_IMPORT',
} as const;

const READS_KEYS: Readonly<Record<MachineReport, string>> = {
  link: 'MACHINE_PAGE.READS_LINK',
  values: 'MACHINE_PAGE.READS_VALUES',
  profiles: 'MACHINE_PAGE.READS_PROFILES',
  shot: 'MACHINE_PAGE.READS_SHOT',
};

/** The title of the page in the right column, which names its region. */
const PANE_TITLE = 'preparation-pane-title';

/** What stays when the machine is disconnected. */
function keeps({ address, stop }: MachinePageSections): string {
  if (!address) {
    return 'MACHINE_PAGE.KEEPS_DEVICE_AND_LAG';
  }
  return stop
    ? 'MACHINE_PAGE.KEEPS_ADDRESS_AND_LAG'
    : 'MACHINE_PAGE.KEEPS_ADDRESS';
}

/** As long as it takes to see that a button does something else now. */
const ACTION_READ_MS = 700;

/**
 * The machine of a method. Its head says how it stands and switches it, or when the app talks
 * to it; below are its connection, what belongs to this machine, and that it applies on this
 * device. A page of the profile tab, the right column beside the list on a wide tablet, or a
 * modal over the barista mode and the devices. Opening it only reads. Each change is stored at
 * once; once the method has no machine, it closes.
 */
@Component({
  selector: 'app-machine-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailGroupComponent,
    DetailHeadComponent,
    NoteCardComponent,
    OpenRowComponent,
    ThumbComponent,
    MachineProblemComponent,
    MachineSanremoSectionComponent,
    MachineStopSectionComponent,
    MachineMeticulousSectionComponent,
    MachineXeniaSectionComponent,
    MachineGaggimateSectionComponent,
    HeaderButtonComponent,
    HeaderComponent,
    IonHeader,
    IonContent,
    IonSpinner,
  ],
  styleUrl: './machine.page.scss',
  templateUrl: './machine.page.html',
})
export class MachinePage implements OnInit {
  private readonly store = inject(PreparationStore);
  private readonly menu = inject(PreparationMenu);
  private readonly link = inject(MachineLink);
  private readonly network = inject(LocalNetworkAccess);
  private readonly writes = inject(MachineWrites);
  private readonly text = appText();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly injector = inject(Injector);
  protected readonly way = machineWay();
  protected readonly paneTitle = PANE_TITLE;
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'machine-page';

  /** The method shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly inModal = !!this.hostModal;
  protected readonly preparation = computed(() => {
    const uuid = this.uuid() ?? this.way.uuid;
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
  protected readonly readsKey = computed(
    () => READS_KEYS[machineReport(this.type())],
  );
  protected readonly keepsKey = computed(() => keeps(this.sections()));
  protected readonly address = computed(() =>
    shownAddress(this.preparation()?.connectedPreparationDevice.url),
  );
  protected readonly picture = computed(() =>
    preparationPicture(this.type() as string as PREPARATION_TYPES),
  );
  /** The method, unless it is called like its machine, and how the machine is reached. */
  protected readonly headLines = computed(() => {
    const name = this.methodName();
    const device = this.preparation()?.connectedPreparationDevice;
    const link = [
      this.text(LINK_KEYS[this.sections().link]),
      ...(this.sections().link === 'bluetooth' && device?.bluetoothName
        ? [device.bluetoothName]
        : []),
    ];
    return name === this.text(this.machineName()) ? [link] : [[name], link];
  });
  protected readonly head = viewChild(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);

  private readonly isSwitchable = computed(() =>
    switchesMachinePower(this.preparation()?.connectedPreparationDevice),
  );
  private readonly power = computed(() =>
    this.menu.powerOf(this.preparation()?.config.uuid ?? ''),
  );
  /** The sections talk to the machine as they open, so they wait for the permission. */
  protected readonly access = signal<'asking' | 'allowed' | 'blocked'>(
    this.network.needed ? 'asking' : 'allowed',
  );
  /** A Meticulous has no power control; its section tells whether it answers. */
  protected readonly answers = signal<boolean | undefined>(undefined);
  /** A Move 2: an open brew holds the connection. */
  private readonly isHeld = signal(false);
  /** What a Sanremo YOU reports, a fault or a warning. */
  protected readonly report = signal<SanremoReport | undefined>(undefined);
  protected readonly stand = computed(() =>
    machineStand(this.preparation().connectedPreparationDevice, {
      power: this.power(),
      isBlocked: this.access() === 'blocked',
      answers: this.answers(),
      isHeld: this.isHeld(),
    }),
  );
  private readonly action = computed(() =>
    this.preparation() ? this.stand().button?.action : undefined,
  );
  /** When the button took on what it does now. */
  private actionSince = performance.now();
  private readonly meticulous = viewChild(MachineMeticulousSectionComponent);
  // A machine that does not answer may have a new address in the Wi-Fi.
  protected readonly lost = computed(
    () =>
      this.access() === 'allowed' &&
      (this.power() === 'offline' || this.answers() === false) &&
      WIFI_FINDERS[this.type()] !== undefined,
  );
  protected readonly sanremoAway = computed(
    () =>
      this.type() === PreparationDeviceType.SANREMO_YOU &&
      this.stand().button?.action === 'retry',
  );

  public constructor() {
    addIcons({
      bluetoothOutline,
      chevronBackOutline,
      closeOutline,
      wifiOutline,
    });
    // Disconnected or deleted, here or elsewhere: no machine is left to show.
    closeWhenGone(
      () => this.type() !== PreparationDeviceType.NONE,
      () => this.leave(),
    );
    effect(() => {
      this.action();
      this.actionSince = performance.now();
    });
    // Also once a Xenia is set to the API that tells how it stands.
    effect(() => {
      this.isSwitchable();
      untracked(() => void this.readPower());
    });
  }

  public ngOnInit(): void {
    void this.askPhone();
  }

  /** Once: a Move 2 is not connected by its page, and told nothing. */
  private async askPhone(): Promise<void> {
    const preparation = this.preparation();
    if (preparation && this.type() === PreparationDeviceType.MOVE2) {
      this.isHeld.set(await this.link.isHeld(preparation));
    }
  }

  private async readPower(): Promise<void> {
    const preparation = this.preparation();
    if (preparation) {
      const allowed =
        !this.network.needed ||
        (await this.link.allowed(preparation, 'unasked'));
      this.access.set(allowed ? 'allowed' : 'blocked');
      await this.menu.readPower(preparation);
    }
  }

  /** A sheet asks for the Wi-Fi as well, and the user may have allowed it there. */
  private async readAccessAgain(): Promise<void> {
    if (this.access() === 'blocked') {
      await this.readPower();
    }
  }

  protected async openSettings(): Promise<void> {
    await this.network.openSettings();
    await this.readPower();
  }

  /** The Sanremo part reached the machine, or lost it: the head follows. */
  protected sanremoReached(reached: boolean): void {
    if (powerOutdated(this.power(), reached)) {
      void this.readPower();
    }
  }

  /**
   * The button of the head: switch, or ask again. A machine that comes back by itself turns
   * "Connect again" into "Standby" under the finger, and such a tap must not switch it.
   */
  protected async act(): Promise<void> {
    const preparation = this.preparation();
    const action = this.action();
    if (
      !preparation ||
      !action ||
      (action !== 'retry' &&
        performance.now() - this.actionSince < ACTION_READ_MS)
    ) {
      return;
    }
    if (action !== 'retry') {
      await this.menu.switchPower(preparation, action);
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
      await this.readAccessAgain();
      return;
    }
    await this.writes.connection(preparation, (device) => ({ ...device, url }));
    // The section reads a new address by itself, but not the same one again.
    if (url === preparation.connectedPreparationDevice.url) {
      void this.meticulous()?.refresh();
    }
    // The button that found it goes as the machine answers.
    focusAfterRender(this.injector, () =>
      document.activeElement === document.body
        ? document.getElementById('machine-address')
        : null,
    );
    await this.readPower();
  }

  protected toTop(): void {
    void this.content().scrollToTop(0);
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
      { preparation, name, reading: machineReport(this.type()) },
      this.text('PREPARATION_MACHINE_TEST_TITLE', { name }),
    );
    await this.readAccessAgain();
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
      {
        name,
        link: this.sections().link,
        hasLag: this.sections().stop,
      },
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
      await this.way.leave(
        uuid ? preparationDetailLink(uuid) : PREPARATIONS_PATH,
      );
    }
  }
}

export default MachinePage;

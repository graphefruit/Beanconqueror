import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonSpinner,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bluetoothOutline,
  checkmarkOutline,
  chevronBackOutline,
  closeOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  readSanremoInfo,
  SanremoInfo,
} from '../../../classes/preparationDevice/sanremo/sanremo-discovery';
import { WIFI_FINDERS } from '../../../classes/preparationDevice/wifi-finders';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { environment } from '../../../environments/environment';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import {
  FoundMachine,
  MachineLink,
} from '../../../services/machine-link.service';
import { SearchAccess } from '../../../services/search-access.service';
import { UIAlert } from '../../../services/uiAlert';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  chosenMachineSettings,
  connectionFor,
  machineChoices,
  machineOfType,
  machinePageSections,
  MachineSettingsChoice,
  machineSettingsOf,
  withParams,
  wizardSteps,
} from '../../../stores/preparations/machine-rules';
import {
  firmwareState,
  SanremoFirmware,
  suggestedFirmware,
} from '../../../stores/sanremo/sanremo-machine-rules';
import { SearchBlocked } from '../../../stores/settings/search-blocked-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MachineAddressComponent } from './machine-address.component';
import { MachineProblemComponent } from './machine-problem.component';
import { MachineWifiSearchComponent } from './machine-wifi-search.component';
import { MachineWrites } from './machine-writes';
import { SanremoFirmwareComponent } from './sanremo/sanremo-firmware.component';

const LINK_KEYS = {
  wifi: 'PREPARATION_MACHINE_LINK_WIFI',
  bluetooth: 'PREPARATION_MACHINE_LINK_BLUETOOTH',
  import: 'PREPARATION_MACHINE_LINK_WIFI_IMPORT',
} as const;

const SETTINGS: readonly {
  key: keyof MachineSettingsChoice;
  label: string;
}[] = [
  { key: 'wakeLock', label: 'PREPARATION_MACHINE_WAKE_LOCK' },
  { key: 'stayConnected', label: 'PREPARATION_MACHINE_SCALE_STAYS' },
  { key: 'stopOnNoWeightChange', label: 'PREPARATION_MACHINE_STOP_NO_WEIGHT' },
];

/**
 * "Connect machine": choose the machine, connect
 * it over Bluetooth or the Wi-Fi, and choose what to turn on for it. The
 * choice falls away when the method is the machine. Nothing is stored before
 * "Done"; closing leaves the method as it was.
 */
@Component({
  selector: 'app-machine-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    MachineAddressComponent,
    MachineProblemComponent,
    MachineWifiSearchComponent,
    SanremoFirmwareComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
    IonToggle,
    IonSpinner,
  ],
  styleUrl: './machine-wizard.component.scss',
  templateUrl: './machine-wizard.component.html',
})
export class MachineWizardComponent implements OnInit {
  private readonly link = inject(MachineLink);
  protected readonly access = inject(SearchAccess);
  private readonly writes = inject(MachineWrites);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly alert = inject(UIAlert);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly injector = inject(Injector);
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'machine-wizard';

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  private readonly fixed = computed(() =>
    machineOfType(this.preparation().type),
  );
  protected readonly steps = computed(() => wizardSteps(this.fixed()));
  private readonly index = signal(0);
  protected readonly step = computed(() => this.steps()[this.index()]);
  protected readonly stepNumber = computed(() => this.index() + 1);

  protected readonly choices = computed(() =>
    machineChoices(environment.FEATURES_ACTIVE).map((type) => ({
      type,
      nameKey: `PREPARATION_DEVICE.TYPE.${type}`,
      linkKey: LINK_KEYS[machinePageSections(type).link],
    })),
  );
  private readonly chosen = signal<PreparationDeviceType | undefined>(
    undefined,
  );
  protected readonly machine = computed(() => this.chosen() ?? this.fixed());
  protected readonly machineName = computed(
    () => `PREPARATION_DEVICE.TYPE.${this.machine() ?? 'NONE'}`,
  );
  protected readonly bluetooth = computed(
    () =>
      this.machine() !== undefined &&
      machinePageSections(this.machine()).link === 'bluetooth',
  );
  protected readonly searchable = computed(
    () => WIFI_FINDERS[this.machine()] !== undefined,
  );
  /** A Sanremo YOU is asked for its firmware. */
  protected readonly sanremo = computed(
    () => this.machine() === PreparationDeviceType.SANREMO_YOU,
  );
  protected readonly sanremoInfo = signal<SanremoInfo | undefined>(undefined);
  protected readonly reading = signal(false);
  protected readonly firmware = signal<SanremoFirmware>('standard');
  protected readonly firmwareState = computed(() =>
    firmwareState(this.firmware(), !!this.sanremoInfo()?.youmod),
  );
  protected readonly sanremoTexts = computed(() => {
    const info = this.sanremoInfo();
    const board = info?.board
      ? this.text('SANREMO_MACHINE_BOARD', { version: info.board })
      : '';
    return {
      connected: this.text('SANREMO_MACHINE_CONNECTED_TO', {
        name: info?.name || this.text('PREPARATION_DEVICE.TYPE.SANREMO_YOU'),
      }),
      line: [this.link$().url?.replace(/^https?:\/\//i, ''), board]
        .filter(Boolean)
        .join(' · '),
      standard: [this.text('SANREMO_MACHINE_FIRMWARE_STANDARD_HINT'), board]
        .filter(Boolean)
        .join(' · '),
    };
  });
  protected readonly importOnly = computed(
    () =>
      this.machine() !== undefined &&
      machinePageSections(this.machine()).link === 'import',
  );

  /** The connection the wizard stores at "Done", without its address yet. */
  protected readonly draft = computed(() =>
    connectionFor(
      this.preparation().connectedPreparationDevice,
      this.machine() ?? PreparationDeviceType.NONE,
      {},
    ),
  );
  /** An address kept from before, for the same machine. */
  protected readonly keptAddress = computed(() => {
    const previous = this.preparation().connectedPreparationDevice;
    const params = (previous.customParams ?? {}) as Record<string, unknown>;
    const same =
      previous.type === this.machine() ||
      (previous.type === PreparationDeviceType.NONE &&
        (params.machine === undefined || params.machine === this.machine()));
    return same ? previous.url : '';
  });

  private readonly link$ = signal<{
    url?: string;
    bluetoothId?: string;
    bluetoothName?: string;
  }>({});

  protected readonly found = signal<readonly FoundMachine[]>([]);
  protected readonly searching = signal(false);
  /** Why the search cannot run. */
  protected readonly blocked = signal<SearchBlocked | undefined>(undefined);
  protected readonly nothingFound = signal(false);
  private search?: Subscription;
  /** Counts the searches, so one asked before a close or a newer search does not start. */
  private searchRun = 0;

  protected readonly settings = signal<MachineSettingsChoice>(
    machineSettingsOf(this.settingsStore.settings()),
  );
  protected readonly settingRows = computed(() =>
    SETTINGS.map((row) => ({ ...row, on: this.settings()[row.key] })),
  );
  private readonly saving = signal(false);

  protected readonly address = viewChild(MachineAddressComponent);
  protected readonly wifiSearch = viewChild(MachineWifiSearchComponent);

  public constructor() {
    addIcons({
      bluetoothOutline,
      checkmarkOutline,
      chevronBackOutline,
      closeOutline,
    });
    inject(DestroyRef).onDestroy(() => this.stopSearch());
    this.access.returned
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.lookAgain());
    // Each step starts with its heading, so a screen reader starts there too.
    effect(() => {
      this.step();
      afterNextRender(
        () => document.getElementById('machine-wizard-title')?.focus(),
        {
          injector: this.injector,
        },
      );
    });
  }

  /** Opens the wizard over everything; resolves whether a machine was connected. */
  public static async open(
    modalController: ModalController,
    preparation: DeepReadonly<IPreparation>,
  ): Promise<boolean> {
    const modal = await modalController.create({
      component: MachineWizardComponent,
      id: MachineWizardComponent.COMPONENT_ID,
      componentProps: { preparation },
    });
    await modal.present();
    const { role } = await modal.onWillDismiss();
    return role === 'done';
  }

  /** A method that is a Bluetooth machine starts with the search. */
  public ngOnInit(): void {
    this.searchWhenBluetooth();
  }

  private searchWhenBluetooth(): void {
    if (this.step() === 'connect' && this.bluetooth()) {
      void this.startSearch();
    }
  }

  protected choose(type: PreparationDeviceType): void {
    this.chosen.set(type);
    this.next();
  }

  private next(): void {
    this.index.update((index) => Math.min(index + 1, this.steps().length - 1));
    this.searchWhenBluetooth();
  }

  protected back(): void {
    this.stopSearch();
    if (this.index() === 0) {
      void this.hostModal?.dismiss(undefined, 'cancel');
      return;
    }
    this.index.update((index) => index - 1);
    this.searchWhenBluetooth();
  }

  /** The address answered, or the user takes it anyway. */
  protected taken(url: string): void {
    this.link$.set({ url });
    this.next();
    if (this.sanremo()) {
      void this.readSanremo(true);
    }
  }

  /** Asks the machine for its name, board and YOUmod; the first answer proposes the firmware. */
  protected async readSanremo(propose = false): Promise<void> {
    const url = this.link$().url;
    if (!url || this.reading()) {
      return;
    }
    this.reading.set(true);
    const info = await readSanremoInfo(url);
    this.reading.set(false);
    this.sanremoInfo.set(info);
    if (propose) {
      this.firmware.set(suggestedFirmware(info.youmod));
    }
  }

  protected pick(machine: FoundMachine): void {
    this.stopSearch();
    this.link$.set({ bluetoothId: machine.id, bluetoothName: machine.name });
    this.next();
  }

  protected async startSearch(): Promise<void> {
    this.stopSearch();
    this.found.set([]);
    this.blocked.set(undefined);
    this.nothingFound.set(false);
    this.searching.set(true);
    const run = this.searchRun;
    const problem = await this.access.ask();
    if (run !== this.searchRun) {
      return;
    }
    if (problem) {
      this.searching.set(false);
      this.blocked.set(this.access.told(problem));
      return;
    }
    this.search = this.link.searchMachines().subscribe({
      next: (machine) => {
        this.found.update((found) => [...found, machine]);
        this.announce(
          pluralKey(
            'PREPARATION_MACHINE_FOUND',
            this.found().length,
            this.translate.getCurrentLang() ?? 'en',
          ),
          { count: String(this.found().length) },
        );
      },
      // Another search took over the scan; the user can search again.
      error: () => this.endSearch(),
      complete: () => this.endSearch(),
    });
  }

  /** What the reason offers: the settings, or a search that asks before. */
  protected act(blocked: SearchBlocked): void {
    void (blocked.action === 'settings'
      ? this.access.openSettings()
      : this.startSearch());
  }

  /** Back in the app: searches on once nothing stands in the way any more. */
  private async lookAgain(): Promise<void> {
    const blocked = this.blocked();
    const run = this.searchRun;
    if (!blocked) {
      return;
    }
    const problem = await this.access.read();
    if (run !== this.searchRun || blocked !== this.blocked()) {
      return;
    }
    if (problem) {
      this.blocked.set(this.access.told(problem));
    } else {
      await this.startSearch();
    }
  }

  private endSearch(): void {
    this.searching.set(false);
    if (this.found().length === 0) {
      this.nothingFound.set(true);
    }
  }

  private stopSearch(): void {
    this.searchRun++;
    this.search?.unsubscribe();
    this.search = undefined;
    this.searching.set(false);
  }

  protected toggle(key: keyof MachineSettingsChoice, on: boolean): void {
    this.settings.update((settings) => ({ ...settings, [key]: on }));
  }

  /** Stores the machine and the chosen settings, then closes. */
  protected async done(): Promise<void> {
    const machine = this.machine();
    if (this.saving() || machine === undefined) {
      return;
    }
    this.saving.set(true);
    const link = this.link$();
    const firmware = this.sanremo() ? { firmware: this.firmware() } : {};
    const stored = await this.writes.connection(this.preparation(), (device) =>
      withParams(connectionFor(device, machine, link), firmware),
    );
    if (stored && !this.importOnly()) {
      const patch = chosenMachineSettings(
        this.settings(),
        this.settingsStore.settings(),
      );
      if (Object.keys(patch).length > 0) {
        await storedOrReported(this.alert, () =>
          this.settingsCommands.change(patch),
        );
      }
    }
    this.saving.set(false);
    if (stored) {
      await this.hostModal?.dismiss(undefined, 'done');
    }
  }

  private announce(key: string, params?: Record<string, string>): void {
    this.announcer.announce(this.text(key, params));
  }
}

import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  readSanremoInfo,
  SanremoInfo,
} from '../../../classes/preparationDevice/sanremo/sanremo-discovery';
import { WIFI_FINDERS } from '../../../classes/preparationDevice/wifi-finders';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { footFlowsOf } from '../../../components/ui/page-foot/page-foot';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { environment } from '../../../environments/environment';
import { Sentence } from '../../../interfaces/i18n/sentence';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  FoundMachine,
  MachineLink,
  MachineValues,
} from '../../../services/machine-link.service';
import {
  BLUETOOTH_CONNECT_MS,
  BluetoothValues,
  TEMPERATURE_MS,
} from '../../../services/move2-reading';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  chosenMachineSettings,
  connectionFor,
  machineChoices,
  machineOfType,
  machinePageSections,
  machineReport,
  MachineSettingsChoice,
  machineSettingsOf,
  withParams,
  wizardSteps,
} from '../../../stores/preparations/machine-rules';
import { shownAddress } from '../../../stores/preparations/preparation-device-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import {
  SanremoFirmware,
  suggestedFirmware,
} from '../../../stores/sanremo/sanremo-machine-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BluetoothMachine } from './bluetooth-machine';
import {
  MachineAddressComponent,
  TakenAddress,
} from './machine-address.component';
import {
  ConnectedText,
  FirmwareQuestion,
  MachineDoneComponent,
  ReportRow,
} from './machine-done.component';
import { MachineNearbyComponent } from './machine-nearby.component';
import { MachineWifiSearchComponent } from './machine-wifi-search.component';
import { MachineWrites } from './machine-writes';

const LINK_KEYS = {
  wifi: 'PREPARATION_MACHINE_LINK_WIFI',
  bluetooth: 'PREPARATION_MACHINE_LINK_BLUETOOTH',
  import: 'PREPARATION_MACHINE_LINK_WIFI_IMPORT',
} as const;

/** No value, or none yet. */
const NO_VALUE = '–';

/** What the method will store of its machine, and what is known of that by now. */
interface ChosenLink {
  readonly url?: string;
  readonly bluetoothId?: string;
  readonly bluetoothName?: string;
  /** The address did not answer, and the user takes it all the same. */
  readonly isUnanswered?: boolean;
  /** What the machine calls itself. */
  readonly name?: string;
}

/** What a machine on the Wi-Fi has told; a number of it can be missing. */
interface WifiReport {
  readonly values?: MachineValues;
  readonly profiles?: number;
  /** Whether its last shot can be read; undefined until it has answered. */
  readonly hasShot?: boolean;
}

/**
 * "Connect machine": choose the machine, connect
 * it over Bluetooth or the Wi-Fi, and choose what to turn on for it. The
 * choice falls away when the method is the machine. Nothing is stored before
 * "Done"; closing leaves the method as it was. A machine over Bluetooth is
 * connected from its row on, so the user sees what it reports, and free again
 * with the end of the wizard: the brew connects it by itself.
 */
@Component({
  selector: 'app-machine-wizard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    MachineAddressComponent,
    MachineDoneComponent,
    MachineNearbyComponent,
    MachineWifiSearchComponent,
    SaveLineComponent,
    ThumbComponent,
    IonHeader,
    IonContent,
    IonFooter,
    IonIcon,
  ],
  providers: [BluetoothMachine],
  styleUrl: './machine-wizard.component.scss',
  templateUrl: './machine-wizard.component.html',
})
export class MachineWizardComponent {
  private readonly link = inject(MachineLink);
  protected readonly radio = inject(BluetoothMachine);
  private readonly writes = inject(MachineWrites);
  private readonly settingsStore = inject(SettingsStore);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly alert = inject(UIAlert);
  private readonly toast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly language = appLanguage();
  private readonly text = appText();
  private readonly injector = inject(Injector);
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'machine-wizard';

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** Beside the list of the methods instead of over everything; it ends with `closed`. */
  public readonly inPane = input(false, { transform: booleanAttribute });
  /** Whether a machine was connected. */
  public readonly closed = output<boolean>();

  private readonly fixed = computed(() =>
    machineOfType(this.preparation().type),
  );
  protected readonly steps = computed(() => wizardSteps(this.fixed()));
  private readonly index = signal(0);
  protected readonly step = computed(() => this.steps()[this.index()]);
  protected readonly stepNumber = computed(() => this.index() + 1);
  protected readonly isFirst = computed(() => this.index() === 0);

  protected readonly choices = computed(() =>
    machineChoices(environment.FEATURES_ACTIVE).map((type) => ({
      type,
      nameKey: `PREPARATION_DEVICE.TYPE.${type}`,
      linkKey: LINK_KEYS[machinePageSections(type).link],
      picture: pictureOf(type),
    })),
  );
  private readonly chosen = signal<PreparationDeviceType | undefined>(
    undefined,
  );
  protected readonly machine = computed(() => this.chosen() ?? this.fixed());
  protected readonly machineName = computed(() =>
    this.text(`PREPARATION_DEVICE.TYPE.${this.machine() ?? 'NONE'}`),
  );
  protected readonly largeText = largeTextOfApp();

  /** The method while the machine is chosen, then the machine. */
  protected readonly picture = computed(() =>
    pictureOf(this.step() === 'choose' ? undefined : this.machine()),
  );
  protected readonly headName = computed(() =>
    this.step() === 'choose' ? this.preparation().name : this.machineName(),
  );
  protected readonly headLines = computed(() => {
    const { name } = this.preparation();
    if (this.step() === 'choose') {
      return [[this.text('MACHINE_CONNECT.METHOD')]];
    }
    if (!this.fixed()) {
      return [[this.text('MACHINE_CONNECT.FOR', { name })]];
    }
    return [
      [
        name === this.machineName()
          ? this.text(LINK_KEYS[machinePageSections(this.machine()).link])
          : name,
      ],
    ];
  });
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
  /** The address that is asked now. */
  private readonly asking = signal<string | undefined>(undefined);
  protected readonly firmware = signal<SanremoFirmware>('standard');
  protected readonly firmwareQuestion = computed<FirmwareQuestion | undefined>(
    () => {
      if (!this.sanremo()) {
        return undefined;
      }
      const info = this.sanremoInfo();
      return {
        choice: this.firmware(),
        isDetected: info && info.youmod,
        isAsking: this.asking() !== undefined,
        standardLine: [
          this.text('SANREMO_MACHINE_FIRMWARE_STANDARD_HINT'),
          this.board(),
        ]
          .filter(Boolean)
          .join(' · '),
      };
    },
  );
  private readonly board = computed(() => {
    const version = this.sanremoInfo()?.board;
    return version ? this.text('SANREMO_MACHINE_BOARD', { version }) : '';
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

  private readonly link$ = signal<ChosenLink>({});
  private readonly wifiReport = signal<WifiReport>({});
  /** The temperature did not come right after the pressure; stays so once it has come. */
  private readonly isTemperatureLate = signal(false);
  /** The machine pressed in the search, as the phone names it. */
  protected readonly deviceName = computed(() => {
    const device = this.radio.machine();
    return device?.name || device?.id || '';
  });

  protected readonly said = computed<ConnectedText>(() => {
    const name = this.machineName();
    const { url, isUnanswered, name: own } = this.link$();
    const address = shownAddress(url);
    if (this.bluetooth()) {
      return this.saidOverBluetooth(name, this.deviceName());
    }
    if (isUnanswered) {
      return {
        title: this.text('MACHINE_CONNECT.SAVED_TITLE', { name }),
        text: this.text('MACHINE_CONNECT.SAVED_TEXT', { url: address }),
        sign: 'warning',
      };
    }
    return {
      title: this.sanremo()
        ? this.text('SANREMO_MACHINE_CONNECTED_TO', {
            name: this.sanremoInfo()?.name || own || name,
          })
        : this.text('PREPARATION_MACHINE_CONNECTED', { name }),
      text: [address, this.board()].filter(Boolean).join(' · '),
      sign: 'done',
    };
  });

  /** What it reports now, by which the user can tell that it is the right one. */
  protected readonly report = computed<ReportRow[] | undefined>(() => {
    if (this.link$().isUnanswered) {
      return undefined;
    }
    const { values, profiles, hasShot } = this.wifiReport();
    switch (machineReport(this.machine())) {
      case 'profiles':
        return [
          {
            key: 'PREPARATION_MACHINE_PROFILES',
            value: this.figure(profiles, ''),
            hint: 'MACHINE_CONNECT.ON_MACHINE',
          },
        ];
      case 'shot':
        return [
          {
            key: 'MACHINE_CONNECT.LAST_SHOT',
            value:
              hasShot === undefined
                ? NO_VALUE
                : this.text(
                    hasShot
                      ? 'MACHINE_CONNECT.READABLE'
                      : 'SANREMO_MACHINE_UNREADABLE',
                  ),
            hint: 'MACHINE_CONNECT.SHOTS_LATER',
          },
        ];
      default:
        return this.valueRows(this.bluetooth() ? this.radio.values() : values);
    }
  });
  protected readonly note = computed(() => {
    if (this.bluetooth()) {
      return 'MACHINE_CONNECT.COMPARE';
    }
    return machineReport(this.machine()) === 'values'
      ? 'MACHINE_CONNECT.ONLY_READ'
      : '';
  });

  protected readonly settings = signal<MachineSettingsChoice>(
    machineSettingsOf(this.settingsStore.settings()),
  );
  private readonly saving = signal(false);

  private readonly address = viewChild(MachineAddressComponent);
  private readonly wifiSearch = viewChild(MachineWifiSearchComponent);
  private readonly nearby = viewChild(MachineNearbyComponent);
  protected readonly head = viewChild(DetailHeadComponent);
  private readonly content = viewChild.required(IonContent);
  private readonly footLine = viewChild<
    SaveLineComponent,
    ElementRef<HTMLElement>
  >('footLine', { read: ElementRef });
  protected readonly footFlows = footFlowsOf(
    () => this.footLine()?.nativeElement,
    true,
  );

  /** The main button; none in the steps that go on with a row. */
  protected readonly main = computed(() => {
    if (this.step() === 'done') {
      return { label: 'PREPARATION_MACHINE_DONE', isBusy: this.saving() };
    }
    if (this.step() === 'choose' || this.bluetooth()) {
      return undefined;
    }
    const search = this.wifiSearch();
    return {
      label: search?.primary() ?? 'PREPARATION_MACHINE_CHECK',
      isBusy: search?.busy() ?? !!this.address()?.checking(),
    };
  });

  public constructor() {
    addIcons({ chevronBackOutline, chevronForwardOutline, closeOutline });
    // Each step starts with its heading, so a screen reader starts there too.
    effect(() => {
      this.step();
      this.focusTitle();
    });
    const waitsForTemperature = computed(
      () =>
        this.radio.state() === 'connected' &&
        this.radio.values()?.temperature === undefined,
    );
    effect((onCleanup) => {
      if (this.radio.state() !== 'connected') {
        this.isTemperatureLate.set(false);
      } else if (waitsForTemperature()) {
        const late = setTimeout(
          () => this.isTemperatureLate.set(true),
          TEMPERATURE_MS,
        );
        onCleanup(() => clearTimeout(late));
      }
    });
    // The machine pressed in the search is there: the last step.
    effect(() => {
      if (this.radio.state() === 'connected' && this.step() === 'connect') {
        const { id, name } = this.radio.machine();
        this.link$.set({ bluetoothId: id, bluetoothName: name });
        this.next();
        this.announcer.announce(
          this.text('PREPARATION_MACHINE_CONNECTED', {
            name: this.machineName(),
          }),
        );
      }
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

  /** The page with the wizard is left: nothing searches or stays connected behind it. */
  public rest(): void {
    this.radio.leave('page');
    this.nearby()?.rest();
  }

  /** The user is back at the wizard. */
  public comeBack(): void {
    this.radio.comeBack('page');
    this.nearby()?.comeBack();
  }

  protected choose(type: PreparationDeviceType): void {
    this.chosen.set(type);
    this.next();
  }

  private next(): void {
    this.index.update((index) => Math.min(index + 1, this.steps().length - 1));
    void this.content().scrollToTop();
  }

  protected back(): void {
    this.radio.letGo();
    if (this.index() === 0) {
      void this.leave(false);
      return;
    }
    this.index.update((index) => index - 1);
  }

  private async leave(isConnected: boolean): Promise<void> {
    this.closed.emit(isConnected);
    await this.hostModal?.dismiss(undefined, isConnected ? 'done' : 'cancel');
  }

  /** The address answered, or the user takes it anyway. */
  protected taken({ url, answered, name }: TakenAddress): void {
    this.link$.set({ url, isUnanswered: !answered, name });
    this.sanremoInfo.set(undefined);
    this.firmware.set('standard');
    this.wifiReport.set({});
    this.next();
    if (this.sanremo()) {
      void this.readSanremo(true);
    }
    if (answered) {
      void this.readReport();
    }
  }

  /** As the test on the page of the machine. */
  private async readReport(): Promise<void> {
    const machine = this.machine();
    const { url } = this.link$();
    const at = [
      this.preparation(),
      connectionFor(this.preparation().connectedPreparationDevice, machine, {
        url,
      }),
    ] as const;
    let told: WifiReport;
    switch (machineReport(machine)) {
      case 'profiles':
        told = { profiles: await this.link.profileCount(...at) };
        break;
      case 'shot':
        told = { hasShot: await this.link.lastShotReadable(...at) };
        break;
      default:
        told = { values: await this.link.readValues(...at) };
    }
    // The user may have gone back and taken another one meanwhile.
    if (this.machine() === machine && this.link$().url === url) {
      this.wifiReport.set(told);
    }
  }

  /** Asks the machine for its name, board and YOUmod; the first answer proposes the firmware. */
  protected async readSanremo(propose = false): Promise<void> {
    const url = this.link$().url;
    if (!url || this.asking() === url) {
      return;
    }
    this.asking.set(url);
    const info = await readSanremoInfo(url);
    // Another machine has been taken and asked meanwhile.
    if (this.asking() !== url) {
      return;
    }
    this.asking.set(undefined);
    if (!this.sanremo() || this.link$().url !== url) {
      return;
    }
    this.sanremoInfo.set(info);
    if (propose) {
      this.firmware.set(suggestedFirmware(info.youmod));
    }
  }

  /** A machine found over Bluetooth was pressed. */
  protected pick(machine: FoundMachine): void {
    const link = { bluetoothId: machine.id, bluetoothName: machine.name };
    this.radio.connect(
      machine,
      this.preparation(),
      connectionFor(
        this.preparation().connectedPreparationDevice,
        this.machine(),
        link,
      ),
    );
  }

  /** After the connection was lost in the last step. */
  protected reconnect(): void {
    this.radio.retry();
    this.focusTitle();
  }

  private saidOverBluetooth(name: string, device: string): ConnectedText {
    switch (this.radio.state()) {
      case 'connected':
        return {
          title: this.text('PREPARATION_MACHINE_CONNECTED', { name }),
          text: device,
          sign: 'done',
        };
      case 'connecting':
        return {
          title: this.text('MACHINE_CONNECT.CONNECTING', { name: device }),
          text: this.text('MACHINE_CONNECT.AT_MOST', {
            seconds: BLUETOOTH_CONNECT_MS / 1000,
          }),
          sign: 'busy',
        };
      default:
        return {
          title: this.text('MACHINE_CONNECT.LOST_TITLE'),
          text: this.text('MACHINE_CONNECT.LOST_TEXT', { name: device }),
          sign: 'warning',
        };
    }
  }

  private valueRows(values: BluetoothValues | undefined): ReportRow[] {
    return [
      {
        key: 'MACHINE_CONNECT.PRESSURE',
        value: this.figure(values?.pressure, 'bar', 1),
      },
      {
        key: 'MACHINE_CONNECT.TEMPERATURE',
        value: this.figure(values?.temperature, '°C'),
        hint: this.temperatureHint(values),
      },
    ];
  }

  /** The line, once shown, keeps its room, so nothing moves as the temperature comes. */
  private temperatureHint(values?: BluetoothValues): string | undefined {
    const isLate = !this.bluetooth() || this.isTemperatureLate();
    if (!values || !isLate) {
      return undefined;
    }
    if (values.temperature === undefined) {
      return 'MACHINE_CONNECT.NOT_YET';
    }
    return this.bluetooth() ? '' : undefined;
  }

  private figure(
    value: number | undefined,
    unit: string,
    decimals = 0,
  ): Sentence {
    return value === undefined
      ? NO_VALUE
      : [
          {
            number: numberText(value, this.language(), {
              min: decimals,
              max: decimals,
            }),
            unit,
          },
        ];
  }

  protected focusTitle(): void {
    focusAfterRender(this.injector, () =>
      document.getElementById('machine-wizard-title'),
    );
  }

  protected toTop(): void {
    void this.content().scrollToTop(300);
  }

  /** The main button at the foot. */
  protected act(): void {
    if (this.step() === 'done') {
      void this.done();
    } else if (this.searchable()) {
      this.wifiSearch()?.act();
    } else {
      void this.address()?.check();
    }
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
    // Free before it is stored: whoever brews with it next connects it anew.
    this.radio.rest();
    const { url, bluetoothId, bluetoothName } = this.link$();
    const link = { url, bluetoothId, bluetoothName };
    const firmware = this.sanremo() ? { firmware: this.firmware() } : {};
    const stored = await this.writes.connection(this.preparation(), (before) =>
      withParams(connectionFor(before, machine, link), firmware),
    );
    if (stored && !this.importOnly()) {
      const settings = this.settingsStore.settings();
      const patch = chosenMachineSettings(this.settings(), settings);
      if (Object.keys(patch).length > 0) {
        await storedOrReported(this.alert, () =>
          this.settingsCommands.change(patch),
        );
      }
    }
    this.saving.set(false);
    if (stored) {
      void this.toast.showInfoToast(
        this.text('MACHINE_CONNECT.SET_UP', { name: this.machineName() }),
        false,
      );
      await this.leave(true);
    } else if (this.bluetooth()) {
      this.radio.retry();
    }
  }
}

/** The picture of a method with this machine, of an espresso machine without one. */
function pictureOf(machine: PreparationDeviceType | undefined) {
  return preparationPicture(
    (machine as string as PREPARATION_TYPES) ?? PREPARATION_TYPES.PORTAFILTER,
  );
}

import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnDestroy,
  OnInit,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline, warningOutline } from 'ionicons/icons';

import { Device } from '@capacitor/device';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, Subscription, tap } from 'rxjs';

import { appTextScale } from '../../classes/angular/text-scale';
import {
  BluetoothTypes,
  isSensorPair,
  ScaleType,
  sleep,
} from '../../classes/devices';
import { storedOrReported } from '../../classes/storedOrReported';
import { BusyMarkComponent } from '../../components/ui/busy-mark/busy-mark.component';
import { SheetEdgeComponent } from '../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { isInSight } from '../../components/ui/sheet/in-sight';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import { PlainListDirective } from '../../directive/plain-list.directive';
import { KnownDeviceKind } from '../../interfaces/settings/iKnownBluetoothDevice';
import { Announcer } from '../../services/a11y/announcer.service';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { SearchAccess } from '../../services/search-access.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UILog } from '../../services/uiLog';
import { pluralKey } from '../../stores/core/plural-key';
import { DeviceState } from '../../stores/devices/device-state';
import { SensorPairs } from '../../stores/devices/sensor-pairs';
import { leaveTriedScale } from '../../stores/devices/tried-scale';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import {
  activeId,
  afterPickedSearch,
  ConnectProblem,
  deviceLine,
  knownDeviceRows,
  KnownDeviceStatus,
  phonePlatform,
  PickedSearchEvent,
  sameDevice,
  shortId,
} from '../../stores/settings/known-device-rules';
import {
  brandCommandDelay,
  replacedScalePatch,
} from '../../stores/settings/scale-role-rules';
import {
  SearchBlocked,
  SearchProblem,
  toldAnew,
} from '../../stores/settings/search-blocked-rules';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import {
  forgottenDevice,
  SettingsPatch,
} from '../../stores/settings/settings-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

/** A supported device the search reports. */
interface FoundDevice {
  id: string;
  type: string;
  name?: string;
}

/** A scale the chooser connected for "Add a second scale"; the page stores it once a role was chosen. */
export interface AddedScale {
  id: string;
  type: string;
  title: string;
}

/** A device the user picked; `found` when the search of the chooser reported it. */
export interface PickedDevice {
  id: string;
  type: string;
  name: string;
  title: string;
  /** The end of its id, which tells it from another of the same name (shortId). */
  short: string;
  found: boolean;
}

export type ChooserStep = 'waiting-start' | 'searching' | 'connecting';

export interface ChooserBusy {
  step: ChooserStep;
  /** The device with the end of its id, "Office · 5E08"; '' for none. */
  title: string;
}

export interface ChooserProblem {
  reason: ConnectProblem;
  device: PickedDevice;
  /** The device that was disconnected for the switch, to connect it again. */
  previous?: PickedDevice;
  /** Nothing could be searched. */
  blocked?: SearchBlocked;
}

/** How long the search for a picked device may take. */
export const PICKED_SEARCH_MS = 20_000;
/** How long connecting may take; Acaia scales need long. */
export const PICKED_CONNECT_MS = 30_000;
/** Android answers GATT 133 when connecting right after the scan stopped. */
export const ANDROID_SCAN_SETTLE_MS = 500;

/** Text size from which the foot of the chooser scrolls with its content. */
const FOOT_SCROLLS_FROM = 1.75;

/** Android up to 11 finds Bluetooth devices only with the location on. */
const LAST_SDK_WITH_LOCATION = 30;

/** A known device gets a word only where it differs from not being seen. */
const STATUS_KEYS: Partial<Record<KnownDeviceStatus, string>> = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  'in-range': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.IN_RANGE',
  'other-phone': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.OTHER_PHONE',
};

const STEP_KEYS: Record<ChooserStep, string> = {
  'waiting-start': 'BLUETOOTH_DEVICE_CHOOSER.STEP.WAITING_START',
  searching: 'BLUETOOTH_DEVICE_CHOOSER.STEP.SEARCHING',
  connecting: 'BLUETOOTH_DEVICE_CHOOSER.STEP.CONNECTING',
};

/** Why the search cannot run at all says `SearchBlocked`. */
const PROBLEM_KEYS: Partial<Record<ConnectProblem, string>> = {
  offline: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.OFFLINE',
  interrupted: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.INTERRUPTED',
  timeout: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.TIMEOUT',
  failed: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.FAILED',
  'no-pressure': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.NO_PRESSURE',
  'thermometer-set-up': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.THERMOMETER_SET_UP',
  'thermometer-already': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.THERMOMETER_ALREADY',
  'model-unread': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.MODEL_UNREAD',
  paused: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.PAUSED',
};

const CONNECTED_TRACKING: Record<KnownDeviceKind, string> = {
  [BluetoothTypes.SCALE]: BLUETOOTH_TRACKING.ACTIONS.SCALE_CONNECTED,
  [BluetoothTypes.PRESSURE]: BLUETOOTH_TRACKING.ACTIONS.PRESSURE_CONNECTED,
  [BluetoothTypes.TEMPERATURE]:
    BLUETOOTH_TRACKING.ACTIONS.TEMPERATURE_CONNECTED,
  [BluetoothTypes.TDS]: BLUETOOTH_TRACKING.ACTIONS.REFRACTOMETER_CONNECTED,
};

/** The settings that make `device` the one in use of its kind. */
function inUsePatch(kind: KnownDeviceKind, device: FoundDevice): SettingsPatch {
  switch (kind) {
    case BluetoothTypes.SCALE: {
      const type = device.type as ScaleType;
      const patch: SettingsPatch = { scale_id: device.id, scale_type: type };
      const delay = brandCommandDelay(type);
      if (delay !== undefined) {
        patch.bluetooth_command_delay = delay;
      }
      return patch;
    }
    case BluetoothTypes.PRESSURE:
      return {
        pressure_id: device.id,
        pressure_type: device.type,
      } as SettingsPatch;
    case BluetoothTypes.TEMPERATURE:
      return {
        temperature_id: device.id,
        temperature_type: device.type,
      } as SettingsPatch;
    default:
      return {
        refractometer_id: device.id,
        refractometer_type: device.type,
      } as SettingsPatch;
  }
}

/** A device in a sentence: its name and the end of its id, "Office · 5E08". */
export function named(device: Pick<PickedDevice, 'title' | 'short'>): string {
  return device.short ? `${device.title} · ${device.short}` : device.title;
}

function isKnownKind(
  type: BluetoothTypes | undefined,
): type is KnownDeviceKind {
  return (
    type === BluetoothTypes.SCALE ||
    type === BluetoothTypes.PRESSURE ||
    type === BluetoothTypes.TEMPERATURE ||
    type === BluetoothTypes.TDS
  );
}

@Component({
  selector: 'app-bluetooth-device-chooser-popover',
  templateUrl: './bluetooth-device-chooser-popover.component.html',
  styleUrls: ['./bluetooth-device-chooser-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Pills, cards and words of the redesigned pages.
  host: { class: 'bq-page' },
  imports: [
    FormsModule,
    NgTemplateOutlet,
    TranslatePipe,
    BusyMarkComponent,
    PlainListDirective,
    SheetEdgeComponent,
    SheetHeadComponent,
    IonContent,
    IonButton,
    IonRadioGroup,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonFooter,
  ],
})
export class BluetoothDeviceChooserPopoverComponent
  implements OnInit, OnDestroy
{
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly settings = inject(SettingsStore).settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly deviceState = inject(DeviceState);
  private readonly sensorPairs = inject(SensorPairs);
  private readonly injector = inject(Injector);
  protected readonly access = inject(SearchAccess);

  public static POPOVER_ID: string = 'bluetooth-device-chooser-popover';
  // Set through the modal's componentProps by whoever opens the chooser.
  public readonly bluetoothTypeSearch = input<BluetoothTypes>();
  /**
   * "Add a second scale": the scale in use is neither forgotten nor replaced;
   * the connected scale is handed back (`added`) and only its known device
   * is stored.
   */
  public readonly addScale = input(false);
  /** The scale "Switch device" replaces, when it is not the one in use (two scales). */
  public readonly replaceId = input<string>();

  private subscriptionToSearchDevices: Subscription;
  public readonly deviceSelection = signal('');
  /** All supported devices the search of the chooser reported. */
  public readonly foundDevices = signal<FoundDevice[]>([]);
  /** Undefined until the first search starts. */
  public readonly searchRunning = signal<boolean | undefined>(undefined);
  /** Why the search cannot find devices; the next look that finds nothing missing clears it. */
  public readonly searchHint = signal<SearchBlocked | undefined>(undefined);
  /** Android up to 11: the location must be on to find devices. */
  public readonly locationNeeded = signal(false);
  /** While the chooser waits for, searches or connects a picked device. */
  public readonly busy = signal<ChooserBusy | undefined>(undefined);
  public readonly problem = signal<ChooserProblem | undefined>(undefined);

  private readonly kind = computed(() => {
    const type = this.bluetoothTypeSearch();
    return isKnownKind(type) ? type : undefined;
  });

  private readonly connectedId = computed(() => {
    const kind = this.kind();
    return kind === undefined ? '' : this.deviceState.connectedId(kind);
  });

  /** The known devices of the kind; none for a machine, which is not remembered. */
  public readonly knownDevices = computed(() => {
    const kind = this.kind();
    if (kind === undefined) {
      return [];
    }
    const settings = this.settings();
    return knownDeviceRows(
      settings.known_bluetooth_devices ?? [],
      kind,
      settings,
      {
        connectedId: this.connectedId(),
        foundIds: this.foundDevices().map((device) => device.id),
        searching: this.searchRunning() === true,
        platform: phonePlatform(this.platform),
      },
    ).map((row) => {
      const key = STATUS_KEYS[row.status];
      return {
        ...row,
        ...deviceLine(
          row.title,
          row.short,
          [],
          key && (this.translate.instant(key) as string),
        ),
      };
    });
  });

  /** Found devices the chooser does not know yet, with the end of their id. */
  public readonly newDevices = computed(() => {
    const kind = this.kind();
    const known = this.knownDevices();
    const found = this.foundDevices();
    const ids = found.map((device) => device.id);
    return found
      .filter(
        (device) =>
          kind === undefined ||
          !known.some((row) =>
            sameDevice({ kind, id: row.id }, { kind, id: device.id }),
          ),
      )
      .map((device) => {
        const title = device.name || device.type;
        return {
          ...device,
          title,
          ...deviceLine(title, shortId(device.id, ids)),
        };
      });
  });

  /** The reason among the new devices; once only, so not below the card of a picked device that tells it. */
  public readonly shownHint = computed(() =>
    this.problem()?.blocked ? undefined : this.searchHint(),
  );

  /** A search ran its time without a new device; not when it could not search. */
  public readonly nothingFound = computed(
    () =>
      this.newDevices().length === 0 &&
      this.searchRunning() === false &&
      this.searchHint() === undefined &&
      !this.problem()?.blocked,
  );

  /** "Searching …" stands while a search runs that can find something. */
  public readonly searching = computed(
    () =>
      this.searchRunning() === true &&
      this.searchHint() === undefined &&
      this.busy()?.step !== 'waiting-start',
  );

  /** The wait for the saved devices was cancelled, before anything was searched. */
  private readonly waitCancelled = signal(false);

  /** Where the search found nothing, could not search or never began, the foot offers to search. */
  public readonly offersSearch = computed(
    () =>
      (this.nothingFound() ||
        this.searchHint() !== undefined ||
        (this.waitCancelled() && this.searchRunning() === undefined)) &&
      this.deviceSelection() === '',
  );

  private readonly activeRow = computed(() => {
    const replaced = this.replaceId();
    return this.knownDevices().find((row) =>
      replaced ? row.id === replaced : row.active,
    );
  });

  /** The scale with roles kept: "Switch device" hands the role over instead of forgetting first. */
  private keepsRoles(kind: KnownDeviceKind): boolean {
    return (
      kind === BluetoothTypes.SCALE &&
      Array.isArray(this.settings().scale_setups)
    );
  }

  /** The device the pick replaces: the scale named by `replaceId`, else the one in use. */
  private replacedId(kind: KnownDeviceKind): string {
    return this.addScale()
      ? ''
      : (this.replaceId() ?? activeId(this.settings(), kind));
  }

  /** Connecting another device of a kind in use disconnects that one. */
  public readonly switching = computed(() => {
    if (this.addScale()) {
      return false;
    }
    const active = this.activeRow();
    const selection = this.deviceSelection();
    return !!active && selection !== '' && active.id !== selection;
  });

  public readonly connectDisabled = computed(() => {
    const selection = this.deviceSelection();
    return (
      selection === '' ||
      this.busy() !== undefined ||
      // What can be done about this one stands in its card.
      this.problem()?.device.id === selection ||
      this.activeRow()?.id === selection
    );
  });

  public readonly busyKey = computed(() => {
    const busy = this.busy();
    return busy ? STEP_KEYS[busy.step] : '';
  });

  /** Device and previous device of the problem as named in its sentences. */
  public readonly problemNames = computed(() => {
    const problem = this.problem();
    return problem
      ? {
          device: named(problem.device),
          previous: problem.previous && named(problem.previous),
        }
      : undefined;
  });

  /** Trying again would not give the device a pressure sensor. */
  public readonly canRetry = computed(() => {
    const reason = this.problem()?.reason;
    return (
      reason !== 'no-pressure' &&
      reason !== 'thermometer-set-up' &&
      reason !== 'thermometer-already'
    );
  });

  public readonly problemKey = computed(() => {
    const problem = this.problem();
    return problem ? PROBLEM_KEYS[problem.reason] : '';
  });

  private readonly problemText =
    viewChild<ElementRef<HTMLElement>>('problemText');
  private readonly busyText = viewChild<ElementRef<HTMLElement>>('busyText');
  private readonly head = viewChild<
    SheetHeadComponent,
    ElementRef<HTMLElement>
  >(SheetHeadComponent, { read: ElementRef });
  private readonly radios = viewChildren<
    IonRadio,
    ElementRef<HTMLIonRadioElement>
  >(IonRadio, { read: ElementRef });

  private readonly end = viewChild<ElementRef<HTMLElement>>('end');
  /** Nothing of the content lies below the foot, else a line tells it. */
  protected readonly atEnd = isInSight(() => this.end()?.nativeElement);

  private readonly textScale = appTextScale();
  /**
   * The foot stays in view up to large text; from there it scrolls with the
   * devices, which would else have little room above it.
   */
  protected readonly footScrolls = computed(
    () => this.textScale() >= FOOT_SCROLLS_FROM,
  );

  /** Each pick counts up; a step of an older pick ends without effect. */
  private attempt = 0;
  private endPickedSearch?: () => void;
  private connectingId?: string;
  /** Ends what a device of two sensors is set up as besides the pick. */
  private pairing?: AbortController;
  private current?: { device: PickedDevice; previous?: PickedDevice };
  /** The scale the chooser asked the Bluetooth service to try; see ngOnDestroy. */
  private triedScale?: string;
  /** The scale connected before the first one was tried. */
  private scaleBefore?: string;
  private handedOver = false;

  constructor() {
    addIcons({ refreshOutline, warningOutline });
    this.access.returned
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.lookAgain());
    // The file picker of an import pauses the app too; nothing connects behind the user's back.
    this.platform.pause
      ?.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => {
        const current = this.current;
        if (this.busy() && current) {
          this.stopAttempt();
          this.showProblem('paused', current.device, current.previous);
        }
      });
  }

  public async ngOnInit() {
    void this.readLocationNeeded();
    // The start connection scans and connects the saved devices; a search of the chooser would take its scan.
    if (this.deviceState.startConnectionRunning()) {
      const attempt = this.attempt;
      this.setBusy('waiting-start', undefined);
      await this.deviceState.startConnectionDone();
      if (attempt !== this.attempt) {
        return;
      }
      this.busy.set(undefined);
    }
    // Opening asks for no access: what is missing is told first, with its button.
    await this.searchDevices(() => this.access.read());
  }

  private async readLocationNeeded(): Promise<void> {
    if (!this.platform.is('android')) {
      return;
    }
    try {
      const { androidSDKVersion } = await Device.getInfo();
      this.locationNeeded.set(
        androidSDKVersion !== undefined &&
          androidSDKVersion <= LAST_SDK_WITH_LOCATION,
      );
    } catch {
      // Without the version the hint about the location is left out.
    }
  }

  public research(fromFoot = false) {
    this.deviceSelection.set('');
    this.foundDevices.set([]);
    void this.searchDevices(undefined, fromFoot);
  }

  /** Asks for what is missing, if `look` does, and returns why the search cannot find devices then. */
  private async checkAccess(
    look = () => this.access.ask(),
  ): Promise<SearchBlocked | undefined> {
    const problem = await (this.platform.is('ios')
      ? this.uiAlert.withLoadingSpinner(look)
      : look());
    return problem && this.access.told(problem);
  }

  /** "Search again", or what helps where nothing can be searched. */
  public searchAgain() {
    if (!this.sentToSettings(this.searchHint())) {
      this.research(true);
    }
  }

  /** The same for the picked device. */
  public tryAgain() {
    if (!this.sentToSettings(this.problem()?.blocked)) {
      void this.retry();
    }
  }

  /** Only where Android asks no more; anything else a new search asks for or finds. */
  private sentToSettings(blocked: SearchBlocked | undefined): boolean {
    if (blocked?.action !== 'settings') {
      return false;
    }
    void this.access.openSettings();
    return true;
  }

  /**
   * Back in the app, where the user may have allowed what was missing: searches
   * on by itself then, else the reason is told anew if it changed. Asks nothing.
   */
  private async lookAgain() {
    const hint = this.searchHint();
    const problem = this.problem();
    if (this.busy() || (!hint && !problem?.blocked)) {
      return;
    }
    const found = await this.access.read();
    if (hint !== this.searchHint() || problem !== this.problem()) {
      return;
    }
    const blocked = found && this.access.told(found);
    this.announceChange(problem?.blocked ?? hint, blocked);
    this.setHint(hint && blocked);
    if (problem?.blocked) {
      if (blocked) {
        this.problem.set({ ...problem, reason: blocked.reason, blocked });
      } else {
        await this.retry();
      }
    } else if (!blocked) {
      // Not started by the user: what is selected stays so.
      this.foundDevices.set([]);
      await this.searchDevices(undefined, this.footFocused());
    }
  }

  private footFocused(): boolean {
    return !!document.activeElement?.closest('.chooser-research');
  }

  private announceChange(
    before: SearchBlocked | undefined,
    now: SearchBlocked | undefined,
  ) {
    const changed = toldAnew(before, now);
    if (changed) {
      this.announce(changed.said);
    }
  }

  private setHint(hint: SearchBlocked | undefined) {
    if (this.searchHint() && !hint) {
      // That search could not run: its end does not mean that nothing was found.
      this.searchRunning.set(undefined);
    }
    this.searchHint.set(hint);
  }

  private announce(key: string, params?: Record<string, string>) {
    this.announcer.announce(this.translate.instant(key, params));
  }

  /** "Search finished, 2 new devices"; with none, what to check. */
  private announceSearchDone() {
    const count = this.newDevices().length;
    if (count > 0) {
      this.announce(
        pluralKey(
          'BLUETOOTH_DEVICE_CHOOSER.SEARCH_DONE',
          count,
          this.translate.getCurrentLang() ?? 'en',
        ),
        { count: String(count) },
      );
      return;
    }
    const { title, tips } = this.nothingFoundTips();
    this.announcer.announce(
      [title, ...tips]
        .map((key) => this.translate.instant(key) as string)
        .join(' '),
    );
  }

  /** What to check when nothing was found, in the order shown. */
  public readonly nothingFoundTips = computed(() => ({
    title: 'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND',
    tips: [
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_NEARBY',
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_OTHER_APP',
      ...(this.locationNeeded()
        ? ['BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_LOCATION']
        : []),
    ],
  }));

  /** `fromFoot`: the button in the foot started it, which a running search takes away. */
  private async searchDevices(
    look?: () => Promise<SearchProblem | undefined>,
    fromFoot = false,
  ) {
    const attempt = this.attempt;
    const hint = await this.checkAccess(look);
    if (attempt !== this.attempt) {
      // Closed, or a device was picked: a scan from now on would never end or disturb it.
      return;
    }
    this.setHint(hint);
    if (hint) {
      this.announce(hint.said);
    } else {
      this.announce('BLUETOOTH_DEVICE_CHOOSER.SEARCHING');
    }
    this.destroySearchSubscription();

    if (hint?.reason === 'permission') {
      // The native scan would find nothing and ask for the permission once more by
      // itself. A sensor in use as the other kind shows without a scan.
      const connected = this.bleManager.connectedAsOther(
        this.bluetoothTypeSearch(),
      );
      if (connected) {
        this.foundDevices.set([connected]);
      }
      return;
    }
    // Searched even with Bluetooth off: an iPhone may report it late, and a device that is found still shows.
    this.searchRunning.set(true);
    this.subscriptionToSearchDevices = this.bleManager
      .scanForDevicesAndReport(this.bluetoothTypeSearch())
      .pipe(
        // complete comes only when a search ran to its end, not when it is stopped by closing or searching again.
        tap({
          complete: () => {
            if (this.searchHint() === undefined) {
              this.announceSearchDone();
            }
          },
        }),
        finalize(() => {
          this.searchRunning.set(false);
        }),
      )
      .subscribe({
        // A scan of another caller (start, reconnect) took over the native scan and ended this search.
        error: () => undefined,
        next: (_device: FoundDevice) => {
          this.foundDevices.update((_devices) => [..._devices, _device]);
        },
      });
    if (fromFoot && !this.offersSearch()) {
      focusAfterRender(this.injector, () => this.title());
    }
  }

  // Ending the subscription stops the native scan only while this search still owns it.
  private destroySearchSubscription() {
    this.subscriptionToSearchDevices?.unsubscribe();
    this.subscriptionToSearchDevices = undefined;
  }

  public ngOnDestroy() {
    this.stopAttempt();
    this.destroySearchSubscription();
    // A scale tried and not handed over is no longer wanted.
    if (this.triedScale && !this.handedOver) {
      if (this.addScale()) {
        this.leaveAdded(this.triedScale);
      } else {
        this.bleManager.endScaleTrial();
      }
    }
  }

  /** The scale tried is not kept: the one from before is connected again. */
  private leaveAdded(id: string) {
    leaveTriedScale(
      this.bleManager,
      this.settings(),
      id,
      this.scaleBefore,
    ).catch((error: unknown) =>
      this.uiLog.error('The scale tried could not be left', error),
    );
  }

  public async close() {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
    );
  }

  /** The button: selecting a device alone never searches, connects or disconnects. */
  public async connect() {
    const selection = this.deviceSelection();
    if (this.bluetoothTypeSearch() === BluetoothTypes.MACHINE) {
      await this.chooseMachine(selection);
      return;
    }
    const device = this.picked(selection);
    if (device && !this.connectDisabled()) {
      await this.connectPicked(device, undefined);
    }
  }

  /** The machine is handed back to the caller, which connects it itself. */
  private async chooseMachine(selection: string) {
    const choosenDevice = this.foundDevices().find(
      (_device) => _device.id === selection,
    );
    if (!choosenDevice) {
      await this.close();
      return;
    }
    await this.uiAlert.showLoadingSpinner();
    this.modalController.dismiss(
      {
        dismissed: true,
        device: choosenDevice,
      },
      undefined,
      BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
    );
    await this.uiAlert.hideLoadingSpinner();
  }

  public async retry() {
    const problem = this.problem();
    if (problem) {
      await this.connectPicked(
        { ...problem.device, found: false },
        problem.previous,
      );
    }
  }

  public async reconnectPrevious() {
    const previous = this.problem()?.previous;
    const kind = this.kind();
    // A connected device is never searched again: it no longer advertises.
    // The one stored as in use may be disconnected (two scales keep their roles).
    const connected = this.connectedId();
    if (
      previous &&
      kind !== undefined &&
      (connected === '' ||
        !sameDevice({ kind, id: previous.id }, { kind, id: connected }))
    ) {
      this.deviceSelection.set(previous.id);
      await this.connectPicked({ ...previous, found: false }, undefined);
    }
  }

  public cancel() {
    if (this.busy()?.step === 'waiting-start') {
      this.waitCancelled.set(true);
    }
    this.stopAttempt();
    this.busy.set(undefined);
    this.problem.set(undefined);
    // The card goes with its button: on to the device it was about.
    focusAfterRender(this.injector, () => this.chosenRadio() ?? this.title());
  }

  private chosenRadio(): HTMLElement | undefined {
    const selection = this.deviceSelection();
    return this.radios().find(
      ({ nativeElement: radio }) =>
        selection !== '' && radio.value === selection,
    )?.nativeElement;
  }

  private title(): HTMLElement | null | undefined {
    return this.head()?.nativeElement.querySelector('h1');
  }

  private picked(id: string): PickedDevice | undefined {
    const found = this.foundDevices().find((device) => device.id === id);
    const known = this.knownDevices().find((row) => row.id === id);
    if (id === '' || (!found && !known)) {
      return undefined;
    }
    const name = found?.name || '';
    return {
      id,
      type: found?.type ?? known?.type ?? '',
      name,
      title: known?.title || name || found?.type || '',
      short: this.shortIdOf(id),
      found: !!found,
    };
  }

  /** As the rows show it; a found device among the others found. */
  private shortIdOf(id: string): string {
    return (
      this.knownDevices().find((row) => row.id === id)?.short ??
      shortId(
        id,
        this.foundDevices().map((device) => device.id),
      )
    );
  }

  private pickedActive(): PickedDevice | undefined {
    const active = this.activeRow();
    return active
      ? {
          id: active.id,
          type: active.type,
          name: '',
          title: active.title,
          short: active.short,
          found: false,
        }
      : undefined;
  }

  private setBusy(step: ChooserStep, device: PickedDevice | undefined) {
    const title = device ? named(device) : '';
    if (device && !this.busy()) {
      // The button that started it is locked or gone with its card.
      focusAfterRender(this.injector, () => this.busyText()?.nativeElement);
    }
    this.busy.set({ step, title });
    this.announce(STEP_KEYS[step], { name: title });
  }

  private showProblem(
    reason: ConnectProblem,
    device: PickedDevice,
    previous?: PickedDevice,
    blocked?: SearchBlocked,
  ) {
    this.busy.set(undefined);
    this.problem.set({ reason, device, previous, blocked });
    this.announce(blocked?.said ?? PROBLEM_KEYS[reason], {
      name: named(device),
    });
    // The message first, so that a screen reader reads it before the buttons; Tab goes on to "Try again".
    focusAfterRender(this.injector, () => this.problemText()?.nativeElement);
  }

  /** Ends the search or connecting of the current pick; nothing is connected after it. */
  private stopAttempt() {
    this.attempt++;
    this.pairing?.abort();
    this.current = undefined;
    this.endPickedSearch?.();
    if (this.connectingId) {
      void this.bleManager.disconnectById(this.connectingId, this.kind());
      this.connectingId = undefined;
    }
  }

  /**
   * A known device is connected only after a scan found it again: connecting
   * without a scan before failed on many phones. Switching disconnects the
   * device in use first, the app never holds two of a kind.
   * `previous` is a device an earlier switch already disconnected.
   */
  private async connectPicked(
    device: PickedDevice,
    previous: PickedDevice | undefined,
  ) {
    const kind = this.kind();
    if (kind === undefined) {
      return;
    }
    this.stopAttempt();
    const attempt = this.attempt;
    const stale = () => attempt !== this.attempt;
    const pairing = (this.pairing = new AbortController());
    this.current = { device, previous };
    this.problem.set(undefined);
    this.destroySearchSubscription();

    let hit: FoundDevice | undefined = device.found ? device : undefined;
    if (!hit) {
      if (this.deviceState.startConnectionRunning()) {
        this.setBusy('waiting-start', device);
        await this.deviceState.startConnectionDone();
        if (stale()) {
          return;
        }
      }
      const hint = await this.checkAccess();
      if (stale()) {
        return;
      }
      this.setHint(hint);
      if (hint) {
        this.showProblem(hint.reason, device, previous, hint);
        return;
      }
      this.setBusy('searching', device);
      const result = await this.searchPicked(kind, device.id);
      if (stale()) {
        return;
      }
      if (typeof result === 'string') {
        this.showProblem(result, device, previous);
        return;
      }
      hit = result;
    }

    this.setBusy('connecting', device);
    if (this.platform.is('android')) {
      await sleep(ANDROID_SCAN_SETTLE_MS);
      if (stale()) {
        return;
      }
    }
    const oldId = this.replacedId(kind);
    const switched =
      oldId !== '' && !sameDevice({ kind, id: oldId }, { kind, id: hit.id });
    if (kind === BluetoothTypes.SCALE) {
      // The one scale the app holds: wanting the new one ends the reconnecting of any other.
      this.bleManager.useScale(hit.id, true);
      if (!this.triedScale) {
        this.scaleBefore = this.bleManager.getScale()?.device_id;
      }
      this.triedScale = hit.id;
      await this.leaveOtherScale(oldId, hit.id);
      if (stale()) {
        return;
      }
    }
    if (switched) {
      const old = this.pickedActive();
      // Forgetting first ends the reconnecting of the old device; a scale with a role keeps it until the new one connected.
      const forgotten =
        this.keepsRoles(kind) ||
        (await storedOrReported(this.uiAlert, () =>
          this.settingsCommands.change(forgottenDevice(kind)),
        ));
      if (stale()) {
        return;
      }
      if (!forgotten) {
        this.showProblem('failed', device, previous);
        return;
      }
      // From here on the old device is left; a pause or failure offers it again.
      previous = old;
      this.current = { device, previous };
      await this.disconnectInUse(kind, oldId);
      if (stale()) {
        return;
      }
    }

    this.connectingId = hit.id;
    const connection = await this.bleManager.connectPickedDevice(
      kind,
      hit.type,
      hit.id,
      PICKED_CONNECT_MS,
    );
    if (stale()) {
      return;
    }
    if (connection === 'no-pressure') {
      const instead = await this.sensorPairs.useAsThermometer(
        { ...hit, title: named(device) },
        pairing.signal,
      );
      if (stale()) {
        return;
      }
      this.connectingId = undefined;
      await this.bleManager.disconnectById(hit.id, kind);
      this.showProblem(instead, device, previous);
      return;
    }
    this.connectingId = undefined;
    if (connection !== 'connected') {
      this.showProblem(connection, device, previous);
      return;
    }
    this.current = undefined;
    if (this.addScale()) {
      await this.handOverAdded(kind, hit, device.title);
      return;
    }
    await this.storeConnected(kind, hit, oldId);
    if (kind === BluetoothTypes.SCALE) {
      this.bleManager.useScale(hit.id);
      this.handedOver = true;
    }
    if (isSensorPair(hit.type)) {
      await this.sensorPairs.offerOther(
        kind,
        { ...hit, title: named(device) },
        pairing.signal,
      );
    }
    // Closed meanwhile by a swipe or a tap beside it, there is no sheet left to close.
    if (stale()) {
      return;
    }
    this.busy.set(undefined);
    await this.close();
  }

  /**
   * A scale connected besides the one replaced (two scales, or while adding)
   * is disconnected quietly: the app holds one scale. It keeps its role.
   */
  private async leaveOtherScale(oldId: string, newId: string) {
    const connected = this.bleManager.getScale();
    const id = connected?.device_id ?? '';
    const kind = BluetoothTypes.SCALE;
    if (
      id !== '' &&
      !sameDevice({ kind, id }, { kind, id: newId }) &&
      (oldId === '' || !sameDevice({ kind, id }, { kind, id: oldId }))
    ) {
      await this.bleManager.disconnect(id, false);
    }
  }

  /** Stores only the known device and hands the scale back for its role. */
  private async handOverAdded(
    kind: KnownDeviceKind,
    hit: FoundDevice,
    title: string,
  ) {
    const attempt = this.attempt;
    await this.storeConnected(kind, hit, '', {});
    // Closed meanwhile, which left the scale again: nobody asks for its role.
    if (attempt !== this.attempt) {
      return;
    }
    this.handedOver = true;
    this.busy.set(undefined);
    const added: AddedScale = { id: hit.id, type: hit.type, title };
    const handed = await this.modalController
      .dismiss(
        { dismissed: true, added },
        undefined,
        BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      )
      .catch(() => false);
    // A swipe was closing the sheet already, without the scale.
    if (!handed) {
      this.leaveAdded(hit.id);
    }
  }

  /** A device without a device object may still be connecting natively; disconnecting by id ends that. */
  private async disconnectInUse(kind: KnownDeviceKind, id: string) {
    const bt = this.bleManager;
    const inUse: Record<
      KnownDeviceKind,
      [unknown, (id: string, toast: boolean) => Promise<boolean>]
    > = {
      [BluetoothTypes.SCALE]: [bt.getScale(), (i, t) => bt.disconnect(i, t)],
      [BluetoothTypes.PRESSURE]: [
        bt.getPressureDevice(),
        (i, t) => bt.disconnectPressureDevice(i, t),
      ],
      [BluetoothTypes.TEMPERATURE]: [
        bt.getTemperatureDevice(),
        (i, t) => bt.disconnectTemperatureDevice(i, t),
      ],
      [BluetoothTypes.TDS]: [
        bt.getRefractometerDevice(),
        (i, t) => bt.disconnectRefractometerDevice(i, t),
      ],
    };
    const [connected, disconnect] = inUse[kind];
    // Of two scales the connected one may be the other scale.
    const scaleId = (connected as { device_id?: string } | null)?.device_id;
    const other =
      kind === BluetoothTypes.SCALE &&
      !!scaleId &&
      !sameDevice({ kind, id: scaleId }, { kind, id });
    if (connected && !other) {
      await disconnect(id, false);
    } else {
      await bt.disconnectById(id, kind);
    }
  }

  /**
   * Waits for the picked device in the search of its kind. Resolves with the
   * device, the problem, or undefined when the pick was stopped.
   */
  private searchPicked(
    kind: KnownDeviceKind,
    id: string,
  ): Promise<FoundDevice | ConnectProblem | undefined> {
    return new Promise((resolve) => {
      let restarted = false;
      let done = false;
      let search: Subscription | undefined;
      const finish = (result: FoundDevice | ConnectProblem | undefined) => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        this.endPickedSearch = undefined;
        // Stops the native scan while this search still owns it.
        search?.unsubscribe();
        resolve(result);
      };
      const next = (event: PickedSearchEvent, device?: FoundDevice) => {
        const step = afterPickedSearch(event, restarted);
        if (step === 'restart') {
          restarted = true;
          start();
        } else {
          finish(step === 'found' ? device : step);
        }
      };
      const start = () => {
        search = this.bleManager.scanForDevicesAndReport(kind).subscribe({
          next: (found: FoundDevice) => {
            if (sameDevice({ kind, id: found.id }, { kind, id })) {
              next('found', found);
            }
          },
          error: () => next('displaced'),
          complete: () => next('ended'),
        });
        if (done) {
          search.unsubscribe();
        }
      };
      const timer = setTimeout(() => next('timeout'), PICKED_SEARCH_MS);
      this.endPickedSearch = () => finish(undefined);
      start();
    });
  }

  /**
   * Only a device that connected is stored; when that fails it stays
   * connected and the user is told. A scale with a role hands it to the new
   * one (`oldId` replaced); `patch` overrides what is stored as in use.
   */
  private async storeConnected(
    kind: KnownDeviceKind,
    device: FoundDevice,
    oldId: string,
    patch?: SettingsPatch,
  ) {
    this.uiAnalytics.trackEvent(
      BLUETOOTH_TRACKING.TITLE,
      CONNECTED_TRACKING[kind],
      device.type,
    );
    if (kind === BluetoothTypes.SCALE) {
      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.SCALE.CATEGORY,
        device.type,
      );
    }
    await storedOrReported(this.uiAlert, () =>
      this.settingsCommands.connected(
        patch ?? this.connectedPatch(kind, device, oldId),
        {
          kind,
          type: device.type,
          id: device.id,
          name: device.name ?? '',
          platform: phonePlatform(this.platform),
        },
        Math.floor(Date.now() / 1000),
      ),
    );
    if (kind === BluetoothTypes.TDS) {
      await this.enableTdsParameter();
    } else if (
      (device.type as ScaleType) === ScaleType.SKALE ||
      (device.type as ScaleType) === ScaleType.DECENT
    ) {
      await this.blinkLed();
    }
  }

  /** A scale with a role hands it to the new one; anything else becomes the device in use. */
  private connectedPatch(
    kind: KnownDeviceKind,
    device: FoundDevice,
    oldId: string,
  ): SettingsPatch {
    const handedOver =
      this.keepsRoles(kind) && oldId !== ''
        ? replacedScalePatch(this.settings(), oldId, device.id, device.type)
        : undefined;
    return handedOver ?? inUsePatch(kind, device);
  }

  /** Only the Skale and the Decent scale have an LED. */
  private async blinkLed() {
    for (let i = 0; i < 5; i++) {
      await sleep(1000);
      const connectedScale = this.bleManager.getScale();
      if (connectedScale !== null && connectedScale !== undefined) {
        try {
          connectedScale.setLed(true, true);
        } catch {
          // The LED is a hint only.
        }
        break;
      }
    }
  }

  /** Each write that fails is reported; the device stays connected. */
  private async enableTdsParameter() {
    if (this.settings().manage_parameters.tds === false) {
      await storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change({ manage_parameters: { tds: true } }),
      );
    }
    await storedOrReported(this.uiAlert, () =>
      this.uiAlert.withLoadingSpinner(() =>
        this.preparationCommands.showTdsEverywhere(),
      ),
    );
  }
}

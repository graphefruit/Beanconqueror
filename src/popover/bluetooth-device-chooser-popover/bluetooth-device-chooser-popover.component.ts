import {
  afterNextRender,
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
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSpinner,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, Subscription, tap } from 'rxjs';

import { BluetoothTypes, ScaleType, sleep } from '../../classes/devices';
import { storedOrReported } from '../../classes/storedOrReported';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import BLUETOOTH_TRACKING from '../../data/tracking/bluetoothTracking';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import {
  KnownDeviceKind,
  KnownDevicePlatform,
} from '../../interfaces/settings/iKnownBluetoothDevice';
import { FormatDatePipe } from '../../pipes/formatDate';
import { Announcer } from '../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { DeviceState } from '../../stores/devices/device-state';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import {
  activeId,
  afterPickedSearch,
  ConnectProblem,
  knownDeviceRows,
  PickedSearchEvent,
  sameDevice,
} from '../../stores/settings/known-device-rules';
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

/** A device the user picked; `found` when the search of the chooser reported it. */
export interface PickedDevice {
  id: string;
  type: string;
  name: string;
  title: string;
  found: boolean;
}

export type ChooserStep = 'waiting-start' | 'searching' | 'connecting';

export interface ChooserBusy {
  step: ChooserStep;
  title: string;
}

export interface ChooserProblem {
  reason: ConnectProblem;
  device: PickedDevice;
  /** The device that was disconnected for the switch, to connect it again. */
  previous?: PickedDevice;
}

/** How long the search for a picked device may take. */
export const PICKED_SEARCH_MS = 20_000;
/** How long connecting may take; Acaia scales need long. */
export const PICKED_CONNECT_MS = 30_000;
/** Android answers GATT 133 when connecting right after the scan stopped. */
export const ANDROID_SCAN_SETTLE_MS = 500;

const PERMISSION_MISSING = 'BLUETOOTH_DEVICE_CHOOSER_HINT.PERMISSION_MISSING';

const STATUS_KEYS = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  'in-range': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.IN_RANGE',
  searching: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.SEARCHING',
  'not-found': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
  'other-phone': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.OTHER_PHONE',
} as const;

const STEP_KEYS: Record<ChooserStep, string> = {
  'waiting-start': 'BLUETOOTH_DEVICE_CHOOSER.STEP.WAITING_START',
  searching: 'BLUETOOTH_DEVICE_CHOOSER.STEP.SEARCHING',
  connecting: 'BLUETOOTH_DEVICE_CHOOSER.STEP.CONNECTING',
};

const PROBLEM_KEYS: Record<ConnectProblem, string> = {
  offline: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.OFFLINE',
  interrupted: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.INTERRUPTED',
  'bluetooth-off': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.BLUETOOTH_OFF',
  permission: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.PERMISSION',
  timeout: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.TIMEOUT',
  failed: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.FAILED',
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
      if (
        type === ScaleType.DIFLUIDMICROBALANCE ||
        type === ScaleType.DIFLUIDMICROBALANCETI
      ) {
        // The DiFluid scales miss commands sent close together, e.g. a reset.
        patch.bluetooth_command_delay = 300;
      } else if (type === ScaleType.FELICITA) {
        patch.bluetooth_command_delay = 100;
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

/** Ionic keeps a new card hidden until it has rendered it, and a hidden element takes no focus. */
function focusWhenShown(element: HTMLElement | undefined, frames = 30) {
  element?.focus();
  if (element && document.activeElement !== element && frames > 0) {
    requestAnimationFrame(() => focusWhenShown(element, frames - 1));
  }
}

@Component({
  selector: 'app-bluetooth-device-chooser-popover',
  templateUrl: './bluetooth-device-chooser-popover.component.html',
  styleUrls: ['./bluetooth-device-chooser-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    FormatDatePipe,
    IonHeader,
    IonContent,
    IonButton,
    HeaderComponent,
    HeaderButtonComponent,
    IonCard,
    IonCardContent,
    IonRadioGroup,
    IonItem,
    IonRadio,
    IonSpinner,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class BluetoothDeviceChooserPopoverComponent
  implements OnInit, OnDestroy
{
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly settings = inject(SettingsStore).settings;
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly deviceState = inject(DeviceState);
  private readonly injector = inject(Injector);

  public static POPOVER_ID: string = 'bluetooth-device-chooser-popover';
  // Set through the modal's componentProps by whoever opens the chooser.
  public readonly bluetoothTypeSearch = input<BluetoothTypes>();

  private subscriptionToSearchDevices: Subscription;
  public readonly deviceSelection = signal('');
  /** All supported devices the search of the chooser reported. */
  public readonly foundDevices = signal<FoundDevice[]>([]);
  /** Undefined until the first search starts. */
  public readonly searchRunning = signal<boolean | undefined>(undefined);
  /** Text key of why the search cannot find devices; the next search that passes the checks clears it. */
  public readonly searchHint = signal<string | undefined>(undefined);
  /** While the chooser waits for, searches or connects a picked device. */
  public readonly busy = signal<ChooserBusy | undefined>(undefined);
  public readonly problem = signal<ChooserProblem | undefined>(undefined);

  protected readonly dateFormat = computed(() => this.settings().date_format);

  private readonly kind = computed(() => {
    const type = this.bluetoothTypeSearch();
    return isKnownKind(type) ? type : undefined;
  });

  private readonly activeConnected = computed(() => {
    switch (this.kind()) {
      case BluetoothTypes.SCALE:
        return this.deviceState.scaleConnected();
      case BluetoothTypes.PRESSURE:
        return this.deviceState.pressureConnected();
      case BluetoothTypes.TEMPERATURE:
        return this.deviceState.temperatureConnected();
      case BluetoothTypes.TDS:
        return !!this.deviceState.refractometerDevice();
      default:
        return false;
    }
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
        activeConnected: this.activeConnected(),
        foundIds: this.foundDevices().map((device) => device.id),
        searching: this.searchRunning() === true,
        platform: this.phonePlatform(),
      },
    ).map((row) => ({ ...row, statusKey: STATUS_KEYS[row.status] }));
  });

  /** Found devices the chooser does not know yet. */
  public readonly newDevices = computed(() => {
    const kind = this.kind();
    const known = this.knownDevices();
    return this.foundDevices().filter(
      (device) =>
        kind === undefined ||
        !known.some((row) =>
          sameDevice({ kind, id: row.id }, { kind, id: device.id }),
        ),
    );
  });

  public readonly nothingFound = computed(
    () => this.newDevices().length === 0 && this.searchRunning() === false,
  );

  private readonly activeRow = computed(() =>
    this.knownDevices().find((row) => row.active),
  );

  /** Connecting another device of a kind in use disconnects that one. */
  public readonly switching = computed(() => {
    const active = this.activeRow();
    return !!active && active.id !== this.deviceSelection();
  });

  public readonly connectDisabled = computed(() => {
    const selection = this.deviceSelection();
    return (
      selection === '' ||
      this.busy() !== undefined ||
      this.activeRow()?.id === selection
    );
  });

  public readonly busyKey = computed(() => {
    const busy = this.busy();
    return busy ? STEP_KEYS[busy.step] : '';
  });

  public readonly problemKey = computed(() => {
    const problem = this.problem();
    return problem ? PROBLEM_KEYS[problem.reason] : '';
  });

  private readonly problemText =
    viewChild<ElementRef<HTMLElement>>('problemText');

  /** Each pick counts up; a step of an older pick ends without effect. */
  private attempt = 0;
  private endPickedSearch?: () => void;
  private connectingId?: string;
  private current?: { device: PickedDevice; previous?: PickedDevice };

  constructor() {
    addIcons({ refreshOutline });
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
    // The start connection scans and connects the saved devices; a search of the chooser would take its scan.
    if (this.deviceState.startConnectionRunning()) {
      const attempt = this.attempt;
      this.setBusy('waiting-start', '');
      await this.deviceState.startConnectionDone();
      if (attempt !== this.attempt) {
        return;
      }
      this.busy.set(undefined);
    }
    await this.searchDevices();
  }

  public research() {
    this.deviceSelection.set('');
    this.foundDevices.set([]);
    void this.searchDevices();
  }

  /** Asks for what is missing and returns the text key of what is still missing then. */
  private async checkPermissions(
    tellBluetoothOff = true,
  ): Promise<string | undefined> {
    if (this.platform.is('ios')) {
      await this.uiAlert.showLoadingSpinner();
      await this.bleManager.enableIOSBluetooth();
      await this.uiAlert.hideLoadingSpinner();
    }

    let hasLocationPermission: boolean =
      await this.bleManager.hasLocationPermission();
    if (!hasLocationPermission) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_REQUEST_PERMISSION.LOCATION',
        undefined,
        undefined,
        true,
      );
      hasLocationPermission =
        await this.bleManager.requestLocationPermissions();
    }

    let hasBluetoothPermission: boolean =
      await this.bleManager.hasBluetoothPermission();
    if (!hasBluetoothPermission) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_REQUEST_PERMISSION.BLUETOOTH',
        undefined,
        undefined,
        true,
      );
      hasBluetoothPermission =
        await this.bleManager.requestBluetoothPermissions();
    }
    if (!hasLocationPermission || !hasBluetoothPermission) {
      return PERMISSION_MISSING;
    }

    const bleEnabled: boolean = await this.bleManager.isBleEnabled();
    if (bleEnabled === false) {
      if (tellBluetoothOff) {
        await this.uiAlert.showMessage(
          'BLUETOOTH_NOT_ENABLED',
          undefined,
          undefined,
          true,
        );
      }
      return 'BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF';
    }
    return undefined;
  }

  private announce(key: string, params?: Record<string, string>) {
    this.announcer.announce(this.translate.instant(key, params));
  }

  private async searchDevices() {
    const hint = await this.checkPermissions();
    this.searchHint.set(hint);
    if (hint) {
      this.announce(hint);
    }
    this.destroySearchSubscription();

    this.searchRunning.set(true);
    this.subscriptionToSearchDevices = this.bleManager
      .scanForDevicesAndReport(this.bluetoothTypeSearch())
      .pipe(
        // complete comes only when a search ran to its end, not when it is stopped by closing or searching again.
        tap({
          complete: () => {
            if (this.newDevices().length === 0) {
              this.announce('NO_DEVICES_FOUND_PLEASE_TRY_AGAIN');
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
  }

  // Ending the subscription stops the native scan only while this search still owns it.
  private destroySearchSubscription() {
    this.subscriptionToSearchDevices?.unsubscribe();
    this.subscriptionToSearchDevices = undefined;
  }

  public ngOnDestroy() {
    this.stopAttempt();
    this.destroySearchSubscription();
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
    // The device in use is never searched again: connected, it no longer advertises.
    if (
      previous &&
      kind !== undefined &&
      previous.id !== activeId(this.settings(), kind)
    ) {
      this.deviceSelection.set(previous.id);
      await this.connectPicked({ ...previous, found: false }, undefined);
    }
  }

  public cancel() {
    this.stopAttempt();
    this.busy.set(undefined);
    this.problem.set(undefined);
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
      found: !!found,
    };
  }

  private pickedActive(): PickedDevice | undefined {
    const active = this.activeRow();
    return active
      ? {
          id: active.id,
          type: active.type,
          name: '',
          title: active.title,
          found: false,
        }
      : undefined;
  }

  private setBusy(step: ChooserStep, title: string) {
    this.busy.set({ step, title });
    this.announce(STEP_KEYS[step], { name: title });
  }

  private showProblem(
    reason: ConnectProblem,
    device: PickedDevice,
    previous?: PickedDevice,
  ) {
    this.busy.set(undefined);
    this.problem.set({ reason, device, previous });
    this.announce(PROBLEM_KEYS[reason], { name: device.title });
    // The message first, so that a screen reader reads it before the buttons; Tab goes on to "Try again".
    afterNextRender(() => focusWhenShown(this.problemText()?.nativeElement), {
      injector: this.injector,
    });
  }

  /** Ends the search or connecting of the current pick; nothing is connected after it. */
  private stopAttempt() {
    this.attempt++;
    this.current = undefined;
    this.endPickedSearch?.();
    if (this.connectingId) {
      void this.bleManager.disconnectById(this.connectingId);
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
    this.current = { device, previous };
    this.problem.set(undefined);
    this.destroySearchSubscription();

    let hit: FoundDevice | undefined = device.found ? device : undefined;
    if (!hit) {
      if (this.deviceState.startConnectionRunning()) {
        this.setBusy('waiting-start', device.title);
        await this.deviceState.startConnectionDone();
        if (stale()) {
          return;
        }
      }
      const hint = await this.checkPermissions(false);
      if (stale()) {
        return;
      }
      if (hint) {
        this.showProblem(
          hint === PERMISSION_MISSING ? 'permission' : 'bluetooth-off',
          device,
          previous,
        );
        return;
      }
      this.setBusy('searching', device.title);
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

    this.setBusy('connecting', device.title);
    if (this.platform.is('android')) {
      await sleep(ANDROID_SCAN_SETTLE_MS);
      if (stale()) {
        return;
      }
    }
    const oldId = activeId(this.settings(), kind);
    const switched =
      oldId !== '' && !sameDevice({ kind, id: oldId }, { kind, id: hit.id });
    if (switched) {
      const old = this.pickedActive();
      // Forgetting first ends the reconnecting of the old device.
      const forgotten = await storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change(forgottenDevice(kind)),
      );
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
    this.connectingId = undefined;
    if (connection !== 'connected') {
      this.showProblem(
        connection === 'timeout' ? 'timeout' : 'failed',
        device,
        previous,
      );
      return;
    }
    this.current = undefined;
    await this.storeConnected(kind, hit);
    this.busy.set(undefined);
    await this.close();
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
    if (connected) {
      await disconnect(id, false);
    } else {
      await bt.disconnectById(id);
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

  private phonePlatform(): KnownDevicePlatform {
    if (this.platform.is('ios')) {
      return 'ios';
    }
    return this.platform.is('android') ? 'android' : '';
  }

  /** Only a device that connected is stored; when that fails it stays connected and the user is told. */
  private async storeConnected(kind: KnownDeviceKind, device: FoundDevice) {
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
        inUsePatch(kind, device),
        {
          kind,
          type: device.type,
          id: device.id,
          name: device.name ?? '',
          platform: this.phonePlatform(),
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

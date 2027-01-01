import { HttpClient } from '@angular/common/http';
import {
  DestroyRef,
  EnvironmentProviders,
  Provider,
  provideZonelessChangeDetection,
  reflectComponentType,
  signal,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Routes } from '@angular/router';

import {
  IonModalToken,
  ModalController,
  NavController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY, Subject, Subscription } from 'rxjs';

import { routes as appRoutes } from '../../app/app.routes';
import { routes as baristamodeRoutes } from '../../app/baristamode/baristamode.routes';
import en from '../../assets/i18n/en.json';
import { Bean } from '../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../classes/brew/brew';
import { BluetoothScale } from '../../classes/devices/bluetoothDevice';
import { PressureDevice } from '../../classes/devices/pressureBluetoothDevice';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import { StorageClass } from '../../classes/storageClass';
import { UplotRenderer } from '../../components/brews/graph/uplot-renderer';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { beanconquerorIcons } from '../../generated/icon-registry';
import { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import { Announcer } from '../../services/a11y/announcer.service';
import { BrewTrackingService } from '../../services/brewTracking/brew-tracking.service';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../../services/local-network-access.service';
import { ScreenLoader } from '../../services/screenLoader/screen-loader.service';
import { ThemeService } from '../../services/theme/theme.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBaristamodeBrewStorage } from '../../services/uiBaristamodeBrewStorage';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIHealthKit } from '../../services/uiHealthKit';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
import { UIVesselStorage } from '../../services/uiVesselStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { VisualizerService } from '../../services/visualizerService/visualizer-service.service';
import { jsonCopy } from '../../stores/core/read-only';
import { DeviceState } from '../../stores/devices/device-state';
import { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import {
  discardPendingTimers,
  installFakeClock,
  pendingTimers,
  uninstallFakeClock,
} from '../../test-utils/fake-clock';
import { FakeDisk } from '../../test-utils/fake-disk';
import { runFramesAtOnce } from '../../test-utils/frames-at-once';
import { MemoryDatabase } from '../../test-utils/memory-database';
import { STORED_BREW, withUuid } from '../../test-utils/stored-entries';
import { BrewPhone } from './brew-phone';
import type { BrewSetup } from './brew-session-driver';
import { heardEvents, knownDevices, PhoneBluetooth } from './phone-bluetooth';

/** Every brew starts on the same morning, so none runs over midnight. */
const MORNING = new Date(2026, 0, 15, 8, 0, 0);
/** Where the graph of the brew lies that is opened to edit it. */
export const STORED_GRAPH = `brews/${STORED_BREW}_flow_profile.json`;
/** The uuid of the stored method, and of the one to change to. */
export const METHOD = 'method';
export const OTHER_METHOD = 'other method';

/** Where the page of the barista mode is, and the page its user came from. */
export const BARISTA_PAGE = '/baristamode/barista';
export const PAGE_BEFORE = '/home/profile';
/**
 * The barista mode with the routes and the guards it has in the app, so what
 * the app asks before it is left is asked here too. The tabs around its page
 * are not there, and the page before is empty.
 */
const ROUTES: Routes = [
  {
    path: 'baristamode',
    canDeactivate: appRoutes.find(({ path }) => path === 'baristamode')
      .canDeactivate,
    children: baristamodeRoutes,
  },
  { path: 'home/profile', children: [] },
];

const BLANK_ICON =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>';

const nothing = () => undefined;
const done = () => Promise.resolve();

/** A method with its machine; what it hides is switched off for this method alone. */
function storedMethod(
  uuid: string,
  { style, machine, hides }: BrewSetup['otherMethod'],
  different: BrewSetup['method'] = {},
): Preparation {
  const entry = withUuid(new Preparation(), uuid, {
    name: uuid,
    style_type: style,
    type: machine?.type ?? PREPARATION_TYPES.CUSTOM_PREPARATION,
    use_custom_parameters: hides !== undefined,
  });
  Object.assign(entry, different);
  hides?.forEach((field) => (entry.manage_parameters[field] = false));
  Object.assign(entry.connectedPreparationDevice, machine?.connection);
  return entry;
}

/** The database of someone with one bean, one grinder and a method or two. */
export function storedData(setup: BrewSetup): Record<string, unknown[]> {
  const { style, otherMethod } = setup;
  const machine = setup.machine ?? otherMethod?.machine;
  const settings = Object.assign(
    new Settings(),
    {
      scale_id: 'scale',
      // As stored before the app was updated; only a new installation has the
      // open protocol for each Acaia scale.
      bluetooth_scale_acaia_connection_mode: 'V2',
    },
    knownDevices(setup.devices ?? {}),
    setup.settings,
  );
  // A new brew takes the settings of the machine from the brew before.
  const before = withUuid(new Brew(), 'before', {
    method_of_preparation: METHOD,
    preparationDeviceBrew: {
      type: machine?.connection.type,
      params: machine?.brewParams,
    },
    ...setup.before,
  });
  return jsonCopy({
    SETTINGS: [withUuid(settings, 'settings')],
    BEANS: [withUuid(new Bean(), 'bean', { name: 'Bean' })],
    MILL: [withUuid(new Mill(), 'mill', { name: 'Grinder' })],
    PREPARATION: [
      storedMethod(METHOD, { style, machine: setup.machine }, setup.method),
      ...(otherMethod
        ? [storedMethod(OTHER_METHOD, { style, ...otherMethod })]
        : []),
    ],
    BREWS: [
      ...((machine || setup.before) && setup.mode === 'form' ? [before] : []),
      ...(setup.mode === 'edit' ? [storedBrew(setup)] : []),
    ],
  });
}

/** A brew of yesterday. */
function storedBrew({ stored, storedGraph }: BrewSetup): Brew {
  const brew = withUuid(new Brew(), STORED_BREW, {
    bean: 'bean',
    mill: 'mill',
    method_of_preparation: METHOD,
    grind_weight: 18,
    brew_time: 30,
    brew_beverage_quantity: 36,
    ...(storedGraph && { flow_profile: STORED_GRAPH }),
    ...stored,
  });
  brew.config.unix_timestamp = MORNING.getTime() / 1000 - 24 * 60 * 60;
  return brew;
}

/** What a brew calls, but nothing a test looks at. */
const WITHOUT_A_PART: readonly Provider[] = [
  { provide: HttpClient, useValue: {} },
  {
    provide: LocalNetworkAccess,
    useValue: { allowedOrTold: () => Promise.resolve(true) },
  },
  { provide: NavController, useValue: {} },
  { provide: ThemeService, useValue: { dark: signal(false) } },
  {
    provide: UIAnalytics,
    useValue: { trackEvent: nothing, trackBulkEvents: nothing },
  },
  { provide: BrewTrackingService, useValue: { trackBrew: nothing } },
  { provide: UIHealthKit, useValue: {} },
  {
    provide: UIImage,
    useValue: {
      isPicking: () => false,
      deleteAddedPhotos: nothing,
      deleteRemovedPhotos: done,
    },
  },
];

/**
 * What the app keeps going with or without a brew: its clock, the drivers of
 * connected devices and the search for a lost one.
 */
const OF_THE_APP =
  /AppClock|\/classes\/devices\/(?!common\/)|\/coffeeBluetoothDevices\//;

/** Everything is recorded, but no graph is painted. */
function paintNothing(): void {
  spyOn(UplotRenderer.prototype, 'mount').and.resolveTo();
  const painting = [
    'setSeries',
    'attach',
    'setReferences',
    'setViewport',
    'setVisible',
    'setAwaited',
    'setDark',
    'setAnnotations',
    'resize',
    'setPaused',
    'destroy',
  ] as const;
  painting.forEach((method) => spyOn(UplotRenderer.prototype, method));
}

/**
 * Blank icons in place of those the app registers at its start: without one,
 * each icon logs a warning. The returned function takes them back, as the page
 * keeps an icon for all tests and does not let another one replace it.
 */
function useBlankIcons(): () => void {
  const registered = () =>
    (window as unknown as { Ionicons?: { map: Map<string, string> } }).Ionicons
      ?.map;
  const names = beanconquerorIcons
    .map(({ name }) => name)
    .filter((name) => !registered()?.has(name));
  addIcons(Object.fromEntries(names.map((name) => [name, BLANK_ICON])));
  return () => names.forEach((name) => registered().delete(name));
}

/** What the app opens a dialog with. */
export interface DialogOptions {
  readonly component: Type<unknown>;
  readonly id?: string;
  readonly componentProps?: Readonly<Record<string, unknown>>;
}

/** A dialog as a screen has drawn it. */
export interface DrawnDialog {
  /** What it shows, which is in the page until the dialog is gone. */
  readonly content: Element;
  /** Resolves once it has come in. */
  readonly entered: Promise<void>;
}

/** Draws the dialogs, for a test that looks at them. */
export interface DialogScreen {
  /** Undefined for a dialog that this screen does not draw. */
  show(dialog: DialogOptions): DrawnDialog | undefined;
  /** The dialog was closed; it may be one that this screen does not show. */
  hide(id: string): void;
}

/** What is different from a phone whose dialogs a test only gets told of. */
export interface SurroundingsOptions {
  /** The app runs in a browser, without the plugins of a phone. */
  readonly inBrowser?: boolean;
  /** The phone is an iPhone with VoiceOver. */
  readonly voiceOver?: boolean;
  /** Draws the dialogs, and the graphs are painted. */
  readonly screen?: DialogScreen;
  /** The Bluetooth of devices that are reached through their drivers. */
  readonly radio?: PhoneBluetooth;
  /** See BrewSetup. */
  readonly messageTakes?: number;
}

/** What the app looks for in a dialog; nothing before it is shown. */
function findIn(
  dialog: { readonly content: Element } | undefined,
  selector: string,
): Element | null {
  return dialog?.content.matches(selector)
    ? dialog.content
    : (dialog?.content.querySelector(selector) ?? null);
}

/**
 * The app around a brew: the real storages, stores and commands on a database
 * in memory, Bluetooth without a radio, and messages, dialogs and files that
 * are only noted down. What runs the brew is created on top of it.
 */
export class BrewSurroundings {
  /** Keys of the toasts and alerts, in order. */
  public readonly messages: string[] = [];
  /** Those that go by themselves, and those the user has to close. */
  public readonly toasts: string[] = [];
  public readonly alerts: string[] = [];
  /** Keys of the messages shown while the app waits. */
  public readonly waits: string[] = [];
  /** What was announced to a screen reader. */
  public readonly said: string[] = [];
  /** Ids of the dialogs that were opened, and of those the app closed. */
  public readonly opened: string[] = [];
  public readonly closed: string[] = [];
  /** What was logged as an error. */
  public readonly errors: string[] = [];
  /** The ids of the scales the app looked for by itself. */
  public readonly scalesLookedFor: string[] = [];
  /** The uuids of the shots sent to Visualizer. */
  public readonly uploads: string[] = [];
  public readonly disk = new FakeDisk();
  public readonly db = new MemoryDatabase();
  public readonly phone: BrewPhone;
  /** A message to wait is shown. */
  public busy = false;
  /** How the user answers a question of the app. */
  public answer: 'YES' | 'NO' = 'YES';

  private readonly bluetooth = new Subject<CoffeeBluetoothServiceEvent>();
  /** Every device the app was connected to. */
  private readonly devices = new Set<BluetoothScale | PressureDevice>();
  /** What waits for the end of each dialog that is open, that of the form first. */
  private readonly dialogs = new Map<string, (result: object) => void>();
  /** What each dialog shows, or has shown, in the order they were opened. */
  private readonly shown: { id: string; content: Element }[] = [];
  /** The dialog around the form, as far as the form knows it. */
  private readonly formDialog = new EventTarget() as HTMLIonModalElement;
  private answerCountdown: (role: string) => void = nothing;
  private removeIcons: () => void = nothing;
  /** The app loads the code of a form or a page when it opens one. */
  private loads: jasmine.Spy<ScreenLoader['load']>;
  private readonly cacheSubscriptions: Subscription[] = [];

  public constructor(private readonly options: SurroundingsOptions = {}) {
    this.phone = new BrewPhone(options.voiceOver);
  }

  /**
   * Installs the clock and reads the entries `stored` under each key.
   * `instead` takes the place of what is only noted down or left out here.
   */
  public async setUp(
    stored: Record<string, unknown[]>,
    instead: readonly Provider[] = [],
  ): Promise<void> {
    installFakeClock();
    jasmine.clock().mockDate(MORNING);
    runFramesAtOnce();
    if (!this.options.screen) {
      paintNothing();
    }
    this.removeIcons = useBlankIcons();
    this.options.radio?.install();
    BrewInstanceHelper.setEntryAmountBackToZero();
    TestBed.configureTestingModule({
      providers: [...this.providers(), ...instead],
    });
    for (const [key, entries] of Object.entries(stored)) {
      this.db.values.set(key, entries);
    }
    await this.readStorages();
    this.loads = spyOn(TestBed.inject(ScreenLoader), 'load').and.callThrough();
  }

  /**
   * Resolves once the code of what the app opens is there. That takes real
   * time, however often the clock goes on meanwhile.
   */
  public async untilLoaded(): Promise<void> {
    await Promise.all(this.loads.calls.all().map((load) => load.returnValue));
  }

  /** Timers that are due and events the app listens to. */
  public running(): string[] {
    return [
      ...pendingTimers().filter((timer) => !OF_THE_APP.test(timer)),
      ...[...this.devices].flatMap(heardEvents),
      ...(this.bluetooth.observed ? ['Bluetooth'] : []),
      ...(this.options.radio?.running() ?? []),
    ];
  }

  public tearDown(): void {
    this.cacheSubscriptions.forEach((subscription) =>
      subscription.unsubscribe(),
    );
    this.removeIcons();
    this.options.radio?.uninstall();
    BrewInstanceHelper.setEntryAmountBackToZero();
    // Due are only the clock of the app and what running() has told of.
    discardPendingTimers();
    uninstallFakeClock();
  }

  /** Shows `content` in a dialog; resolves once that is closed. */
  public openDialog(id: string, content: Element): Promise<object> {
    this.shown.push({ id, content });
    return this.untilClosed(id);
  }

  /** The app has opened the dialog, and it is not closed yet. */
  public isOpen(id: string): boolean {
    return this.dialogs.has(id);
  }

  /** Closes a dialog, by the app or by a tap in it; false when it is not open. */
  public closeDialog(id: string, result: object = {}): boolean {
    const close = this.dialogs.get(id);
    close?.(result);
    this.options.screen?.hide(id);
    return this.dialogs.delete(id);
  }

  /** The back button closes the dialog on top, as Ionic has it; that of the form may ask first. */
  public async pressBack(): Promise<void> {
    const open = [...this.dialogs.keys()];
    const { canDismiss } = this.formDialog;
    if (
      open.length === 1 &&
      typeof canDismiss === 'function' &&
      !(await canDismiss(undefined, 'backdrop'))
    ) {
      return;
    }
    this.closeDialog(open.at(-1));
  }

  /** The texts of the app in English instead of their keys. */
  public speakEnglish(): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  }

  /** Taps a button of the countdown before an automatic save. */
  public answerSaveCountdown(role: 'cancel' | 'save'): void {
    this.answerCountdown(role);
  }

  /** Connects the scale, or loses it with `null`, and tells whoever listens. */
  public setScale(scale: BluetoothScale | null): void {
    if (scale) {
      this.devices.add(scale);
    }
    TestBed.inject(DeviceState).setScale(scale);
    this.bluetooth.next(
      scale
        ? CoffeeBluetoothServiceEvent.CONNECTED_SCALE
        : CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
    );
  }

  public setPressure(sensor: PressureDevice): void {
    this.devices.add(sensor);
    TestBed.inject(DeviceState).setPressureDevice(sensor);
    this.bluetooth.next(CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE);
  }

  /** Another screen uses the Sanremo YOU of the method until the returned function is called. */
  public shareMachine(): () => void {
    let leave: () => void;
    const screen = {
      onDestroy: (end: () => void) => {
        leave = end;
      },
    } as unknown as DestroyRef;
    TestBed.inject(SanremoMachines).use(METHOD, screen);
    return leave;
  }

  private async readStorages(): Promise<void> {
    const settings = await this.read(UISettingsStorage);
    await settings.storageReady();
    const shared = {
      beans: await this.read(UIBeanStorage),
      mills: await this.read(UIMillStorage),
      preparations: await this.read(UIPreparationStorage),
      waters: await this.read(UIWaterStorage),
      vessels: await this.read(UIVesselStorage),
    };
    await this.read(UIBrewStorage);
    await this.read(UIBaristamodeBrewStorage);
    // As the app does at its start: a changed entry leaves the cache of the brews.
    this.cacheSubscriptions.push(...BrewInstanceHelper.forgetOnChange(shared));
  }

  /** The brews find most storages through their static instance. */
  private async read<T extends StorageClass>(
    token: Type<T> & { getInstance?: () => T | undefined },
  ): Promise<T> {
    const storage = TestBed.inject<T>(token);
    if (token.getInstance) {
      spyOn(token, 'getInstance').and.returnValue(storage);
    }
    await storage.initializeStorage();
    return storage;
  }

  private providers(): (Provider | EnvironmentProviders)[] {
    const database = this.db.providers();
    const alert = this.alert();
    const log = this.log();
    // Classes outside the injector ask for these.
    (UIAlert.getInstance as jasmine.Spy).and.returnValue(alert);
    spyOn(UILog, 'getInstance').and.returnValue(log as unknown as UILog);
    return [
      ...database,
      provideZonelessChangeDetection(),
      provideTranslateService(),
      provideRouter(ROUTES),
      ...(this.options.radio
        ? []
        : [
            {
              provide: CoffeeBluetoothDevicesService,
              useFactory: (state: DeviceState) => this.bluetoothOf(state),
              deps: [DeviceState],
            },
          ]),
      { provide: UIAlert, useValue: alert },
      { provide: UILog, useValue: log },
      { provide: UIToast, useValue: this.toast() },
      { provide: ModalController, useValue: this.modals() },
      { provide: IonModalToken, useValue: this.formDialog },
      { provide: UIFileHelper, useValue: this.disk },
      { provide: Announcer, useValue: this.announcer() },
      { provide: VisualizerService, useValue: this.visualizer() },
      ...this.phone.providers(),
      ...this.platform(),
      ...WITHOUT_A_PART,
    ];
  }

  private platform(): Provider[] {
    const names = this.options.inBrowser ? ['mobileweb'] : this.phone.platforms;
    return [
      {
        provide: Platform,
        useValue: {
          is: (name: string) => names.includes(name),
          platforms: () => names,
          pause: EMPTY,
          resume: EMPTY,
          backButton: { subscribeWithPriority: () => new Subscription() },
        },
      },
    ];
  }

  private visualizer() {
    return {
      uploadBaristamodeBrewToVisualizer: ({ config }: IBaristamodeBrew) => {
        this.uploads.push(config.uuid);
        return Promise.resolve();
      },
    };
  }

  private announcer() {
    return {
      announce: (text: string) => this.said.push(text) > 0,
      startProgress: () => ({ update: nothing, end: nothing }),
    };
  }

  private bluetoothOf(state: DeviceState) {
    return {
      attachOnEvent: () => this.bluetooth.asObservable(),
      getScale: () => state.scale() ?? undefined,
      getPressureDevice: () => state.pressureDevice() ?? undefined,
      getTemperatureDevice: () => state.temperatureDevice() ?? undefined,
      getRefractometerDevice: () => undefined,
      scaleTarget: () => this.scalesLookedFor.at(-1) ?? '',
      connectScale: (id: string) => {
        this.scalesLookedFor.push(id);
        return Promise.resolve('connected');
      },
    };
  }

  private log() {
    return {
      log: nothing,
      info: nothing,
      debug: nothing,
      warn: nothing,
      error: (...args: unknown[]) => {
        this.errors.push(args.map(String).join(' '));
      },
    };
  }

  private alert() {
    const { messageTakes = 0 } = this.options;
    const wait = (message = 'PLEASE_WAIT') => {
      this.busy = true;
      this.waits.push(message);
      return messageTakes > 0
        ? new Promise<void>((resolve) => setTimeout(resolve, messageTakes))
        : Promise.resolve();
    };
    const tell = (message: string) => {
      this.messages.push(message);
      this.alerts.push(message);
      return Promise.resolve();
    };
    const ask = async (message: string) => {
      await tell(message);
      return this.answer;
    };
    const goOn = () => {
      this.busy = false;
      return Promise.resolve();
    };
    return {
      showLoadingSpinner: wait,
      showLoadingMessage: wait,
      isLoadingSpinnerShown: () => this.busy,
      setLoadingSpinnerMessage: (message: string) => {
        this.waits.push(message);
      },
      hideLoadingSpinner: goOn,
      withLoadingSpinner: async <T>(
        action: () => Promise<T>,
        message?: string,
      ) => {
        await wait(message);
        return action().finally(goOn);
      },
      presentCustomPopover: tell,
      showMessage: tell,
      showMessageWithDetails: tell,
      showConfirm: ask,
      showConfirmWithYesNoTranslation: ask,
    };
  }

  private toast() {
    const tell = (message: string) => {
      this.messages.push(message);
      this.toasts.push(message);
      return Promise.resolve();
    };
    return {
      showInfoToast: tell,
      showNoteToast: tell,
      showErrorToast: tell,
      showAutomaticSaveTimer: (seconds: number, end?: AbortSignal) => {
        this.messages.push('SAVING_BREW_COUNTDOWN');
        return new Promise<string>((resolve) => {
          const timeout = setTimeout(() => answer('timeout'), seconds * 1000);
          const answer = (role: string) => {
            clearTimeout(timeout);
            resolve(role);
          };
          this.answerCountdown = answer;
          end?.addEventListener('abort', () => answer('cancel'));
        });
      },
    };
  }

  private modals() {
    return {
      create: (dialog: DialogOptions) => {
        const { id = '' } = dialog;
        this.opened.push(id);
        const closed = this.untilClosed(id);
        return Promise.resolve({
          present: () => this.present(dialog),
          onWillDismiss: () => closed,
          querySelector: (selector: string) =>
            findIn(
              this.shown.filter((shown) => shown.id === id).at(-1),
              selector,
            ),
        });
      },
      dismiss: (data: unknown, role: string | undefined, id = '') => {
        if (!this.closeDialog(id, { data, role })) {
          // As Ionic does, and in its words.
          return Promise.reject(new Error('overlay does not exist'));
        }
        this.closed.push(id);
        return Promise.resolve(true);
      },
      getTop: () => Promise.resolve(this.topDialog()),
    };
  }

  private untilClosed(id: string): Promise<object> {
    return new Promise((resolve) => this.dialogs.set(id, resolve));
  }

  /** Resolves once the dialog has come in. One that nobody draws has its tag alone. */
  private present(dialog: DialogOptions): Promise<void> {
    const { component, id = '' } = dialog;
    const drawn = this.options.screen?.show(dialog);
    const { selector } = reflectComponentType(component);
    const content = drawn?.content ?? document.createElement(selector);
    this.shown.push({ id, content });
    return drawn?.entered ?? done();
  }

  /**
   * The dialog on top, with what the app looks at of it. As with Ionic, one
   * that closes is still on top until its content has left the page.
   */
  private topDialog() {
    const top = this.shown
      .filter(({ id, content }) => this.dialogs.has(id) || content.isConnected)
      .at(-1);
    return (
      top && {
        id: top.id,
        querySelector: (selector: string) => findIn(top, selector),
      }
    );
  }
}

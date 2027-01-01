import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { NEVER, of, Subject } from 'rxjs';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { searchBlocked } from '../../../stores/settings/search-blocked-rules';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeBluetoothAccess } from '../../../test-utils/fake-bluetooth-access';
import {
  advance,
  drainMicrotasks,
  withMockClock,
} from '../../../test-utils/fake-clock';
import { BluetoothDeviceChooserPopoverComponent } from '../bluetooth-device-chooser-popover.component';

describe('BluetoothDeviceChooserPopoverComponent', () => {
  const SCAN_TIMEOUT = 60_000;
  let stopScan: jasmine.Spy;
  let bleManager: CoffeeBluetoothDevicesService;
  let announce: jasmine.Spy;
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;
  let change: jasmine.Spy;
  let connected: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let showTdsEverywhere: jasmine.Spy;
  let spinner: string[];

  beforeEach(() => {
    settings = signal<DeepReadonly<ISettings>>(new Settings());
    change = jasmine.createSpy('change').and.resolveTo(true);
    connected = jasmine.createSpy('connected').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    showTdsEverywhere = jasmine
      .createSpy('showTdsEverywhere')
      .and.callFake(() => {
        spinner.push('write');
        return Promise.resolve(true);
      });
    spinner = [];
    stopScan = jasmine.createSpy('stopScan').and.resolveTo();
    announce = jasmine.createSpy('announce');
    (window as unknown as { ble: unknown }).ble = {
      startScanWithOptions: jasmine.createSpy('startScanWithOptions'),
      withPromises: { stopScan },
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        { provide: Platform, useValue: { is: () => false, resume: NEVER } },
        {
          provide: UIAlert,
          useValue: {
            showMessage,
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            withLoadingSpinner: async <T>(action: () => Promise<T>) => {
              spinner.push('show');
              try {
                return await action();
              } finally {
                spinner.push('hide');
              }
            },
          },
        },
        { provide: Announcer, useValue: { announce } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIHelper, useValue: {} },
        { provide: UIToast, useValue: {} },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => `text of ${key}`,
            getCurrentLang: () => 'en',
          },
        },
        { provide: PreparationCommands, useValue: { showTdsEverywhere } },
        // For the Bluetooth service, not the chooser.
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change, connected } },
      ],
    });
    bleManager = TestBed.inject(CoffeeBluetoothDevicesService);
    spyOn(bleManager, 'hasLocationPermission').and.resolveTo(true);
    spyOn(bleManager, 'hasBluetoothPermission').and.resolveTo(true);
    spyOn(bleManager, 'isBleEnabled').and.resolveTo(true);
  });

  afterEach(() => {
    delete (window as unknown as { ble?: unknown }).ble;
  });

  function chooserFor(
    type?: BluetoothTypes,
  ): BluetoothDeviceChooserPopoverComponent {
    const chooser = TestBed.runInInjectionContext(
      () => new BluetoothDeviceChooserPopoverComponent(),
    );
    // The modal sets this input; without a component ref the test stands in for it.
    Object.defineProperty(chooser, 'bluetoothTypeSearch', {
      value: signal(type),
    });
    // What looks at the rendered sheet does so now, not by a timer of the clock.
    TestBed.tick();
    return chooser;
  }

  async function openChooser(
    type?: BluetoothTypes,
  ): Promise<BluetoothDeviceChooserPopoverComponent> {
    const chooser = chooserFor(type);
    chooser.ngOnInit();
    await drainMicrotasks();
    return chooser;
  }

  it(
    'keeps the search of a reopened chooser running when the closed one times out',
    withMockClock(async () => {
      const closed = await openChooser();
      await advance(SCAN_TIMEOUT / 2);
      closed.ngOnDestroy();
      await drainMicrotasks();

      const reopened = await openChooser();
      const stopsBefore = stopScan.calls.count();
      await advance(SCAN_TIMEOUT - 1);

      expect(stopScan.calls.count()).toBe(stopsBefore);
      expect(reopened.searchRunning()).toBeTrue();

      await advance(1);
      expect(stopScan.calls.count()).toBe(stopsBefore + 1);
      expect(reopened.searchRunning()).toBeFalse();
      reopened.ngOnDestroy();
      await drainMicrotasks();
    }),
  );

  it(
    'leaves no search timer behind when it is closed',
    withMockClock(async () => {
      const chooser = await openChooser();
      chooser.ngOnDestroy();
      await drainMicrotasks();
      const stopsAfterClose = stopScan.calls.count();

      await advance(SCAN_TIMEOUT);

      expect(stopScan.calls.count()).toBe(stopsAfterClose);
    }),
  );

  it(
    'lets the start scan finish when the chooser closes during it',
    withMockClock(async () => {
      const chooser = await openChooser();
      let found: boolean | undefined;
      void bleManager
        .findDeviceWithDirectIds(['aa'], 8000)
        .then((result) => (found = result));
      await advance(1000);

      chooser.ngOnDestroy();
      await advance(SCAN_TIMEOUT + 10_000);

      expect(found).toBeFalse();
    }),
  );

  it(
    'ends its search without saying nothing was found when the start scan takes over',
    withMockClock(async () => {
      const chooser = await openChooser();
      expect(chooser.searchRunning()).toBeTrue();

      void bleManager.findDeviceWithDirectIds(['aa'], 8000);
      await advance(1000);

      expect(chooser.searchRunning()).toBeFalse();
      expect(
        announce.calls
          .allArgs()
          .some(([text]) => String(text).includes('NOTHING_FOUND')),
      ).toBeFalse();
      chooser.ngOnDestroy();
      await advance(8000);
    }),
  );

  describe('hint why no device is found', () => {
    const NO_ACCESS =
      'text of BLUETOOTH_DEVICE_CHOOSER_HINT.NO_ACCESS_SCREEN_READER';
    const OFF =
      'text of BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF_SCREEN_READER';

    const startScan = () =>
      (window as unknown as { ble: { startScanWithOptions: jasmine.Spy } }).ble
        .startScanWithOptions;

    const cases: {
      name: string;
      location: [has: boolean, request?: boolean];
      bluetooth: [has: boolean, request?: boolean];
      enabled: boolean;
      said: string | undefined;
    }[] = [
      {
        name: 'none when everything is allowed and on',
        location: [true],
        bluetooth: [true],
        enabled: true,
        said: undefined,
      },
      {
        name: 'none when the user allows what was asked',
        location: [false, true],
        bluetooth: [false, true],
        enabled: true,
        said: undefined,
      },
      {
        name: 'no access to the location when it is denied (Android up to 11)',
        location: [false, false],
        bluetooth: [true],
        enabled: true,
        said: NO_ACCESS,
      },
      {
        name: 'no access to nearby devices when Bluetooth is denied (Android from 12)',
        location: [true],
        bluetooth: [false, false],
        enabled: true,
        said: NO_ACCESS,
      },
      {
        name: 'the permission before Bluetooth being off',
        location: [true],
        bluetooth: [false, false],
        enabled: false,
        said: NO_ACCESS,
      },
      {
        name: 'Bluetooth being off, without a message of its own',
        location: [true],
        bluetooth: [true],
        enabled: false,
        said: OFF,
      },
    ];

    for (const { name, location, bluetooth, enabled, said } of cases) {
      it(
        `is ${name}`,
        withMockClock(async () => {
          (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(
            location[0],
          );
          const askLocation = spyOn(
            bleManager,
            'requestLocationPermissions',
          ).and.resolveTo(location[1]);
          (bleManager.hasBluetoothPermission as jasmine.Spy).and.resolveTo(
            bluetooth[0],
          );
          const askNearby = spyOn(
            bleManager,
            'requestBluetoothPermissions',
          ).and.resolveTo(bluetooth[1]);
          (bleManager.isBleEnabled as jasmine.Spy).and.resolveTo(enabled);

          const chooser = await openChooser();
          if (!location[0] || !bluetooth[0]) {
            // Opening neither asks nor scans: the reason stands there with its button.
            expect(chooser.searchHint()?.reason).toBe('permission');
            expect(askLocation).not.toHaveBeenCalled();
            expect(askNearby).not.toHaveBeenCalled();
            expect(startScan()).not.toHaveBeenCalled();
            expect(announce).toHaveBeenCalledOnceWith(NO_ACCESS);
            announce.calls.reset();
            chooser.searchAgain();
            await drainMicrotasks();
          }

          expect(chooser.searchHint() !== undefined).toBe(said !== undefined);
          expect(announce).toHaveBeenCalledOnceWith(
            said ?? 'text of BLUETOOTH_DEVICE_CHOOSER.SEARCHING',
          );
          // Neither "Searching …" nor "nothing found" beside the finding.
          expect(chooser.searching()).toBe(said === undefined);
          expect(chooser.offersSearch()).toBe(said !== undefined);
          // A scan without the access makes the phone ask once more.
          expect(startScan()).toHaveBeenCalledTimes(said === NO_ACCESS ? 0 : 1);
          expect(
            showMessage.calls
              .allArgs()
              .some(([key]) => key === 'BLUETOOTH_NOT_ENABLED'),
          ).toBeFalse();
          chooser.ngOnDestroy();
          // The focus moves after the next render, here a timer.
          await advance(0);
        }),
      );
    }

    it(
      'says on iOS that Bluetooth is off or not allowed, and what to do',
      withMockClock(async () => {
        TestBed.inject(Platform).is = (name: string) => name === 'ios';
        spyOn(bleManager, 'enableIOSBluetooth').and.resolveTo(false);
        (bleManager.isBleEnabled as jasmine.Spy).and.resolveTo(false);

        const chooser = await openChooser();

        expect(chooser.searchHint()).toEqual(
          searchBlocked('bluetooth-off', 'ios'),
        );
        expect(announce).toHaveBeenCalledOnceWith(
          'text of BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF_OR_NOT_ALLOWED_SCREEN_READER',
        );
        chooser.ngOnDestroy();
        await drainMicrotasks();
      }),
    );

    it(
      'stays until a search again finds everything allowed',
      withMockClock(async () => {
        (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(false);
        spyOn(bleManager, 'requestLocationPermissions').and.resolveTo(false);
        const chooser = await openChooser();
        expect(chooser.searchHint()?.reason).toBe('permission');

        (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(true);
        chooser.research();
        await drainMicrotasks();

        expect(chooser.searchHint()).toBeUndefined();
        chooser.ngOnDestroy();
        await drainMicrotasks();
      }),
    );
  });

  describe('the end of the search', () => {
    const SEARCHING = 'text of BLUETOOTH_DEVICE_CHOOSER.SEARCHING';
    const NO_DEVICES = [
      'NOTHING_FOUND',
      'NOTHING_FOUND_NEARBY',
      'NOTHING_FOUND_OTHER_APP',
    ]
      .map((key) => `text of BLUETOOTH_DEVICE_CHOOSER.${key}`)
      .join(' ');

    it(
      'says what to check when the search ends without a device, and offers to search again',
      withMockClock(async () => {
        const chooser = await openChooser();
        await advance(SCAN_TIMEOUT);

        expect(chooser.searchRunning()).toBeFalse();
        expect(chooser.nothingFound()).toBeTrue();
        expect(chooser.offersSearch()).toBeTrue();
        expect(announce.calls.allArgs()).toEqual([[SEARCHING], [NO_DEVICES]]);
        chooser.ngOnDestroy();
        await drainMicrotasks();
      }),
    );

    it(
      'counts the new devices when the search ends with one',
      withMockClock(async () => {
        const chooser = await openChooser();
        chooser.foundDevices.set([{ id: 'aa', type: 'LUNAR' }]);
        await advance(SCAN_TIMEOUT);

        expect(announce.calls.allArgs()).toEqual([
          [SEARCHING],
          ['text of BLUETOOTH_DEVICE_CHOOSER.SEARCH_DONE_ONE'],
        ]);
        expect(chooser.offersSearch()).toBeFalse();
        chooser.ngOnDestroy();
        await drainMicrotasks();
      }),
    );

    it(
      'is not announced when the chooser closes or searches again',
      withMockClock(async () => {
        const chooser = await openChooser();
        chooser.research();
        await drainMicrotasks();
        chooser.ngOnDestroy();
        await drainMicrotasks();
        await advance(SCAN_TIMEOUT);

        expect(announce.calls.allArgs()).toEqual([[SEARCHING], [SEARCHING]]);
      }),
    );
  });

  describe('connecting a device', () => {
    const connectedAtOnce = async (
      _type: unknown,
      _id: string,
      _retry?: boolean,
      found?: () => void,
    ): Promise<void> => found?.();

    /** The settings patch of the device that connected. */
    function storedPatch(): unknown {
      expect(connected).toHaveBeenCalledTimes(1);
      return connected.calls.mostRecent().args[0];
    }

    async function connect(
      type: BluetoothTypes,
      device: { id: string; type: string },
    ): Promise<void> {
      const chooser = chooserFor(type);
      chooser.foundDevices.set([device]);
      chooser.deviceSelection.set(device.id);
      await chooser.connect();
    }

    beforeEach(() => {
      spyOn(bleManager, 'autoConnectScale').and.callFake(connectedAtOnce);
      spyOn(bleManager, 'autoConnectPressureDevice').and.callFake(
        connectedAtOnce,
      );
      spyOn(bleManager, 'autoConnectTemperatureDevice').and.callFake(
        connectedAtOnce,
      );
      spyOn(bleManager, 'autoConnectRefractometerDevice').and.callFake(
        connectedAtOnce,
      );
    });

    it('stores the scale', async () => {
      await connect(BluetoothTypes.SCALE, { id: 'aa', type: ScaleType.LUNAR });

      expect(storedPatch()).toEqual({
        scale_id: 'aa',
        scale_type: ScaleType.LUNAR,
      });
      expect(connected.calls.mostRecent().args[1]).toEqual({
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: 'aa',
        name: '',
        platform: '',
      });
      expect(change).not.toHaveBeenCalled();
      expect(showMessage).not.toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores the command delay a DiFluid scale needs', async () => {
      await connect(BluetoothTypes.SCALE, {
        id: 'aa',
        type: ScaleType.DIFLUIDMICROBALANCE,
      });

      expect(storedPatch()).toEqual({
        scale_id: 'aa',
        scale_type: ScaleType.DIFLUIDMICROBALANCE,
        bluetooth_command_delay: 300,
      });
    });

    it('stores the command delay a Felicita scale needs', async () => {
      await connect(BluetoothTypes.SCALE, {
        id: 'aa',
        type: ScaleType.FELICITA,
      });

      expect(storedPatch()).toEqual({
        scale_id: 'aa',
        scale_type: ScaleType.FELICITA,
        bluetooth_command_delay: 100,
      });
    });

    it('stores the pressure device', async () => {
      await connect(BluetoothTypes.PRESSURE, { id: 'bb', type: 'POPSICLE' });

      expect(storedPatch()).toEqual({
        pressure_id: 'bb',
        pressure_type: 'POPSICLE',
      });
    });

    it('stores the temperature device', async () => {
      await connect(BluetoothTypes.TEMPERATURE, { id: 'cc', type: 'ETI' });

      expect(storedPatch()).toEqual({
        temperature_id: 'cc',
        temperature_type: 'ETI',
      });
    });

    it('stores the refractometer and turns on the TDS parameter', async () => {
      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(storedPatch()).toEqual({
        refractometer_id: 'dd',
        refractometer_type: 'R2',
      });
      expect(change.calls.allArgs()).toEqual([
        [{ manage_parameters: { tds: true } }],
      ]);
      expect(showTdsEverywhere).toHaveBeenCalledTimes(1);
      expect(spinner).toEqual(['show', 'write', 'hide']);
      expect(showMessage).not.toHaveBeenCalled();
    });

    it('tells after the spinner when the methods were not changed to show TDS', async () => {
      showTdsEverywhere.and.callFake(() => {
        spinner.push('write');
        return Promise.resolve(false);
      });
      showMessage.and.callFake(() => {
        spinner.push('message');
        return Promise.resolve();
      });

      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(spinner).toEqual(['show', 'write', 'hide', 'message']);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('leaves the TDS parameter alone when it is on', async () => {
      const on = new Settings();
      on.manage_parameters.tds = true;
      settings.set(on);

      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(storedPatch()).toEqual({
        refractometer_id: 'dd',
        refractometer_type: 'R2',
      });
      expect(change).not.toHaveBeenCalled();
    });

    const notStored: [string, BluetoothTypes, { id: string; type: string }][] =
      [
        ['scale', BluetoothTypes.SCALE, { id: 'aa', type: ScaleType.LUNAR }],
        [
          'pressure device',
          BluetoothTypes.PRESSURE,
          { id: 'bb', type: 'POPSICLE' },
        ],
        [
          'temperature device',
          BluetoothTypes.TEMPERATURE,
          { id: 'cc', type: 'ETI' },
        ],
        ['refractometer', BluetoothTypes.TDS, { id: 'dd', type: 'R2' }],
      ];
    for (const [name, type, device] of notStored) {
      it(`tells when the ${name} was not stored and closes anyway`, async () => {
        connected.and.resolveTo(false);

        await connect(type, device);

        expect(showMessage).toHaveBeenCalledOnceWith(
          'STORAGE_SAVE_FAILED',
          undefined,
          undefined,
          true,
        );
        expect(dismiss).toHaveBeenCalledOnceWith(
          { dismissed: true },
          undefined,
          BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
        );
      });
    }

    it('tells when the TDS parameter was not turned on', async () => {
      change.and.resolveTo(false);

      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(connected).toHaveBeenCalledTimes(1);
      expect(change).toHaveBeenCalledTimes(1);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });
  });

  describe('leaves out the device that is connected already', () => {
    const kinds: [BluetoothTypes, keyof ISettings][] = [
      [BluetoothTypes.SCALE, 'scale_id'],
      [BluetoothTypes.PRESSURE, 'pressure_id'],
      [BluetoothTypes.TEMPERATURE, 'temperature_id'],
      [BluetoothTypes.TDS, 'refractometer_id'],
    ];
    for (const [type, idField] of kinds) {
      it(
        `for a ${type} search`,
        withMockClock(async () => {
          settings.set({ ...new Settings(), [idField]: 'aa' });
          spyOn(bleManager, 'scanForDevicesAndReport').and.returnValue(
            of({ id: 'aa', type: 'X' }, { id: 'bb', type: 'X' }),
          );

          const chooser = await openChooser(type);

          expect(chooser.newDevices()).toEqual([
            {
              id: 'bb',
              type: 'X',
              title: 'X',
              line: 'BB',
              said: 'X, BB',
              lead: 'BB',
              word: '',
            },
          ]);
          chooser.ngOnDestroy();
          await drainMicrotasks();
        }),
      );
    }
  });
});

describe('BluetoothDeviceChooserPopoverComponent without a zone', () => {
  let scan: Subject<{ id: string; type: string; name?: string }>;
  let dismiss: jasmine.Spy;
  let stopScanning: jasmine.Spy;
  let phone: FakeBluetoothAccess;
  let openSettings: jasmine.Spy;
  let zonelessSettings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;

  beforeEach(() => {
    scan = new Subject();
    zonelessSettings = signal<DeepReadonly<ISettings>>({
      ...new Settings(),
      scale_id: 'connected',
    });
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    stopScanning = jasmine.createSpy('stopScanning').and.resolveTo();
    phone = new FakeBluetoothAccess();
    openSettings = jasmine.createSpy('openSettings').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideIonicAngular(),
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: Platform, useValue: { is: () => false, resume: NEVER } },
        {
          provide: UIAlert,
          useValue: {
            showMessage: () => Promise.resolve(),
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            withLoadingSpinner: <T>(action: () => Promise<T>) => action(),
          },
        },
        { provide: LocalNetworkAccess, useValue: { openSettings } },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: UIAnalytics, useValue: {} },
        { provide: PreparationCommands, useValue: {} },
        { provide: SettingsCommands, useValue: {} },
        {
          provide: SettingsStore,
          useValue: {
            settings: zonelessSettings,
          },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            ...phone,
            stopScanning,
            scanForDevicesAndReport: () => scan,
            connectedAsOther: () => undefined,
          },
        },
      ],
    });
  });

  async function render(_type: BluetoothTypes) {
    const fixture = TestBed.createComponent(
      BluetoothDeviceChooserPopoverComponent,
    );
    fixture.componentRef.setInput('bluetoothTypeSearch', _type);
    // The search starts after the permission checks resolve, or does not without the access.
    while (!scan.observed && !fixture.componentInstance.searchHint()) {
      await new Promise((_resolve) => setTimeout(_resolve));
    }
    await fixture.whenStable();
    return fixture;
  }

  /** Name and line of a radio, as two lines are read. */
  function radioText(radio: Element): string {
    return [...radio.querySelectorAll('.chooser-name, .chooser-line')]
      .map((part) => (part.textContent ?? '').trim())
      .join(' ');
  }

  /** The radios of the found devices the chooser does not know. */
  function shownDevices(_element: HTMLElement): string[] {
    return [..._element.querySelectorAll('.chooser-new-devices ion-radio')].map(
      radioText,
    );
  }

  it('shows a device the search reports outside the zone, but not the connected one', async () => {
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    // The scale in use stands there from the start.
    expect(marks(element)).toEqual(['bean row']);

    scan.next({ id: 'connected', type: 'LUNAR', name: 'LUNAR-1' });
    scan.next({ id: 'aa', type: 'LUNAR', name: 'LUNAR-2' });
    scan.next({ id: 'bb', type: 'DECENT' });
    await fixture.whenStable();

    expect(shownDevices(element)).toEqual(['LUNAR-2 AA', 'DECENT BB']);

    scan.complete();
    await fixture.whenStable();
    expect(marks(element)).toEqual([]);
    fixture.destroy();
  });

  /** The signs of what runs: which one, and how large. */
  function marks(element: HTMLElement): string[] {
    return [...element.querySelectorAll<HTMLElement>('app-busy-mark')].map(
      (mark) => [mark.dataset['look'], mark.dataset['size']].sort().join(' '),
    );
  }

  it('searches with the logo until the first device stands there, then with the bean in the last row', async () => {
    zonelessSettings.set({ ...new Settings() });
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    const searchAgain = element.querySelector<HTMLElement>(
      'app-sheet-head button',
    );
    document.body.append(element);
    searchAgain.focus();
    expect(marks(element)).toEqual(['large logo']);
    expect(element.querySelectorAll('ion-item').length).toBe(0);

    scan.next({ id: 'aa', type: 'LUNAR', name: 'LUNAR-2' });
    await fixture.whenStable();

    expect(marks(element)).toEqual(['bean row']);
    expect(
      element
        .querySelector('.chooser-new-devices')
        .compareDocumentPosition(element.querySelector('app-busy-mark')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The change of the sign leaves the focus where it was.
    expect(document.activeElement).toBe(searchAgain);

    scan.complete();
    await fixture.whenStable();
    expect(marks(element)).toEqual([]);
    expect(element.textContent).not.toContain(
      'BLUETOOTH_DEVICE_CHOOSER.SEARCHING',
    );
    fixture.destroy();
  });

  it('says nothing was found once the search ends without a device, and offers to search again in the foot', async () => {
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('BLUETOOTH_DEVICE_CHOOSER.SEARCHING');
    expect(element.textContent).not.toContain(
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND',
    );

    scan.complete();
    await fixture.whenStable();

    const nothing = element.querySelector('.chooser-nothing');
    expect(nothing?.querySelector('strong')?.textContent?.trim()).toBe(
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND',
    );
    expect(
      [...(nothing?.querySelectorAll('li') ?? [])].map((tip) =>
        tip.textContent?.trim(),
      ),
    ).toEqual([
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_NEARBY',
      'BLUETOOTH_DEVICE_CHOOSER.NOTHING_FOUND_OTHER_APP',
    ]);
    expect(element.textContent).not.toContain(
      'BLUETOOTH_DEVICE_CHOOSER.SEARCHING',
    );
    const foot = element.querySelectorAll('.chooser-foot ion-button');
    expect(foot[1].textContent?.trim()).toBe(
      'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
    );
    fixture.destroy();
  });

  /** The reason with its sign, and what stands beside and below it. */
  function reasonIn(element: HTMLElement) {
    const texts = (selector: string) =>
      [...element.querySelectorAll(selector)].map((each) =>
        each.textContent.trim(),
      );
    return {
      sign: !!element.querySelector('.chooser-hint ion-icon'),
      told: texts('.chooser-hint :is(strong, p)'),
      beside: texts('.chooser-hint button'),
      foot: texts('.chooser-foot ion-button'),
    };
  }

  it('says on an iPhone that Bluetooth is off or not allowed, with the settings quiet beside it', async () => {
    TestBed.inject(Platform).is = (name: string) => name === 'ios';
    phone.on = false;
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    const shown = {
      sign: true,
      told: [
        'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
        'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON_OR_ALLOW',
      ],
      beside: ['SCAN_OPEN_SETTINGS'],
      foot: ['CLOSE', 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN'],
    };
    expect(reasonIn(element)).toEqual(shown);

    openSettings.and.resolveTo(false);
    element.querySelector<HTMLElement>('.chooser-hint button').click();
    await drainMicrotasks();
    await fixture.whenStable();
    expect(reasonIn(element)).toEqual({ ...shown, beside: [] });
    fixture.destroy();
  });

  it('tells the reason once: in the card of a picked device, among the new devices again once that is cancelled', async () => {
    phone.on = false;
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    const chooser = fixture.componentInstance;
    scan.next({ id: 'aa', type: 'LUNAR', name: 'LUNAR-2' });
    scan.complete();
    const reasons = () =>
      [...element.querySelectorAll('.chooser-why')].map(
        (each) => each.parentElement.className,
      );
    await fixture.whenStable();
    expect(reasons()).toEqual(['chooser-hint']);

    chooser.problem.set({
      reason: 'bluetooth-off',
      device: {
        id: 'bb',
        type: 'LUNAR',
        name: '',
        title: 'Kitchen',
        short: '',
        found: false,
      },
      blocked: chooser.searchHint(),
    });
    await fixture.whenStable();
    expect(reasons().length).toBe(1);
    expect(
      element.querySelector('.chooser-problem .chooser-why'),
    ).not.toBeNull();
    expect(shownDevices(element)).toEqual(['LUNAR-2 AA']);

    // Without a device the card of the new ones is left out, not told as "nothing found".
    chooser.foundDevices.set([]);
    await fixture.whenStable();
    expect(element.querySelector('.chooser-nothing')).toBeNull();
    expect(element.textContent).not.toContain(
      'BLUETOOTH_DEVICE_CHOOSER.NEW_DEVICES',
    );

    chooser.cancel();
    await fixture.whenStable();
    expect(reasons()).toEqual(['chooser-hint']);
    fixture.destroy();
  });

  it('offers on Android to allow the access in the foot, and the settings once it asks no more', async () => {
    phone.nearby = false;
    phone.answer = () => (phone.askable = false);
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;
    const shown = {
      sign: true,
      told: [
        'PREPARATION_MACHINE_ERROR_PERMISSION_TITLE',
        'PREPARATION_MACHINE_ERROR_PERMISSION_TEXT',
      ],
      beside: [],
      foot: ['CLOSE', 'PREPARATION_MACHINE_ALLOW_ACCESS'],
    };
    expect(reasonIn(element)).toEqual(shown);
    expect(phone.asked).toEqual([]);

    element.querySelector<HTMLElement>('.chooser-research').click();
    await drainMicrotasks();
    await fixture.whenStable();
    expect(phone.asked).toEqual(['nearby']);
    expect(reasonIn(element)).toEqual({
      ...shown,
      foot: ['CLOSE', 'SCAN_OPEN_SETTINGS'],
    });
    element.querySelector<HTMLElement>('.chooser-research').click();
    expect(openSettings).toHaveBeenCalledTimes(1);

    // The same for a device that was picked: reason and button in its card.
    fixture.componentInstance.problem.set({
      reason: 'permission',
      device: {
        id: 'aa',
        type: 'LUNAR',
        name: '',
        title: 'Kitchen',
        short: '',
        found: false,
      },
      blocked: fixture.componentInstance.searchHint(),
    });
    await fixture.whenStable();
    const card = element.querySelector('.chooser-problem');
    expect(card.querySelector('strong').textContent).toBe(
      'PREPARATION_MACHINE_ERROR_PERMISSION_TITLE',
    );
    expect(card.querySelector('ion-button').textContent.trim()).toBe(
      'SCAN_OPEN_SETTINGS',
    );
    fixture.destroy();
  });

  it('is a sheet: its title as the heading, searching again at its end, Close and Connect as pills in a fixed foot', async () => {
    const fixture = await render(BluetoothTypes.SCALE);
    const element = fixture.nativeElement as HTMLElement;

    const head = element.querySelector('app-sheet-head');
    expect(head?.querySelector('h1')?.textContent?.trim()).toBe(
      'SEARCH_BLUETOOTH_DEVICES',
    );
    const headButtons = head?.querySelectorAll('button') ?? [];
    expect(headButtons.length).toBe(1);
    expect(headButtons[0].getAttribute('aria-label')).toBe(
      'A11Y.SEARCH_DEVICES_AGAIN',
    );
    const foot = element.querySelectorAll<HTMLIonButtonElement>(
      'ion-footer .chooser-foot ion-button',
    );
    expect(foot.length).toBe(2);
    // Close in ink, Connect the one main action.
    expect(foot[0].classList).toContain('bq-secondary');
    expect(foot[0].color).toBeUndefined();
    expect(foot[1].classList).toContain('bq-primary');
    expect(foot[1].color).toBe('accent');
    fixture.destroy();
  });

  it('lets the foot scroll with the devices at large text', async () => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    refreshTextScale(document);
    try {
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('ion-footer')).toBeNull();
      expect(element.querySelector('ion-content .chooser-foot')).not.toBeNull();
      fixture.destroy();
    } finally {
      root.style.fontSize = '';
      refreshTextScale(document);
    }
  });

  it('enables connecting once a device is chosen and hands a machine back', async () => {
    const fixture = await render(BluetoothTypes.MACHINE);
    const element = fixture.nativeElement as HTMLElement;
    const machine = { id: 'cc', type: 'METICULOUS', name: 'Meticulous' };
    scan.next(machine);
    await fixture.whenStable();
    const connectButton = element.querySelectorAll<HTMLIonButtonElement>(
      '.chooser-foot ion-button',
    )[1];
    expect(connectButton.disabled).toBeTrue();

    fixture.componentInstance.deviceSelection.set('cc');
    await fixture.whenStable();
    expect(connectButton.disabled).toBeFalse();

    await fixture.componentInstance.connect();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true, device: machine },
      undefined,
      BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
    );
    fixture.destroy();
  });

  it('ends only its own search when closed, so the scan of another caller keeps running', async () => {
    const fixture = await render(BluetoothTypes.SCALE);
    expect(stopScanning).not.toHaveBeenCalled();

    fixture.destroy();

    expect(scan.observed).toBeFalse();
    expect(stopScanning).not.toHaveBeenCalled();
  });

  it('starts over when the user searches again', async () => {
    const fixture = await render(BluetoothTypes.SCALE);
    scan.next({ id: 'aa', type: 'LUNAR', name: 'LUNAR-2' });
    fixture.componentInstance.deviceSelection.set('aa');
    await fixture.whenStable();

    fixture.componentInstance.research();
    await fixture.whenStable();

    expect(fixture.componentInstance.deviceSelection()).toBe('');
    expect(shownDevices(fixture.nativeElement as HTMLElement)).toEqual([]);
    fixture.destroy();
  });

  describe('known devices', () => {
    beforeEach(() => {
      zonelessSettings.set({
        ...new Settings(),
        scale_id: 'connected',
        scale_type: ScaleType.LUNAR,
        known_bluetooth_devices: [
          {
            kind: BluetoothTypes.SCALE,
            type: ScaleType.DECENT,
            id: 'kitchen',
            name: 'Decent Scale',
            label: '',
            last_connected: 0,
            platform: '',
          },
        ],
      });
    });

    function knownGroup(element: HTMLElement): HTMLElement | null {
      return element.querySelector(
        'ion-radio-group[aria-label="BLUETOOTH_DEVICE_CHOOSER.KNOWN_DEVICES"]',
      );
    }

    it('shows them under their own heading with the end of their id, no date and no whole id', async () => {
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      const headings = () =>
        [...element.querySelectorAll('h2')].map((heading) =>
          heading.textContent?.trim(),
        );

      // With known devices there is a row to end with from the start, and no heading without one.
      expect(marks(element)).toEqual(['bean row']);
      expect(headings()).toEqual(['BLUETOOTH_DEVICE_CHOOSER.KNOWN_DEVICES']);
      scan.next({ id: 'aa', type: 'LUNAR', name: 'LUNAR-2' });
      await fixture.whenStable();
      expect(headings()).toEqual([
        'BLUETOOTH_DEVICE_CHOOSER.KNOWN_DEVICES',
        'BLUETOOTH_DEVICE_CHOOSER.NEW_DEVICES',
      ]);
      const radios = [
        ...(knownGroup(element)?.querySelectorAll('ion-radio') ?? []),
      ];
      expect(radios.map(radioText)).toEqual([
        'LUNAR CTED',
        'Decent Scale CHEN',
      ]);
      expect(radios[1].getAttribute('aria-label')).toBe('Decent Scale, CHEN');
      expect(
        radios[1].querySelector('.chooser-line')?.getAttribute('aria-hidden'),
      ).toBe('true');
      fixture.destroy();
    });

    /** Where the focus rests once it has moved. */
    async function focusOn(wanted: () => Element | null): Promise<void> {
      for (
        let i = 0;
        i < 40 && (!wanted() || document.activeElement !== wanted());
        i++
      ) {
        await new Promise((_resolve) => requestAnimationFrame(_resolve));
      }
      expect(wanted()).not.toBeNull();
      expect(document.activeElement).toBe(wanted());
    }

    it('keeps the focus in the sheet: on what it connects, then on the device chosen or the title', async () => {
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      const chooser = fixture.componentInstance;
      document.body.append(element);
      chooser.deviceSelection.set('kitchen');
      await fixture.whenStable();

      void chooser.connect();
      await focusOn(() => element.querySelector('.chooser-busy .busy-text'));
      chooser.cancel();
      await focusOn(() => element.querySelector('ion-radio.radio-checked'));

      chooser.deviceSelection.set('');
      await fixture.whenStable();
      chooser.cancel();
      await focusOn(() => element.querySelector('app-sheet-head h1'));
      fixture.destroy();
    });

    it('moves the focus to the title once a search started in the foot takes its button away', async () => {
      phone.nearby = false;
      TestBed.inject(Platform).is = (name: string) => name === 'android';
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      document.body.append(element);
      const button = element.querySelector<HTMLElement>('.chooser-research');
      phone.answer = () => undefined;
      focusWhenShown(button);
      await focusOn(() => button);

      // Not allowed: the button stays, and the focus on it.
      button.click();
      await drainMicrotasks();
      await fixture.whenStable();
      expect(document.activeElement).toBe(button);

      phone.nearby = true;
      button.click();
      await focusOn(() => element.querySelector('app-sheet-head h1'));
      expect(button.isConnected).toBeFalse();
      fixture.destroy();
    });

    it('moves the focus to the title, too, when the search goes on by itself back from the settings', async () => {
      phone.nearby = false;
      phone.askable = false;
      const resume = new Subject<void>();
      Object.assign(TestBed.inject(Platform), {
        is: (name: string) => name === 'android',
        resume,
      });
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      document.body.append(element);
      const button = element.querySelector<HTMLElement>('.chooser-research');
      focusWhenShown(button);
      await focusOn(() => button);

      button.click();
      phone.nearby = true;
      resume.next();
      await focusOn(() => element.querySelector('app-sheet-head h1'));
      expect(scan.observed).toBeTrue();
      fixture.destroy();
    });

    it('offers to switch to another device and shows the offline problem with the focus on its message', async () => {
      const fixture = await render(BluetoothTypes.SCALE);
      const element = fixture.nativeElement as HTMLElement;
      const button = () =>
        element.querySelectorAll<HTMLIonButtonElement>(
          '.chooser-foot ion-button',
        )[1];

      fixture.componentInstance.deviceSelection.set('kitchen');
      await fixture.whenStable();
      expect(button().textContent?.trim()).toBe(
        'BLUETOOTH_DEVICE_CHOOSER.SWITCH_DEVICE_BUTTON',
      );

      void fixture.componentInstance.connect();
      while (fixture.componentInstance.busy()?.step !== 'searching') {
        await new Promise((_resolve) => setTimeout(_resolve));
      }
      await fixture.whenStable();
      expect(element.querySelector('.chooser-busy')?.textContent).toContain(
        'BLUETOOTH_DEVICE_CHOOSER.STEP.SEARCHING',
      );
      expect(button().disabled).toBeTrue();
      expect(marks(element.querySelector('.chooser-busy'))).toEqual([
        'bean row',
      ]);

      // The search ran its time without the device.
      scan.complete();
      while (!fixture.componentInstance.problem()) {
        await new Promise((_resolve) => setTimeout(_resolve));
      }
      await fixture.whenStable();
      await new Promise((_resolve) => setTimeout(_resolve));

      const problem = element.querySelector('[role="alertdialog"]');
      expect(problem?.textContent).toContain(
        'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.OFFLINE',
      );
      expect(problem?.getAttribute('aria-labelledby')).toBe(
        'chooser-problem-text',
      );
      // The message first, so that a screen reader reads it before the buttons.
      for (
        let i = 0;
        i < 30 && document.activeElement?.id !== 'chooser-problem-text';
        i++
      ) {
        await new Promise((_resolve) => requestAnimationFrame(_resolve));
      }
      expect(document.activeElement?.id).toBe('chooser-problem-text');
      expect(problem?.textContent).toContain(
        'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN',
      );

      // Trying again would not give the device a pressure sensor.
      fixture.componentInstance.problem.update((shown) => ({
        ...shown,
        reason: 'no-pressure',
      }));
      await fixture.whenStable();
      expect(problem?.textContent).toContain(
        'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.NO_PRESSURE',
      );
      expect(problem?.textContent).not.toContain(
        'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN',
      );
      fixture.destroy();
    });
  });
});

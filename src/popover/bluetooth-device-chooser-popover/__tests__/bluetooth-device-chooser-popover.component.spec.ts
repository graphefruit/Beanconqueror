import { ChangeDetectorRef, signal } from '@angular/core';
import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
  tick,
} from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BluetoothDeviceChooserPopoverComponent } from '../bluetooth-device-chooser-popover.component';

describe('BluetoothDeviceChooserPopoverComponent', () => {
  const SCAN_TIMEOUT = 60_000;
  let stopScan: jasmine.Spy;
  let bleManager: CoffeeBluetoothDevicesService;
  let announce: jasmine.Spy;
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;
  let change: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let showTdsEverywhere: jasmine.Spy;
  let spinner: string[];

  beforeEach(() => {
    settings = signal<DeepReadonly<ISettings>>(new Settings());
    change = jasmine.createSpy('change').and.resolveTo(true);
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
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: ModalController, useValue: { dismiss } },
        { provide: Platform, useValue: { is: () => false } },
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
          useValue: { instant: (key: string) => `text of ${key}` },
        },
        { provide: PreparationCommands, useValue: { showTdsEverywhere } },
        // For the Bluetooth service, not the chooser.
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change } },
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

  function openChooser(): BluetoothDeviceChooserPopoverComponent {
    const chooser = TestBed.runInInjectionContext(
      () => new BluetoothDeviceChooserPopoverComponent(),
    );
    chooser.bluetoothTypeSearch = BluetoothTypes.SCALE;
    chooser.ngOnInit();
    flushMicrotasks();
    return chooser;
  }

  it('keeps the search of a reopened chooser running when the closed one times out', fakeAsync(() => {
    const closed = openChooser();
    tick(SCAN_TIMEOUT / 2);
    closed.ngOnDestroy();
    flushMicrotasks();

    const reopened = openChooser();
    const stopsBefore = stopScan.calls.count();
    tick(SCAN_TIMEOUT - 1);

    expect(stopScan.calls.count()).toBe(stopsBefore);
    expect(reopened.searchRunning).toBeTrue();

    tick(1);
    expect(stopScan.calls.count()).toBe(stopsBefore + 1);
    expect(reopened.searchRunning).toBeFalse();
    reopened.ngOnDestroy();
    flushMicrotasks();
  }));

  it('leaves no search timer behind when it is closed', fakeAsync(() => {
    const chooser = openChooser();
    chooser.ngOnDestroy();
    flushMicrotasks();
    const stopsAfterClose = stopScan.calls.count();

    tick(SCAN_TIMEOUT);

    expect(stopScan.calls.count()).toBe(stopsAfterClose);
  }));

  it('lets the start scan finish when the chooser closes during it', fakeAsync(() => {
    const chooser = openChooser();
    let found: boolean | undefined;
    void bleManager
      .findDeviceWithDirectIds(['aa'], 8000)
      .then((result) => (found = result));
    tick(1000);

    chooser.ngOnDestroy();
    tick(SCAN_TIMEOUT + 10_000);

    expect(found).toBeFalse();
  }));

  describe('hint why no device is found', () => {
    const PERMISSION_MISSING =
      'BLUETOOTH_DEVICE_CHOOSER_HINT.PERMISSION_MISSING';

    const cases: {
      name: string;
      location: [has: boolean, request?: boolean];
      bluetooth: [has: boolean, request?: boolean];
      enabled: boolean;
      hint: string | undefined;
    }[] = [
      {
        name: 'none when everything is allowed and on',
        location: [true],
        bluetooth: [true],
        enabled: true,
        hint: undefined,
      },
      {
        name: 'none when the user allows what was asked',
        location: [false, true],
        bluetooth: [false, true],
        enabled: true,
        hint: undefined,
      },
      {
        name: 'the permission when the location is denied',
        location: [false, false],
        bluetooth: [true],
        enabled: true,
        hint: PERMISSION_MISSING,
      },
      {
        name: 'the permission when Bluetooth is denied',
        location: [true],
        bluetooth: [false, false],
        enabled: true,
        hint: PERMISSION_MISSING,
      },
      {
        name: 'the permission before Bluetooth being off',
        location: [true],
        bluetooth: [false, false],
        enabled: false,
        hint: PERMISSION_MISSING,
      },
      {
        name: 'Bluetooth being off',
        location: [true],
        bluetooth: [true],
        enabled: false,
        hint: 'BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF',
      },
    ];

    for (const { name, location, bluetooth, enabled, hint } of cases) {
      it(`is ${name}`, fakeAsync(() => {
        (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(
          location[0],
        );
        spyOn(bleManager, 'requestLocationPermissions').and.resolveTo(
          location[1],
        );
        (bleManager.hasBluetoothPermission as jasmine.Spy).and.resolveTo(
          bluetooth[0],
        );
        spyOn(bleManager, 'requestBluetoothPermissions').and.resolveTo(
          bluetooth[1],
        );
        (bleManager.isBleEnabled as jasmine.Spy).and.resolveTo(enabled);

        const chooser = openChooser();

        expect(chooser.searchHint).toBe(hint);
        if (hint) {
          expect(announce).toHaveBeenCalledWith(`text of ${hint}`);
        } else {
          expect(announce).not.toHaveBeenCalled();
        }
        chooser.ngOnDestroy();
        flushMicrotasks();
      }));
    }

    it('stays until a search again finds everything allowed', fakeAsync(() => {
      (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(false);
      spyOn(bleManager, 'requestLocationPermissions').and.resolveTo(false);
      const chooser = openChooser();
      expect(chooser.searchHint).toBe(PERMISSION_MISSING);

      (bleManager.hasLocationPermission as jasmine.Spy).and.resolveTo(true);
      chooser.research();
      flushMicrotasks();

      expect(chooser.searchHint).toBeUndefined();
      chooser.ngOnDestroy();
      flushMicrotasks();
    }));
  });

  describe('no devices found', () => {
    const NO_DEVICES = 'text of NO_DEVICES_FOUND_PLEASE_TRY_AGAIN';

    it('is announced when the search ends without a device', fakeAsync(() => {
      const chooser = openChooser();
      tick(SCAN_TIMEOUT);

      expect(chooser.searchRunning).toBeFalse();
      expect(announce).toHaveBeenCalledOnceWith(NO_DEVICES);
      chooser.ngOnDestroy();
      flushMicrotasks();
    }));

    it('is not announced when the search ends with a device', fakeAsync(() => {
      const chooser = openChooser();
      chooser.foundDevices = [{ id: 'aa', type: 'LUNAR' }];
      tick(SCAN_TIMEOUT);

      expect(announce).not.toHaveBeenCalled();
      chooser.ngOnDestroy();
      flushMicrotasks();
    }));

    it('is not announced when the chooser closes or searches again', fakeAsync(() => {
      const chooser = openChooser();
      chooser.research();
      flushMicrotasks();
      chooser.ngOnDestroy();
      flushMicrotasks();
      tick(SCAN_TIMEOUT);

      expect(announce).not.toHaveBeenCalled();
    }));
  });

  describe('connecting a device', () => {
    const connected = async (
      _type: unknown,
      _id: string,
      _retry?: boolean,
      found?: () => void,
    ): Promise<void> => found?.();

    async function connect(
      type: BluetoothTypes,
      device: { id: string; type: string },
    ): Promise<void> {
      const chooser = TestBed.runInInjectionContext(
        () => new BluetoothDeviceChooserPopoverComponent(),
      );
      chooser.bluetoothTypeSearch = type;
      chooser.foundDevices = [device];
      chooser.deviceSelection = device.id;
      await chooser.connect();
    }

    beforeEach(() => {
      spyOn(bleManager, 'autoConnectScale').and.callFake(connected);
      spyOn(bleManager, 'autoConnectPressureDevice').and.callFake(connected);
      spyOn(bleManager, 'autoConnectTemperatureDevice').and.callFake(connected);
      spyOn(bleManager, 'autoConnectRefractometerDevice').and.callFake(
        connected,
      );
    });

    it('stores the scale', async () => {
      await connect(BluetoothTypes.SCALE, { id: 'aa', type: ScaleType.LUNAR });

      expect(change).toHaveBeenCalledOnceWith({
        scale_id: 'aa',
        scale_type: ScaleType.LUNAR,
      });
      expect(showMessage).not.toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores the command delay a DiFluid scale needs', async () => {
      await connect(BluetoothTypes.SCALE, {
        id: 'aa',
        type: ScaleType.DIFLUIDMICROBALANCE,
      });

      expect(change).toHaveBeenCalledOnceWith({
        scale_id: 'aa',
        scale_type: ScaleType.DIFLUIDMICROBALANCE,
        bluetooth_command_delay: 300,
      });
    });

    it('stores the pressure device', async () => {
      await connect(BluetoothTypes.PRESSURE, { id: 'bb', type: 'POPSICLE' });

      expect(change).toHaveBeenCalledOnceWith({
        pressure_id: 'bb',
        pressure_type: 'POPSICLE',
      });
    });

    it('stores the temperature device', async () => {
      await connect(BluetoothTypes.TEMPERATURE, { id: 'cc', type: 'ETI' });

      expect(change).toHaveBeenCalledOnceWith({
        temperature_id: 'cc',
        temperature_type: 'ETI',
      });
    });

    it('stores the refractometer and turns on the TDS parameter', async () => {
      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(change.calls.allArgs()).toEqual([
        [{ refractometer_id: 'dd', refractometer_type: 'R2' }],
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

      expect(change).toHaveBeenCalledOnceWith({
        refractometer_id: 'dd',
        refractometer_type: 'R2',
      });
    });

    it('tells when the device was not stored and closes anyway', async () => {
      change.and.resolveTo(false);

      await connect(BluetoothTypes.PRESSURE, { id: 'bb', type: 'POPSICLE' });

      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('tells when the TDS parameter was not turned on', async () => {
      change.and.returnValues(Promise.resolve(true), Promise.resolve(false));

      await connect(BluetoothTypes.TDS, { id: 'dd', type: 'R2' });

      expect(change).toHaveBeenCalledTimes(2);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
    });
  });

  it('leaves out the device that is connected already', fakeAsync(() => {
    const withScale = new Settings();
    withScale.scale_id = 'aa';
    settings.set(withScale);
    spyOn(bleManager, 'scanForDevicesAndReport').and.returnValue(
      of({ id: 'aa', type: 'LUNAR' }, { id: 'bb', type: 'LUNAR' }),
    );

    const chooser = openChooser();

    expect(chooser.foundDevices).toEqual([{ id: 'bb', type: 'LUNAR' }]);
    chooser.ngOnDestroy();
    flushMicrotasks();
  }));
});

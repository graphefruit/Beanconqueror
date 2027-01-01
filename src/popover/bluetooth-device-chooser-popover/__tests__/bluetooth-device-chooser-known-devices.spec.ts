import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  CoffeeBluetoothDevicesService,
  PickedDeviceConnection,
} from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../../../services/local-network-access.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { DeepReadonly } from '../../../stores/core/read-only';
import { FakeScale } from '../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../stores/devices/device-state';
import { SensorPairs } from '../../../stores/devices/sensor-pairs';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  advance,
  drainMicrotasks,
  withMockClock,
} from '../../../test-utils/fake-clock';
import {
  ANDROID_SCAN_SETTLE_MS,
  BluetoothDeviceChooserPopoverComponent,
  PICKED_SEARCH_MS,
} from '../bluetooth-device-chooser-popover.component';

interface ScanHit {
  id: string;
  type: string;
  name?: string;
}

/** The focus moves to a problem after the next render, which a test without a fixture runs as a timer. */
function withClock(spec: () => Promise<void>): () => Promise<void> {
  return withMockClock(async () => {
    await spec();
    await advance(0);
  });
}

const OLD_ID = 'AA:BB:CC:DD:EE:01';
const NEW_ID = 'AA:BB:CC:DD:EE:02';

function known(fields: Partial<IKnownBluetoothDevice>): IKnownBluetoothDevice {
  return {
    kind: BluetoothTypes.SCALE,
    type: ScaleType.LUNAR,
    id: NEW_ID,
    name: 'LUNAR-2',
    label: '',
    last_connected: 1_800_000_000,
    platform: '',
    ...fields,
  };
}

describe('BluetoothDeviceChooserPopoverComponent with known devices', () => {
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;
  let scans: Subject<ScanHit>[];
  let connections: ((result: PickedDeviceConnection) => void)[];
  let order: string[];
  let fake: Record<
    | 'hasLocationPermission'
    | 'hasBluetoothPermission'
    | 'permissionAskable'
    | 'isBleEnabled'
    | 'requestLocationPermissions'
    | 'requestBluetoothPermissions'
    | 'enableIOSBluetooth'
    | 'scanForDevicesAndReport'
    | 'connectedAsOther'
    | 'connectPickedDevice'
    | 'disconnectById'
    | 'disconnect'
    | 'disconnectPressureDevice'
    | 'disconnectTemperatureDevice'
    | 'disconnectRefractometerDevice'
    | 'getScale'
    | 'getPressureDevice'
    | 'getTemperatureDevice'
    | 'getRefractometerDevice'
    | 'useScale'
    | 'endScaleTrial'
    | 'leaveScale'
    | 'connectScale',
    jasmine.Spy
  >;

  let change: jasmine.Spy;
  let connected: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let offerOther: jasmine.Spy;
  let useAsThermometer: jasmine.Spy;
  let pause: Subject<void>;
  let resume: Subject<void>;
  let openSettings: jasmine.Spy;
  let platformName: string;

  beforeEach(() => {
    scans = [];
    connections = [];
    order = [];
    platformName = '';
    pause = new Subject();
    resume = new Subject();
    openSettings = jasmine.createSpy('openSettings').and.resolveTo(true);
    settings = signal<DeepReadonly<ISettings>>({
      ...new Settings(),
      known_bluetooth_devices: [
        known({}),
        known({ id: OLD_ID, name: 'LUNAR-1', last_connected: 1_700_000_000 }),
      ],
    });
    fake = {
      hasLocationPermission: jasmine.createSpy().and.resolveTo(true),
      hasBluetoothPermission: jasmine.createSpy().and.resolveTo(true),
      permissionAskable: jasmine.createSpy().and.resolveTo(true),
      isBleEnabled: jasmine.createSpy().and.resolveTo(true),
      requestLocationPermissions: jasmine.createSpy().and.resolveTo(false),
      requestBluetoothPermissions: jasmine.createSpy().and.resolveTo(false),
      enableIOSBluetooth: jasmine.createSpy().and.resolveTo(),
      scanForDevicesAndReport: jasmine.createSpy().and.callFake(() => {
        const scan = new Subject<ScanHit>();
        scans.push(scan);
        return scan;
      }),
      connectedAsOther: jasmine.createSpy().and.returnValue(undefined),
      connectPickedDevice: jasmine
        .createSpy()
        .and.callFake((_kind: unknown, _type: string, id: string) => {
          order.push(`connect ${id}`);
          return new Promise<PickedDeviceConnection>((resolve) =>
            connections.push(resolve),
          );
        }),
      disconnectById: jasmine.createSpy().and.callFake((id: string) => {
        order.push(`disconnect by id ${id}`);
        return Promise.resolve();
      }),
      disconnect: jasmine.createSpy().and.callFake((id: string) => {
        order.push(`disconnect ${id}`);
        return Promise.resolve(true);
      }),
      disconnectPressureDevice: jasmine.createSpy().and.resolveTo(true),
      disconnectTemperatureDevice: jasmine.createSpy().and.resolveTo(true),
      disconnectRefractometerDevice: jasmine.createSpy().and.resolveTo(true),
      getScale: jasmine.createSpy().and.returnValue(null),
      getPressureDevice: jasmine.createSpy().and.returnValue(null),
      getTemperatureDevice: jasmine.createSpy().and.returnValue(null),
      getRefractometerDevice: jasmine.createSpy().and.returnValue(null),
      useScale: jasmine.createSpy('useScale'),
      endScaleTrial: jasmine.createSpy('endScaleTrial'),
      leaveScale: jasmine.createSpy('leaveScale').and.callFake((id: string) => {
        order.push(`leave ${id}`);
        return Promise.resolve(true);
      }),
      connectScale: jasmine
        .createSpy('connectScale')
        .and.callFake((id: string) => {
          order.push(`connect again ${id}`);
          return Promise.resolve('connected');
        }),
    };
    change = jasmine.createSpy('change').and.callFake((patch: object) => {
      order.push(`store ${JSON.stringify(patch)}`);
      settings.update((current) => ({ ...current, ...patch }));
      return Promise.resolve(true);
    });
    connected = jasmine.createSpy('connected').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce');
    offerOther = jasmine.createSpy('offerOther').and.resolveTo();
    useAsThermometer = jasmine.createSpy('useAsThermometer');

    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: {
            is: (name: string) => name === platformName,
            pause,
            resume,
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showMessage,
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            withLoadingSpinner: <T>(action: () => Promise<T>) => action(),
          },
        },
        { provide: Announcer, useValue: { announce } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params?: { name?: string }) =>
              `${key}(${params?.name ?? ''})`,
          },
        },
        { provide: PreparationCommands, useValue: {} },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change, connected } },
        { provide: CoffeeBluetoothDevicesService, useValue: fake },
        { provide: LocalNetworkAccess, useValue: { openSettings } },
        { provide: SensorPairs, useValue: { offerOther, useAsThermometer } },
      ],
    });
  });

  function chooserFor(
    type: BluetoothTypes = BluetoothTypes.SCALE,
    props: { addScale?: boolean; replaceId?: string } = {},
  ): BluetoothDeviceChooserPopoverComponent {
    const chooser = TestBed.runInInjectionContext(
      () => new BluetoothDeviceChooserPopoverComponent(),
    );
    // The modal sets these inputs; without a component ref the test stands in for it.
    Object.defineProperty(chooser, 'bluetoothTypeSearch', {
      value: signal(type),
    });
    Object.defineProperty(chooser, 'addScale', {
      value: signal(props.addScale ?? false),
    });
    Object.defineProperty(chooser, 'replaceId', {
      value: signal(props.replaceId),
    });
    return chooser;
  }

  async function openChooser(
    type: BluetoothTypes = BluetoothTypes.SCALE,
    props: { addScale?: boolean; replaceId?: string } = {},
  ): Promise<BluetoothDeviceChooserPopoverComponent> {
    const chooser = chooserFor(type, props);
    void chooser.ngOnInit();
    await drainMicrotasks();
    return chooser;
  }

  /** Picks a device and presses the button. */
  async function pick(
    chooser: BluetoothDeviceChooserPopoverComponent,
    id: string,
  ): Promise<void> {
    chooser.deviceSelection.set(id);
    void chooser.connect();
    await drainMicrotasks();
  }

  function lastScan(): Subject<ScanHit> {
    return scans[scans.length - 1];
  }

  function withActiveScale() {
    settings.update((current) => ({
      ...current,
      scale_id: OLD_ID,
      scale_type: ScaleType.LUNAR,
    }));
  }

  it('lists the known devices first, the one in use on top, and not again under the new ones', async () => {
    withActiveScale();
    const chooser = await openChooser();
    scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR, name: 'LUNAR-2' });
    scans[0].next({ id: 'ff', type: ScaleType.DECENT });

    expect(chooser.knownDevices().map((row) => [row.id, row.status])).toEqual([
      [OLD_ID, 'searching'],
      [NEW_ID, 'in-range'],
    ]);
    expect(chooser.newDevices().map((device) => device.id)).toEqual(['ff']);
    chooser.ngOnDestroy();
  });

  it('selecting devices neither searches, connects nor disconnects', async () => {
    withActiveScale();
    const chooser = await openChooser();
    // Nothing picked yet: the button connects, it does not switch.
    expect(chooser.switching()).toBeFalse();

    chooser.deviceSelection.set(NEW_ID);
    chooser.deviceSelection.set(OLD_ID);
    chooser.deviceSelection.set(NEW_ID);
    await drainMicrotasks();

    expect(scans.length).toBe(1);
    expect(fake.connectPickedDevice).not.toHaveBeenCalled();
    expect(fake.disconnect).not.toHaveBeenCalled();
    expect(fake.disconnectById).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
    expect(chooser.switching()).toBeTrue();
    chooser.ngOnDestroy();
  });

  it('does not connect the device in use again', async () => {
    withActiveScale();
    const chooser = await openChooser();
    chooser.deviceSelection.set(OLD_ID);

    expect(chooser.connectDisabled()).toBeTrue();
    await chooser.connect();
    expect(scans.length).toBe(1);
    chooser.ngOnDestroy();
  });

  it(
    'searches for a picked known device and connects it once found',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);

      expect(scans[0].observed).toBeFalse();
      expect(scans.length).toBe(2);
      // Named with the end of its id, which tells it from another of the same name.
      expect(chooser.busy()).toEqual({
        step: 'searching',
        title: 'LUNAR-2 · EE02',
      });
      expect(announce).toHaveBeenCalledWith(
        'BLUETOOTH_DEVICE_CHOOSER.STEP.SEARCHING(LUNAR-2 · EE02)',
      );

      lastScan().next({ id: 'ff', type: ScaleType.DECENT });
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
      // Ids differ in case between plugin versions.
      lastScan().next({
        id: NEW_ID.toLowerCase(),
        type: ScaleType.LUNAR,
        name: 'LUNAR-2',
      });
      await drainMicrotasks();

      expect(lastScan().observed).toBeFalse();
      expect(fake.connectPickedDevice).toHaveBeenCalledOnceWith(
        BluetoothTypes.SCALE,
        ScaleType.LUNAR,
        NEW_ID.toLowerCase(),
        30_000,
      );
      expect(connected).not.toHaveBeenCalled();

      connections[0]('connected');
      await drainMicrotasks();

      expect(connected).toHaveBeenCalledTimes(1);
      const [patch, device] = connected.calls.mostRecent().args;
      expect(patch).toEqual({
        scale_id: NEW_ID.toLowerCase(),
        scale_type: ScaleType.LUNAR,
      });
      expect(device).toEqual({
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: NEW_ID.toLowerCase(),
        name: 'LUNAR-2',
        platform: '',
      });
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(chooser.problem()).toBeUndefined();
    }),
  );

  it(
    'says the device is offline when the search ran its time, and stores nothing',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);

      await advance(PICKED_SEARCH_MS - 1);
      expect(chooser.problem()).toBeUndefined();
      await advance(1);

      expect(chooser.problem()?.reason).toBe('offline');
      expect(chooser.busy()).toBeUndefined();
      expect(lastScan().observed).toBeFalse();
      expect(announce).toHaveBeenCalledWith(
        'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.OFFLINE(LUNAR-2 · EE02)',
      );
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
      expect(change).not.toHaveBeenCalled();
      expect(connected).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();

      // Switched on again: trying again searches once more and connects.
      void chooser.retry();
      await drainMicrotasks();
      expect(chooser.problem()).toBeUndefined();
      lastScan().next({ id: NEW_ID, type: ScaleType.LUNAR });
      await drainMicrotasks();
      connections[0]('connected');
      await drainMicrotasks();
      expect(connected).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'says offline also when its search ends early',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      lastScan().complete();
      await drainMicrotasks();

      expect(chooser.problem()?.reason).toBe('offline');
    }),
  );

  it(
    'starts its search again once when another scan takes it over',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      const displaced = lastScan();

      displaced.error(new Error('displaced'));
      await drainMicrotasks();

      expect(scans.length).toBe(3);
      expect(chooser.problem()).toBeUndefined();
      lastScan().next({ id: NEW_ID, type: ScaleType.LUNAR });
      await drainMicrotasks();
      expect(fake.connectPickedDevice).toHaveBeenCalledTimes(1);
      chooser.ngOnDestroy();
    }),
  );

  it(
    'says the search was interrupted, not offline, when it is taken over again',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      lastScan().error(new Error('displaced'));
      await drainMicrotasks();
      lastScan().error(new Error('displaced'));
      await drainMicrotasks();

      expect(chooser.problem()?.reason).toBe('interrupted');
      expect(scans.length).toBe(3);
      await advance(PICKED_SEARCH_MS);
      expect(chooser.problem()?.reason).toBe('interrupted');
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
    }),
  );

  it(
    'says Bluetooth is off instead of offline and does not search',
    withClock(async () => {
      const chooser = await openChooser();
      fake.isBleEnabled.and.resolveTo(false);
      await pick(chooser, NEW_ID);

      expect(chooser.problem()?.reason).toBe('bluetooth-off');
      expect(scans.length).toBe(1);
      // The problem says it; no second message on top.
      expect(showMessage).not.toHaveBeenCalled();
    }),
  );

  it(
    'says the permission is missing instead of offline and does not search',
    withClock(async () => {
      const chooser = await openChooser();
      fake.hasBluetoothPermission.and.resolveTo(false);
      await pick(chooser, NEW_ID);
      await drainMicrotasks();

      expect(chooser.problem()?.reason).toBe('permission');
      expect(fake.requestBluetoothPermissions).toHaveBeenCalled();
      expect(scans.length).toBe(1);
    }),
  );

  it(
    'leads into the settings once Android asks no more, and searches once on the way back',
    withClock(async () => {
      fake.hasBluetoothPermission.and.resolveTo(false);
      const chooser = await openChooser();
      expect(chooser.searchHint()?.action).toBe('ask');
      // Opening the search asks nothing.
      expect(showMessage).not.toHaveBeenCalled();

      // Asked with a press, and refused for good.
      fake.requestBluetoothPermissions.and.callFake(() => {
        fake.permissionAskable.and.resolveTo(false);
        return Promise.resolve(false);
      });
      chooser.searchAgain();
      await drainMicrotasks();
      expect(chooser.searchHint()?.action).toBe('settings');
      const before = scans.length;

      // On Android both the settings and the app tell of the return.
      openSettings.and.callFake(() => {
        fake.hasBluetoothPermission.and.resolveTo(true);
        resume.next();
        return Promise.resolve(true);
      });
      chooser.searchAgain();
      resume.next();
      await drainMicrotasks();

      expect(openSettings).toHaveBeenCalledTimes(1);
      expect(chooser.searchHint()).toBeUndefined();
      expect(scans.length).toBe(before + 1);
      expect(fake.requestBluetoothPermissions).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'reads the reason anew when the user comes back, and asks nothing by itself',
    withClock(async () => {
      fake.hasBluetoothPermission.and.resolveTo(false);
      const chooser = await openChooser();
      const before = scans.length;
      fake.permissionAskable.and.resolveTo(false);

      resume.next();
      await drainMicrotasks();

      expect(chooser.searchHint()?.action).toBe('settings');
      expect(scans.length).toBe(before);
      expect(fake.requestBluetoothPermissions).not.toHaveBeenCalled();
    }),
  );

  it(
    'starts no scan without the access, which would ask once more by itself, and still shows a sensor in use as the other kind',
    withClock(async () => {
      fake.hasBluetoothPermission.and.resolveTo(false);
      fake.connectedAsOther.and.returnValue({ id: 'ff', type: 'X', name: '' });
      const chooser = await openChooser(BluetoothTypes.PRESSURE);

      expect(fake.requestBluetoothPermissions).not.toHaveBeenCalled();
      expect(scans.length).toBe(0);
      expect(chooser.newDevices().map((device) => device.id)).toEqual(['ff']);
      expect(chooser.searchHint()?.action).toBe('ask');

      fake.hasBluetoothPermission.and.resolveTo(true);
      chooser.searchAgain();
      await drainMicrotasks();
      expect(scans.length).toBe(1);
      chooser.ngOnDestroy();
    }),
  );

  it(
    'still scans where Bluetooth seems to be off, as an iPhone may report it late',
    withClock(async () => {
      fake.isBleEnabled.and.resolveTo(false);
      const chooser = await openChooser();

      expect(chooser.searchHint()?.reason).toBe('bluetooth-off');
      expect(scans.length).toBe(1);
      chooser.ngOnDestroy();
    }),
  );

  it(
    'announces the reason on the way back only where it changed',
    withClock(async () => {
      fake.hasBluetoothPermission.and.resolveTo(false);
      fake.permissionAskable.and.resolveTo(false);
      const chooser = await openChooser();
      announce.calls.reset();

      resume.next();
      await drainMicrotasks();
      expect(announce).not.toHaveBeenCalled();

      // Allowed in the settings, but Bluetooth is off.
      fake.hasBluetoothPermission.and.resolveTo(true);
      fake.isBleEnabled.and.resolveTo(false);
      resume.next();
      await drainMicrotasks();
      expect(announce.calls.allArgs()).toEqual([
        ['BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF_SCREEN_READER()'],
      ]);

      // The card of a picked device likewise.
      await pick(chooser, NEW_ID);
      fake.hasBluetoothPermission.and.resolveTo(false);
      announce.calls.reset();
      resume.next();
      await drainMicrotasks();
      expect(chooser.problem()?.reason).toBe('permission');
      expect(announce.calls.allArgs()).toEqual([
        ['BLUETOOTH_DEVICE_CHOOSER_HINT.NO_ACCESS_SCREEN_READER()'],
      ]);
      chooser.ngOnDestroy();
    }),
  );

  it(
    'no longer says the access is missing once it was allowed for a picked device',
    withClock(async () => {
      fake.hasBluetoothPermission.and.resolveTo(false);
      const chooser = await openChooser();
      expect(chooser.searchHint()?.reason).toBe('permission');

      fake.requestBluetoothPermissions.and.callFake(() => {
        fake.hasBluetoothPermission.and.resolveTo(true);
        return Promise.resolve(true);
      });
      await pick(chooser, NEW_ID);

      expect(chooser.busy()?.step).toBe('searching');
      expect(chooser.searchHint()).toBeUndefined();
      // Nothing was searched for among the new devices.
      expect(chooser.nothingFound()).toBeFalse();
      chooser.cancel();
    }),
  );

  it(
    'offers the same way for a picked device and looks for it once it is allowed',
    withClock(async () => {
      const chooser = await openChooser();
      fake.hasBluetoothPermission.and.resolveTo(false);
      fake.permissionAskable.and.resolveTo(false);
      await pick(chooser, NEW_ID);
      expect(chooser.problem()?.blocked?.button).toBe('SCAN_OPEN_SETTINGS');
      expect(announce.calls.mostRecent().args[0]).toContain(
        'BLUETOOTH_DEVICE_CHOOSER_HINT.NO_ACCESS_SCREEN_READER',
      );

      chooser.tryAgain();
      resume.next();
      await drainMicrotasks();
      expect(openSettings).toHaveBeenCalledTimes(1);
      expect(chooser.problem()?.reason).toBe('permission');
      expect(scans.length).toBe(1);

      fake.hasBluetoothPermission.and.resolveTo(true);
      resume.next();
      resume.next();
      await drainMicrotasks();
      expect(chooser.busy()?.step).toBe('searching');
      expect(scans.length).toBe(2);
      chooser.cancel();
    }),
  );

  it(
    'tries a picked device again once Bluetooth is on',
    withClock(async () => {
      const chooser = await openChooser();
      fake.isBleEnabled.and.resolveTo(false);
      await pick(chooser, NEW_ID);
      expect(chooser.problem()?.blocked?.button).toBe(
        'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
      );

      fake.isBleEnabled.and.resolveTo(true);
      chooser.tryAgain();
      await drainMicrotasks();
      expect(openSettings).not.toHaveBeenCalled();
      expect(chooser.busy()?.step).toBe('searching');
      chooser.cancel();
    }),
  );

  it(
    'offers a sensor as the other kind once it is stored, and closes then',
    withClock(async () => {
      const chooser = await openChooser(BluetoothTypes.TEMPERATURE);
      const hit = { id: NEW_ID, type: 'GEISINGER', name: 'G' };
      scans[0].next(hit);
      await pick(chooser, NEW_ID);
      offerOther.and.callFake(() => {
        expect(connected).toHaveBeenCalledTimes(1);
        expect(dismiss).not.toHaveBeenCalled();
        return Promise.resolve();
      });
      connections[0]('connected');
      await drainMicrotasks();

      expect(offerOther.calls.mostRecent().args[0]).toBe(
        BluetoothTypes.TEMPERATURE,
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'says what became of a device without a pressure sensor, and leaves it as one only then',
    withClock(async () => {
      settings.update((current) => ({
        ...current,
        pressure_id: OLD_ID,
        pressure_type: 'PRS' as never,
      }));
      const chooser = await openChooser(BluetoothTypes.PRESSURE);
      scans[0].next({ id: NEW_ID, type: 'GEISINGER', name: 'G' });
      await pick(chooser, NEW_ID);
      useAsThermometer.and.callFake(() => {
        expect(order).not.toContain(`disconnect by id ${NEW_ID}`);
        return Promise.resolve('thermometer-set-up');
      });
      connections[0]('no-pressure');
      await drainMicrotasks();

      expect(order).toContain(`disconnect by id ${NEW_ID}`);
      expect(chooser.problem()?.reason).toBe('thermometer-set-up');
      // The pressure sensor it was to replace can be connected again.
      expect(chooser.problem()?.previous?.id).toBe(OLD_ID);
      expect(chooser.canRetry()).toBeFalse();
      expect(connected).not.toHaveBeenCalled();
    }),
  );

  it(
    'shows nothing more of a device without a pressure sensor once cancelled',
    withClock(async () => {
      const chooser = await openChooser(BluetoothTypes.PRESSURE);
      scans[0].next({ id: NEW_ID, type: 'GEISINGER', name: 'G' });
      await pick(chooser, NEW_ID);
      let done: (result: string) => void = () => undefined;
      useAsThermometer.and.returnValue(
        new Promise((resolve) => (done = resolve)),
      );
      connections[0]('no-pressure');
      await drainMicrotasks();
      chooser.cancel();
      done('no-pressure');
      await drainMicrotasks();

      expect(fake.disconnectById).toHaveBeenCalledOnceWith(
        NEW_ID,
        BluetoothTypes.PRESSURE,
      );
      expect(chooser.problem()).toBeUndefined();
    }),
  );

  it(
    'tells when connecting timed out and stores nothing',
    withClock(async () => {
      const chooser = await openChooser();
      scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
      await pick(chooser, NEW_ID);
      // Found by the search of the chooser: connected without another search.
      expect(scans.length).toBe(1);
      expect(fake.connectPickedDevice).toHaveBeenCalledTimes(1);

      connections[0]('timeout');
      await drainMicrotasks();

      expect(chooser.problem()?.reason).toBe('timeout');
      expect(chooser.problem()?.previous).toBeUndefined();
      expect(connected).not.toHaveBeenCalled();
      expect(change).not.toHaveBeenCalled();
    }),
  );

  it(
    'cancels the search: nothing is connected after it',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      const search = lastScan();

      chooser.cancel();

      expect(search.observed).toBeFalse();
      expect(chooser.busy()).toBeUndefined();
      await advance(PICKED_SEARCH_MS);
      expect(chooser.problem()).toBeUndefined();
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
    }),
  );

  it(
    'cancels connecting by disconnecting the device, and stores nothing when it connects later',
    withClock(async () => {
      const chooser = await openChooser();
      scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
      await pick(chooser, NEW_ID);

      chooser.cancel();
      expect(fake.disconnectById).toHaveBeenCalledOnceWith(
        NEW_ID,
        BluetoothTypes.SCALE,
      );

      connections[0]('connected');
      await drainMicrotasks();
      expect(connected).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
    }),
  );

  it('starts no scan when it is closed before the access is known', async () => {
    const chooser = chooserFor();
    void chooser.ngOnInit();
    chooser.ngOnDestroy();
    await drainMicrotasks();

    expect(scans.length).toBe(0);
  });

  it(
    'closes no sheet when it was swiped away while the connected device was stored',
    withClock(async () => {
      let stored: (done: boolean) => void;
      connected.and.returnValue(
        new Promise<boolean>((resolve) => (stored = resolve)),
      );
      const chooser = await openChooser();
      scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
      await pick(chooser, NEW_ID);
      connections[0]('connected');
      await drainMicrotasks();

      chooser.ngOnDestroy();
      stored(true);
      await drainMicrotasks();

      // The device is the one in use all the same.
      expect(connected).toHaveBeenCalledTimes(1);
      expect(fake.useScale).toHaveBeenCalledWith(NEW_ID);
      expect(dismiss).not.toHaveBeenCalled();
    }),
  );

  it(
    'ends the search when it is closed while waiting',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      const search = lastScan();

      chooser.ngOnDestroy();

      expect(search.observed).toBeFalse();
      await advance(PICKED_SEARCH_MS);
      expect(chooser.problem()).toBeUndefined();
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
    }),
  );

  it(
    'ends the search when the app pauses, and connects nothing after the resume',
    withClock(async () => {
      const chooser = await openChooser();
      await pick(chooser, NEW_ID);
      const search = lastScan();

      pause.next();

      expect(search.observed).toBeFalse();
      expect(chooser.problem()?.reason).toBe('paused');
      search.next({ id: NEW_ID, type: ScaleType.LUNAR });
      await advance(PICKED_SEARCH_MS);
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
      expect(chooser.problem()?.reason).toBe('paused');
      chooser.ngOnDestroy();
    }),
  );

  it(
    'waits for the start connection before it searches',
    withClock(async () => {
      const deviceState = TestBed.inject(DeviceState);
      deviceState.setStartConnectionRunning(true);

      const chooser = await openChooser();
      expect(scans.length).toBe(0);
      expect(chooser.busy()?.step).toBe('waiting-start');
      expect(chooser.connectDisabled()).toBeTrue();

      deviceState.setStartConnectionRunning(false);
      await drainMicrotasks();

      expect(chooser.busy()).toBeUndefined();
      expect(scans.length).toBe(1);
      chooser.ngOnDestroy();
    }),
  );

  it(
    'offers to search once the wait for the start connection was cancelled',
    withClock(async () => {
      const deviceState = TestBed.inject(DeviceState);
      deviceState.setStartConnectionRunning(true);
      const chooser = await openChooser();
      expect(chooser.offersSearch()).toBeFalse();

      chooser.cancel();
      deviceState.setStartConnectionRunning(false);
      await drainMicrotasks();
      expect(scans.length).toBe(0);
      expect(chooser.offersSearch()).toBeTrue();

      chooser.searchAgain();
      await drainMicrotasks();
      expect(scans.length).toBe(1);
      expect(chooser.offersSearch()).toBeFalse();
      chooser.ngOnDestroy();
    }),
  );

  it(
    'locks the button for the device whose problem is shown, not for another one',
    withClock(async () => {
      const chooser = await openChooser();
      scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
      await pick(chooser, NEW_ID);
      connections[0]('failed');
      await drainMicrotasks();

      expect(chooser.problem()?.reason).toBe('failed');
      expect(chooser.connectDisabled()).toBeTrue();
      chooser.deviceSelection.set(OLD_ID);
      expect(chooser.connectDisabled()).toBeFalse();
      chooser.deviceSelection.set(NEW_ID);
      chooser.cancel();
      expect(chooser.connectDisabled()).toBeFalse();
      chooser.ngOnDestroy();
    }),
  );

  it(
    'waits for the start connection before it searches for a pick, and not after being closed',
    withClock(async () => {
      const deviceState = TestBed.inject(DeviceState);
      const chooser = await openChooser();
      deviceState.setStartConnectionRunning(true);
      await pick(chooser, NEW_ID);
      expect(chooser.busy()?.step).toBe('waiting-start');

      chooser.ngOnDestroy();
      deviceState.setStartConnectionRunning(false);
      await drainMicrotasks();

      expect(scans.length).toBe(1);
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
    }),
  );

  describe('switching the scale in use', () => {
    beforeEach(() => {
      withActiveScale();
      fake.getScale.and.returnValue({ device_id: OLD_ID });
    });

    it(
      'stops the search, waits on Android, forgets and disconnects the old scale, then connects the new one',
      withClock(async () => {
        platformName = 'android';
        const chooser = await openChooser();
        await pick(chooser, NEW_ID);
        const search = lastScan();
        search.next({ id: NEW_ID, type: ScaleType.LUNAR, name: 'LUNAR-2' });
        await drainMicrotasks();

        expect(search.observed).toBeFalse();
        expect(chooser.busy()?.step).toBe('connecting');
        await advance(ANDROID_SCAN_SETTLE_MS - 1);
        expect(order).toEqual([]);
        await advance(1);

        expect(order).toEqual([
          'store {"scale_id":"","scale_type":null}',
          `disconnect ${OLD_ID}`,
          `connect ${NEW_ID}`,
        ]);
        expect(fake.disconnect).toHaveBeenCalledOnceWith(OLD_ID, false);

        connections[0]('connected');
        await drainMicrotasks();
        expect(connected.calls.mostRecent().args[0]).toEqual({
          scale_id: NEW_ID,
          scale_type: ScaleType.LUNAR,
        });
        expect(connected.calls.mostRecent().args[1].platform).toBe('android');
      }),
    );

    it(
      'disconnects an old scale without a device object by its id',
      withClock(async () => {
        fake.getScale.and.returnValue(null);
        const chooser = await openChooser();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        expect(order).toEqual([
          'store {"scale_id":"","scale_type":null}',
          `disconnect by id ${OLD_ID}`,
          `connect ${NEW_ID}`,
        ]);
        chooser.ngOnDestroy();
      }),
    );

    it(
      'stores no id when the new scale fails and offers the old one again',
      withClock(async () => {
        const chooser = await openChooser();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        connections[0]('failed');
        await drainMicrotasks();

        const problem = chooser.problem();
        expect(problem?.reason).toBe('failed');
        expect(problem?.previous?.id).toBe(OLD_ID);
        expect(settings().scale_id).toBe('');
        expect(connected).not.toHaveBeenCalled();

        void chooser.reconnectPrevious();
        await drainMicrotasks();
        expect(chooser.deviceSelection()).toBe(OLD_ID);
        expect(chooser.busy()?.step).toBe('searching');
        lastScan().next({ id: OLD_ID, type: ScaleType.LUNAR });
        await drainMicrotasks();
        expect(fake.connectPickedDevice.calls.mostRecent().args[2]).toBe(
          OLD_ID,
        );
        chooser.ngOnDestroy();
      }),
    );

    it(
      'leaves the old scale connected when it cannot be forgotten',
      withClock(async () => {
        change.and.resolveTo(false);
        const chooser = await openChooser();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        expect(chooser.problem()?.reason).toBe('failed');
        expect(chooser.problem()?.previous).toBeUndefined();
        expect(fake.disconnect).not.toHaveBeenCalled();
        expect(fake.connectPickedDevice).not.toHaveBeenCalled();
        expect(showMessage).toHaveBeenCalledOnceWith(
          'STORAGE_SAVE_FAILED',
          undefined,
          undefined,
          true,
        );
      }),
    );

    it(
      'keeps the old scale when the new one is offline',
      withClock(async () => {
        const chooser = await openChooser();
        await pick(chooser, NEW_ID);
        await advance(PICKED_SEARCH_MS);

        expect(chooser.problem()?.reason).toBe('offline');
        expect(chooser.problem()?.previous).toBeUndefined();
        expect(settings().scale_id).toBe(OLD_ID);
        expect(fake.disconnect).not.toHaveBeenCalled();
      }),
    );

    it(
      'offers no old scale when Bluetooth is off before the switch',
      withClock(async () => {
        fake.isBleEnabled.and.resolveTo(false);
        const chooser = await openChooser();
        await pick(chooser, NEW_ID);

        expect(chooser.problem()?.reason).toBe('bluetooth-off');
        expect(chooser.problem()?.previous).toBeUndefined();
        expect(settings().scale_id).toBe(OLD_ID);
      }),
    );

    it(
      'still offers the old scale when trying the new one again fails',
      withClock(async () => {
        const chooser = await openChooser();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);
        connections[0]('failed');
        await drainMicrotasks();

        void chooser.retry();
        await drainMicrotasks();
        await advance(PICKED_SEARCH_MS);

        expect(chooser.problem()?.reason).toBe('offline');
        expect(chooser.problem()?.previous?.id).toBe(OLD_ID);
      }),
    );

    it(
      'offers the old scale when the app pauses after it was left',
      withClock(async () => {
        const chooser = await openChooser();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        pause.next();
        await drainMicrotasks();

        expect(chooser.problem()?.reason).toBe('paused');
        expect(chooser.problem()?.previous?.id).toBe(OLD_ID);
      }),
    );

    it('never searches again for the scale connected', async () => {
      TestBed.inject(DeviceState).setScale(new FakeScale(OLD_ID));
      const chooser = await openChooser();
      const searches = scans.length;
      chooser.problem.set({
        reason: 'offline',
        device: {
          id: NEW_ID,
          type: '',
          name: '',
          title: 'new',
          short: 'EE02',
          found: false,
        },
        previous: {
          id: OLD_ID,
          type: '',
          name: '',
          title: 'old',
          short: 'EE01',
          found: false,
        },
      });

      await chooser.reconnectPrevious();

      expect(scans.length).toBe(searches);
      expect(fake.connectPickedDevice).not.toHaveBeenCalled();
      expect(chooser.deviceSelection()).not.toBe(OLD_ID);
      chooser.ngOnDestroy();
    });
  });

  it('connects the previous scale again after a failed switch, also while scale roles are stored', async () => {
    withActiveScale();
    settings.update((current) => ({
      ...current,
      scale_setups: [{ id: OLD_ID, role: 'all' }],
    }));
    const chooser = await openChooser();
    chooser.problem.set({
      reason: 'timeout',
      device: {
        id: NEW_ID,
        type: ScaleType.LUNAR,
        name: '',
        title: 'LUNAR-2',
        short: 'EE02',
        found: false,
      },
      previous: {
        id: OLD_ID,
        type: ScaleType.LUNAR,
        name: '',
        title: 'LUNAR-1',
        short: 'EE01',
        found: false,
      },
    });
    const searches = scans.length;

    void chooser.reconnectPrevious();
    await drainMicrotasks();

    // The scale stored as in use was left for the switch: it is searched again.
    expect(scans.length).toBe(searches + 1);
    expect(chooser.deviceSelection()).toBe(OLD_ID);
    expect(chooser.busy()).toEqual({
      step: 'searching',
      title: 'LUNAR-1 · EE01',
    });
    chooser.ngOnDestroy();
  });

  describe('two scales', () => {
    const OTHER_ID = 'AA:BB:CC:DD:EE:03';

    beforeEach(() => {
      withActiveScale();
      fake.getScale.and.returnValue({ device_id: OLD_ID });
    });

    it(
      'adds a second scale without forgetting the first, stores only its known device and hands it back',
      withClock(async () => {
        const chooser = await openChooser(BluetoothTypes.SCALE, {
          addScale: true,
        });
        expect(chooser.switching()).toBeFalse();
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR, name: 'LUNAR-2' });
        await pick(chooser, NEW_ID);

        expect(fake.useScale).toHaveBeenCalledWith(NEW_ID, true);
        // The app holds one scale: the first one is disconnected quietly, never forgotten.
        expect(order).toEqual([`disconnect ${OLD_ID}`, `connect ${NEW_ID}`]);
        connections[0]('connected');
        await drainMicrotasks();

        expect(change).not.toHaveBeenCalled();
        expect(connected.calls.mostRecent().args[0]).toEqual({});
        expect(connected.calls.mostRecent().args[1].id).toBe(NEW_ID);
        expect(settings().scale_id).toBe(OLD_ID);
        expect(dismiss.calls.mostRecent().args[0]).toEqual({
          dismissed: true,
          added: { id: NEW_ID, type: ScaleType.LUNAR, title: 'LUNAR-2' },
        });
        chooser.ngOnDestroy();
        expect(fake.endScaleTrial).not.toHaveBeenCalled();
      }),
    );

    it(
      'ends the trial of a scale when the chooser closes before it connected',
      withClock(async () => {
        const chooser = await openChooser(BluetoothTypes.SCALE, {
          addScale: true,
        });
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        chooser.ngOnDestroy();

        expect(fake.endScaleTrial).toHaveBeenCalledTimes(1);
        expect(fake.disconnectById).toHaveBeenCalledWith(
          NEW_ID,
          BluetoothTypes.SCALE,
        );
        expect(settings().scale_id).toBe(OLD_ID);
        await drainMicrotasks();
        expect(order.slice(-2)).toEqual([
          `leave ${NEW_ID}`,
          `connect again ${OLD_ID}`,
        ]);
      }),
    );

    it(
      'connects the scale again that was connected, not the one stored as in use',
      withClock(async () => {
        settings.update((current) => ({
          ...current,
          scale_setups: [
            { id: OLD_ID, role: 'all' },
            { id: OTHER_ID, role: 'filter' },
          ],
        }));
        fake.getScale.and.returnValue({ device_id: OTHER_ID });
        const chooser = await openChooser(BluetoothTypes.SCALE, {
          addScale: true,
        });
        scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
        await pick(chooser, NEW_ID);

        chooser.ngOnDestroy();
        await drainMicrotasks();

        expect(order.slice(-2)).toEqual([
          `leave ${NEW_ID}`,
          `connect again ${OTHER_ID}`,
        ]);
      }),
    );

    async function addedWhileStoring() {
      let stored: (done: boolean) => void;
      connected.and.returnValue(
        new Promise<boolean>((resolve) => (stored = resolve)),
      );
      const chooser = await openChooser(BluetoothTypes.SCALE, {
        addScale: true,
      });
      scans[0].next({ id: NEW_ID, type: ScaleType.LUNAR });
      await pick(chooser, NEW_ID);
      connections[0]('connected');
      await drainMicrotasks();
      order.length = 0;
      return { chooser, stored };
    }

    it(
      'leaves the added scale and connects the first again when the sheet was swiped away while it was stored',
      withClock(async () => {
        const { chooser, stored } = await addedWhileStoring();

        chooser.ngOnDestroy();
        stored(true);
        await drainMicrotasks();

        expect(dismiss).not.toHaveBeenCalled();
        expect(fake.endScaleTrial).toHaveBeenCalledTimes(1);
        expect(order).toEqual([`leave ${NEW_ID}`, `connect again ${OLD_ID}`]);
        expect(change).not.toHaveBeenCalled();
      }),
    );

    for (const [how, answer] of [
      ['is closing already', () => Promise.resolve(false)],
      ['is gone', () => Promise.reject(new Error('overlay does not exist'))],
    ] as const) {
      it(
        `does the same when the sheet ${how} as the added scale is handed back`,
        withClock(async () => {
          dismiss.and.callFake(answer);
          const { chooser, stored } = await addedWhileStoring();

          stored(true);
          await drainMicrotasks();
          chooser.ngOnDestroy();
          await drainMicrotasks();

          expect(dismiss).toHaveBeenCalledTimes(1);
          expect(order).toEqual([`leave ${NEW_ID}`, `connect again ${OLD_ID}`]);
        }),
      );
    }

    it(
      'hands the role of the replaced scale to the new one instead of forgetting first',
      withClock(async () => {
        settings.update((current) => ({
          ...current,
          known_bluetooth_devices: [
            ...current.known_bluetooth_devices,
            known({ id: OTHER_ID, name: 'LUNAR-3' }),
          ],
          scale_setups: [
            { id: OLD_ID, role: 'all' },
            { id: OTHER_ID, role: 'filter' },
          ],
        }));
        const chooser = await openChooser(BluetoothTypes.SCALE, {
          replaceId: OTHER_ID,
        });
        scans[0].next({ id: NEW_ID, type: ScaleType.FELICITA });
        await pick(chooser, NEW_ID);

        // The scale for everything is connected and left quietly; the replaced one by its id.
        expect(order).toEqual([
          `disconnect ${OLD_ID}`,
          `disconnect by id ${OTHER_ID}`,
          `connect ${NEW_ID}`,
        ]);
        connections[0]('connected');
        await drainMicrotasks();

        expect(change).not.toHaveBeenCalled();
        expect(connected.calls.mostRecent().args[0]).toEqual({
          scale_setups: [
            { id: OLD_ID, role: 'all' },
            { id: NEW_ID, role: 'filter', command_delay: 100 },
          ],
          scale_id: OLD_ID,
          scale_type: ScaleType.LUNAR,
        });
        expect(fake.useScale).toHaveBeenCalledWith(NEW_ID);
      }),
    );
  });

  describe('a machine', () => {
    it(
      'shows no known devices and hands the found machine back as before',
      withClock(async () => {
        settings.update((current) => ({ ...current, scale_id: OLD_ID }));
        const chooser = await openChooser(BluetoothTypes.MACHINE);
        const machine = { id: 'cc', type: 'METICULOUS', name: 'Meticulous' };
        scans[0].next(machine);

        expect(chooser.knownDevices()).toEqual([]);
        expect(chooser.newDevices()).toEqual([
          {
            ...machine,
            title: 'Meticulous',
            line: 'CC',
            said: 'Meticulous, CC',
            lead: 'CC',
            word: '',
          },
        ]);
        expect(chooser.switching()).toBeFalse();

        chooser.deviceSelection.set('cc');
        await chooser.connect();

        expect(fake.scanForDevicesAndReport.calls.allArgs()).toEqual([
          [BluetoothTypes.MACHINE],
        ]);
        expect(fake.connectPickedDevice).not.toHaveBeenCalled();
        expect(change).not.toHaveBeenCalled();
        expect(dismiss).toHaveBeenCalledOnceWith(
          { dismissed: true, device: machine },
          undefined,
          BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
        );
        chooser.ngOnDestroy();
      }),
    );
  });
});

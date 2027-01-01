import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { BluetoothTypes, GrinderType, ScaleType } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { Mill } from '../../classes/mill/mill';
import { IConnectedMillDevice } from '../../interfaces/mill/iConnectedMillDevice';
import { IMill } from '../../interfaces/mill/iMill';
import { DeviceState } from '../../stores/devices/device-state';
import { grinderStanding } from '../../stores/mills/grinder-link-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { FakeGrinderRadio } from '../../test-utils/fake-grinder-radio';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { CoffeeBluetoothDevicesService } from './coffee-bluetooth-devices.service';
import { GrinderConnection } from './grinder-connection';

const A = 'AA:BB:CC:DD:EE:8A';
const B = 'AA:BB:CC:DD:EE:8B';
const NAME_A = 'BOOKOO MT80 0A1B2C3D';
const NAME_B = 'BOOKOO MT80 4E5F6071';
const SCALE = 'AA:BB:CC:DD:EE:01';

function device(
  bluetoothId: string,
  bluetoothName: string,
  changed: Partial<IConnectedMillDevice> = {},
): IConnectedMillDevice {
  return {
    type: GrinderType.BOOKOO_MOTTO,
    bluetoothId,
    bluetoothName,
    label: '',
    stayConnected: true,
    ...changed,
  };
}

function mill(uuid: string, connectedMillDevice?: IConnectedMillDevice): IMill {
  const entry = new Mill();
  entry.config.uuid = uuid;
  return Object.assign(entry, connectedMillDevice && { connectedMillDevice });
}

describe('GrinderConnection', () => {
  let radio: FakeGrinderRadio;
  let mills: WritableSignal<IMill[]>;
  let bluetooth: CoffeeBluetoothDevicesService;
  let state: DeviceState;
  let connection: GrinderConnection;
  let platform: jasmine.Spy;
  let toast: jasmine.Spy;
  let alert: jasmine.Spy;
  let track: jasmine.Spy;
  let logs: string[];
  let logging: Subscription;
  let brew: object;

  useFakeClock();

  beforeEach(() => {
    radio = new FakeGrinderRadio();
    radio.install();
    radio.around.set(A, NAME_A);
    platform = spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
    mills = signal([
      mill('a', device(A, NAME_A)),
      mill('b', device(B, NAME_B)),
      mill('plain'),
    ]);
    toast = jasmine.createSpy('toast');
    alert = jasmine.createSpy('showMessage').and.resolveTo();
    track = jasmine.createSpy('trackEvent');
    logs = [];
    logging = Logger.attachOnLog().subscribe(({ log }) => logs.push(log));
    brew = {};
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: MillStore, useValue: { entries: mills } },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => ({
              scale_id: SCALE,
              scale_type: ScaleType.SMARTCHEF,
              bluetooth_devices_show_connection_messages: true,
            }),
          },
        },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: toast,
            showNoteToast: toast,
            showErrorToast: toast,
          },
        },
        { provide: UIAlert, useValue: { showMessage: alert } },
        { provide: UIHelper, useValue: { isActualAppStateActive: () => true } },
        { provide: UIAnalytics, useValue: { trackEvent: track } },
      ],
    });
    bluetooth = TestBed.inject(CoffeeBluetoothDevicesService);
    state = TestBed.inject(DeviceState);
    connection = TestBed.inject(GrinderConnection);
    TestBed.tick();
  });

  afterEach(async () => {
    // Effects still wait for their turn.
    await advance(0);
    logging.unsubscribe();
    radio.uninstall();
  });

  /** What was stored or archived meanwhile is noticed. */
  async function change(changed: IMill[]): Promise<void> {
    mills.set(changed);
    TestBed.tick();
    await advance(0);
  }

  const connectedId = () => state.grinder()?.device_id;
  const standing = (uuid = 'a') => {
    const grinder = state.grinder();
    return grinderStanding(
      mills().find((one) => one.config.uuid === uuid),
      grinder
        ? { id: grinder.device_id, name: grinder.device_name }
        : undefined,
      state.grinderSearch(),
    );
  };
  async function opened(uuid = 'a'): Promise<void> {
    connection.hold(brew, uuid, 'before');
    await advance(0);
  }

  describe('when something needs the grinder', () => {
    it('does not look for it when the app starts', async () => {
      await advance(60_000);

      expect(radio.scannedAt).toEqual([]);
      expect(radio.connected).toEqual([]);
      expect(standing()).toBe('away');
    });

    it('connects it for a brew, without a word, and lets it go when that closes', async () => {
      await opened();

      expect(standing()).toBe('connected');
      expect(state.grinder().reading().grind).toBe(262);
      expect(radio.autoConnects).toBe(0);
      expect(toast).not.toHaveBeenCalled();
      expect(track).toHaveBeenCalledOnceWith(
        'BLUETOOTH',
        'GRINDER_USED',
        GrinderType.BOOKOO_MOTTO,
      );

      connection.release(brew);
      await advance(0);
      expect(radio.isConnected(A)).toBeFalse();
      expect(radio.leftListening).toEqual([]);
      expect(standing()).toBe('away');
    });

    it('names neither the grinder nor its id in the log', async () => {
      await opened();
      radio.around.clear();
      radio.lose(A);
      await advance(60_000);

      expect(logs.length).toBeGreaterThan(0);
      expect(logs.join()).not.toContain(A);
      expect(logs.join()).not.toContain('0A1B2C3D');
    });

    it('waits on Android until the scan has settled', async () => {
      platform.and.returnValue('android');
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(true);
      spyOn(bluetooth, 'hasLocationPermission').and.resolveTo(true);
      await opened();
      await advance(499);
      expect(radio.connected).toEqual([]);

      await advance(1);
      expect(connectedId()).toBe(A);
    });

    it('connects nothing for an open page, a grinder without a device or an archived one', async () => {
      mills.set([
        { ...mill('a', device(A, NAME_A)), finished: true },
        mill('plain'),
      ]);
      connection.hold({}, 'a', 'page');
      connection.hold(brew, 'a', 'before');
      connection.hold(brew, 'plain', 'before');
      connection.hold(brew, '', 'before');
      await advance(20_000);

      expect(await connection.connect('a')).toBe('not-found');
      expect(radio.scannedAt).toEqual([]);
    });

    it('also lets go of one that the user had connected', async () => {
      void connection.connect('a');
      await opened();
      expect(connectedId()).toBe(A);

      connection.release(brew);
      await advance(0);
      expect(connectedId()).toBeUndefined();
    });

    it('keeps it for a brew that closes over another one of the same grinder', async () => {
      const over = {};
      await opened();
      connection.hold(over, 'a', 'before');
      connection.release(over);
      await advance(0);

      expect(connectedId()).toBe(A);
      expect(radio.connected).toEqual([A]);
    });

    it('connects the grinder of the brew below again when the one above closes', async () => {
      radio.around.set(B, NAME_B);
      const over = {};
      await opened();
      connection.hold(over, 'b', 'before');
      await advance(0);
      expect(connectedId()).toBe(B);

      connection.release(over);
      await advance(0);
      expect(connectedId()).toBe(A);
      expect(radio.isConnected(B)).toBeFalse();
    });
  });

  describe('finds it', () => {
    it('by its name under another id, and stores nothing', async () => {
      const stored = mills();
      const before = JSON.stringify(stored);
      radio.around.clear();
      radio.around.set('another-phone-id', NAME_A.toLowerCase());
      await opened();

      expect(connectedId()).toBe('another-phone-id');
      expect(standing()).toBe('connected');
      expect(state.grinderSearch()).toEqual({ id: A, state: 'connected' });
      expect(mills()).toBe(stored);
      expect(JSON.stringify(mills())).toBe(before);
    });

    it('by its id where it does not advertise a name', async () => {
      radio.around.clear();
      radio.around.set(A.toLowerCase(), '');
      await opened();

      expect(connectedId()).toBe(A.toLowerCase());
    });

    it('and passes by another grinder', async () => {
      radio.around.clear();
      radio.around.set(B, NAME_B);
      await opened();
      await advance(6_000);

      expect(radio.connected).toEqual([]);
      expect(standing()).toBe('unreachable');
    });
  });

  describe('when connecting fails', () => {
    it('is not connected where the grinder tells no values', async () => {
      radio.isMute = true;
      await opened();
      expect(standing()).toBe('searching');
      await advance(5_000);

      expect(standing()).toBe('unreachable');
      expect(connectedId()).toBeUndefined();
      expect(radio.isConnected(A)).toBeFalse();
    });

    it('gives up a connection that is never answered', async () => {
      radio.holdsConnect = true;
      await opened();
      await advance(30_000);

      expect(standing()).toBe('unreachable');
      expect(radio.disconnected).toEqual([A]);
    });

    it('survives a plugin that throws', async () => {
      radio.failsToConnect = true;
      await opened();

      expect(standing()).toBe('unreachable');
      expect(logs.join()).toContain('Bluetooth is gone');
    });

    it('leaves a grinder that answers only once nobody wants it any more', async () => {
      radio.holdsConnect = true;
      await opened();
      await change([mill('a')]);
      expect(radio.disconnected).toEqual([A]);

      radio.answer();
      await advance(0);
      expect(connectedId()).toBeUndefined();
      expect(state.grinderSearch()).toBeUndefined();
      expect(radio.isConnected(A)).toBeFalse();
    });
  });

  describe('beside other searches', () => {
    const nobodyAround = () => radio.around.clear();

    it('makes way for the scale at once', async () => {
      nobodyAround();
      await opened();
      expect(radio.scannedAt.length).toBe(1);

      await advance(1_000);
      const begun = Date.now();
      const scale = bluetooth.connectScale(SCALE, ScaleType.SMARTCHEF);
      await advance(0);
      expect(radio.scannedAt).toEqual([begun - 1_000, begun]);

      radio.see({ id: SCALE, name: 'smartchef' });
      await advance(0);
      expect(await scale).toBe('connected');
      expect(standing()).toBe('searching');
      await advance(30_000);
      expect(standing()).toBe('unreachable');
    });

    it('begins one search once that of the scale is over', async () => {
      const scale = bluetooth.connectScale(SCALE, ScaleType.SMARTCHEF);
      await advance(0);
      await opened();
      await advance(9_000);
      expect(radio.scannedAt.length).toBe(1);
      expect(standing()).toBe('searching');

      await advance(1_000);
      expect(await scale).toBe('not-found');
      await advance(250);
      expect(radio.scannedAt.length).toBe(2);
      expect(connectedId()).toBe(A);
    });

    it('begins one search once that of a machine is over', async () => {
      const machine = bluetooth.findDeviceWithDirectId('machine', 6_000);
      await opened();
      await advance(6_999);
      // The first search is that of the machine, which asks for Bluetooth for 1 s.
      expect(radio.scannedAt.length).toBe(1);

      await advance(1);
      expect(await machine).toBeFalse();
      await advance(250);
      expect(radio.scannedAt.length).toBe(2);
      expect(connectedId()).toBe(A);
    });

    it('waits until the app has connected its saved devices after the start', async () => {
      state.setStartConnectionRunning(true);
      await opened();
      await advance(20_000);
      expect(radio.scannedAt).toEqual([]);

      state.setStartConnectionRunning(false);
      await advance(250);
      expect(connectedId()).toBe(A);
    });

    it('is no reason for others to wait for the start', async () => {
      nobodyAround();
      await opened();

      expect(state.startConnectionRunning()).toBeFalse();
      await advance(6_000);
    });

    it('lets a scale connect first, but not for longer than 10 s', async () => {
      radio.holdsConnect = true;
      void bluetooth.autoConnectScale(ScaleType.SMARTCHEF, SCALE);
      await opened();
      await advance(9_750);
      expect(radio.scannedAt).toEqual([]);

      await advance(250);
      expect(radio.scannedAt.length).toBe(1);
      connection.release(brew);
      await advance(0);
    });

    it('queues again when displaced, 10 s apart, and gives up after the third time', async () => {
      nobodyAround();
      await opened();
      const begun = Date.now();
      for (const at of [0, 10_000, 20_000]) {
        await advance(begun + at - Date.now());
        expect(radio.scannedAt.pop()).toBe(begun + at);
        void bluetooth.stopScanning();
        await advance(0);
      }

      expect(standing()).toBe('unreachable');
      await advance(60_000);
      expect(radio.scannedAt.length).toBe(0);
    });

    it('leaves no scan running when the brew closes', async () => {
      nobodyAround();
      await opened();
      expect(radio.isScanning).toBeTrue();
      connection.release(brew);
      await advance(0);

      expect(radio.isScanning).toBeFalse();
      expect(state.grinderSearch()).toBeUndefined();
    });
  });

  describe('when the brew takes another grinder', () => {
    it('ends the search for the old one and looks for the new one', async () => {
      radio.around.clear();
      radio.around.set(B, NAME_B);
      await opened('a');
      expect(radio.scannedAt.length).toBe(1);
      await opened('b');
      await advance(250);

      expect(connectedId()).toBe(B);
      expect(radio.connected).toEqual([B]);
    });

    it('leaves the old one before it connects the new one, and connects it again after that', async () => {
      radio.around.set(B, NAME_B);
      await opened('a');
      await opened('b');
      expect(radio.disconnected).toEqual([A]);
      expect(connectedId()).toBe(B);

      await opened('a');
      expect(radio.disconnected).toEqual([A, B]);
      expect(connectedId()).toBe(A);
    });

    it('leaves it for one without a device', async () => {
      await opened('a');
      await opened('plain');

      expect(connectedId()).toBeUndefined();
      expect(radio.disconnected).toEqual([A]);
    });
  });

  describe('when it is lost', () => {
    it('looks for it three times before the start, and connects one that is back', async () => {
      await opened();
      radio.around.clear();
      radio.scannedAt.length = 0;
      radio.lose(A);
      await advance(0);
      expect(connectedId()).toBeUndefined();
      expect(standing()).toBe('searching');
      await advance(120_000);
      expect(radio.scannedAt.length).toBe(3);
      expect(standing()).toBe('unreachable');

      radio.around.set(A, NAME_A);
      connection.resume();
      await advance(0);
      expect(standing()).toBe('connected');
    });

    it('does not look for it while the brew runs, but when it is before its start again', async () => {
      await opened();
      connection.hold(brew, 'a', 'running');
      await advance(0);
      expect(connectedId()).toBe(A);
      radio.lose(A);
      await advance(60_000);
      expect(radio.scannedAt.length).toBe(1);
      expect(standing()).toBe('away');

      await opened();
      expect(connectedId()).toBe(A);
    });

    it('does not look for one that nobody needs', async () => {
      await connection.connect('a');
      radio.lose(A);
      await advance(60_000);

      expect(radio.scannedAt.length).toBe(1);
      expect(standing()).toBe('away');
    });

    it('ends a search when the brew starts', async () => {
      radio.around.clear();
      await opened();
      connection.hold(brew, 'a', 'running');
      await advance(60_000);

      expect(radio.isScanning).toBeFalse();
      expect(radio.scannedAt.length).toBe(1);
      expect(standing()).toBe('away');
    });

    it('connects it anew where it does not answer any more', async () => {
      await opened();
      const before = state.grinder();
      radio.takesWrites = false;
      void before.write({ speed: 900 });
      await advance(5_000);
      void before.write({ speed: 900 });
      await advance(4_999);
      expect(connectedId()).toBe(A);
      radio.takesWrites = true;
      await advance(100);

      expect(radio.disconnected).toEqual([A]);
      expect(radio.connected).toEqual([A, A]);
      expect(connectedId()).toBe(A);
      expect(state.grinder()).not.toBe(before);
    });
  });

  describe('disconnected by the user', () => {
    it('rests until he connects it again', async () => {
      await opened();
      expect(await connection.disconnect()).toBeTrue();
      expect(mills()[0].connectedMillDevice).toEqual(device(A, NAME_A));
      connection.pause();
      connection.resume();
      connection.release(brew);
      brew = {};
      await opened();
      await advance(20_000);
      expect(standing()).toBe('away');
      expect(radio.scannedAt.length).toBe(1);

      expect(await connection.connect('a')).toBe('connected');
      expect(standing()).toBe('connected');
    });

    it('stays connected where that fails, and says so', async () => {
      await opened();
      radio.refusesDisconnect = true;
      expect(await connection.disconnect()).toBeFalse();
      await advance(0);

      expect(alert.calls.mostRecent().args[0]).toBe(
        'BLUETOOTH_DISCONNECT_FAILED',
      );
      expect(standing()).toBe('connected');
      expect(radio.isHeard(A)).toBeTrue();

      radio.refusesDisconnect = false;
      expect(await connection.disconnect()).toBeTrue();
      expect(standing()).toBe('away');
    });
  });

  describe('in the background', () => {
    const switchOff = () =>
      mills.update(([, ...others]) => [
        mill('a', device(A, NAME_A, { stayConnected: false })),
        ...others,
      ]);

    it('stays connected for a brew before its start', async () => {
      await opened();
      connection.pause();
      await advance(0);
      expect(radio.disconnected).toEqual([]);
      connection.resume();
      await advance(0);

      expect(standing()).toBe('connected');
      expect(radio.connected).toEqual([A]);
      radio.lose(A);
      await advance(0);
      expect(radio.connected).toEqual([A, A]);
    });

    it('stays connected where nothing is stored about it', async () => {
      mills.set([mill('a', device(A, NAME_A, { stayConnected: undefined }))]);
      await opened();
      connection.pause();
      await advance(0);

      expect(connectedId()).toBe(A);
    });

    it('is left with the setting off, and connected again for the brew', async () => {
      switchOff();
      await opened();
      connection.pause();
      await advance(0);
      expect(connectedId()).toBeUndefined();

      connection.resume();
      await advance(0);
      expect(connectedId()).toBe(A);
    });

    it('is left without a need, and not connected again', async () => {
      await connection.connect('a');
      connection.pause();
      await advance(0);
      expect(connectedId()).toBeUndefined();

      connection.resume();
      await advance(20_000);
      expect(radio.connected).toEqual([A]);
    });

    it('stays connected for the open page about it', async () => {
      const page = {};
      connection.hold(page, 'a', 'page');
      await connection.connect('a');
      connection.pause();
      await advance(0);
      expect(connectedId()).toBe(A);

      connection.release(page);
      await advance(0);
      expect(connectedId()).toBe(A);
    });

    it('is not looked for there when it is lost, but afterwards', async () => {
      await opened();
      connection.pause();
      radio.lose(A);
      await advance(60_000);
      expect(radio.scannedAt.length).toBe(1);

      connection.resume();
      await advance(0);
      expect(connectedId()).toBe(A);
    });
  });

  describe('when its mill changes', () => {
    it('leaves it once the mill is archived', async () => {
      await opened();
      await change([{ ...mills()[0], finished: true }]);
      expect(connectedId()).toBeUndefined();
      expect(radio.isConnected(A)).toBeFalse();
    });

    it('leaves it once the mill is deleted, or has no device any more', async () => {
      await opened();
      await change([mill('a')]);
      expect(connectedId()).toBeUndefined();

      await change([mill('a', device(A, NAME_A))]);
      brew = {};
      await opened();
      expect(connectedId()).toBe(A);
      await change([]);
      expect(connectedId()).toBeUndefined();
    });

    it('leaves only the one of the mill that is hidden', async () => {
      await opened();
      connection.leaveMill('b');
      await advance(0);
      expect(connectedId()).toBe(A);

      connection.leaveMill('a');
      await advance(0);
      expect(connectedId()).toBeUndefined();
    });
  });

  describe('picked from a search', () => {
    const found = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: A,
      bluetoothName: NAME_A,
    };

    it('connects it without another search, before the mill has it', async () => {
      mills.set([mill('plain')]);
      const result = connection.connectFound('plain', found);
      await advance(0);
      TestBed.tick();
      await advance(0);

      expect(await result).toBe('connected');
      expect(radio.scannedAt).toEqual([]);
      expect(connectedId()).toBe(A);
      expect(track).toHaveBeenCalledWith(
        'BLUETOOTH',
        'GRINDER_CONNECTED',
        GrinderType.BOOKOO_MOTTO,
      );

      await change([mill('plain', device(A, NAME_A))]);
      expect(connectedId()).toBe(A);
      await change([mill('plain')]);
      expect(connectedId()).toBeUndefined();
    });

    it('does not connect again what is connected', async () => {
      await opened();
      expect(await connection.connectFound('b', found)).toBe('connected');
      expect(radio.connected).toEqual([A]);
    });

    it('is never handed to the connections of the other devices', async () => {
      const others = (
        [
          'autoConnectScale',
          'autoConnectPressureDevice',
          'autoConnectTemperatureDevice',
          'autoConnectRefractometerDevice',
          'connectPickedDevice',
        ] as const
      ).map((name) => spyOn(bluetooth, name));
      await connection.connectFound('a', found);
      await opened();

      others.forEach((other) => expect(other).not.toHaveBeenCalled());
    });

    it('is offered by a search for grinders alone', () => {
      const seen: string[] = [];
      const search = bluetooth
        .scanForDevicesAndReport(BluetoothTypes.GRINDER)
        .subscribe(({ id }: { id: string }) => seen.push(id));
      radio.see({ id: SCALE, name: 'smartchef' });
      radio.see({ id: B, name: NAME_B });
      search.unsubscribe();

      expect(seen).toEqual([B]);
    });

    it('is offered at once by that search while it is connected, also once the scan sees it', async () => {
      await opened();
      const seen: string[] = [];
      const search = bluetooth
        .scanForDevicesAndReport(BluetoothTypes.GRINDER)
        .subscribe(({ id }: { id: string }) => seen.push(id));
      expect(seen).toEqual([A]);
      radio.see({ id: A, name: NAME_A });
      radio.see({ id: B, name: NAME_B });
      search.unsubscribe();

      expect(seen).toEqual([A, B]);
    });
  });

  describe('where nothing can be searched', () => {
    beforeEach(() => {
      platform.and.returnValue('android');
      spyOn(bluetooth, 'hasLocationPermission').and.resolveTo(true);
    });

    it('asks for nothing by itself and shows no reason', async () => {
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(false);
      spyOn(bluetooth, 'permissionAskable').and.resolveTo(true);
      const ask = spyOn(bluetooth, 'requestBluetoothPermissions');
      await opened();

      expect(ask).not.toHaveBeenCalled();
      expect(radio.scannedAt).toEqual([]);
      expect(standing()).toBe('away');

      expect(await connection.connect('a')).toBe('not-found');
      expect(ask).not.toHaveBeenCalled();
      expect(standing()).toBe('permission');
    });

    it('says that Bluetooth is off once the user asks', async () => {
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(true);
      radio.isOn = false;
      await opened();
      expect(standing()).toBe('away');

      // Asked while the search for the brew has just begun.
      connection.release(brew);
      connection.hold(brew, 'a', 'before');
      expect(await connection.connect('a')).toBe('not-found');
      expect(standing()).toBe('bluetooth-off');
    });

    it('shows no reason where the app connects one again by itself that the user had asked for', async () => {
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(true);
      connection.hold(brew, 'a', 'page');
      const connected = connection.connect('a');
      await advance(1000);
      expect(await connected).toBe('connected');

      radio.isOn = false;
      radio.lose(A);
      await advance(30_000);
      expect(standing()).toBe('away');

      // The same after the app was in the background.
      connection.pause();
      await advance(0);
      connection.resume();
      await advance(30_000);
      expect(standing()).toBe('away');
    });

    it('still tells the user what he has asked for before he left the app', async () => {
      spyOn(bluetooth, 'hasBluetoothPermission').and.resolveTo(true);
      radio.isOn = false;
      connection.hold(brew, 'a', 'page');
      expect(await connection.connect('a')).toBe('not-found');
      expect(standing()).toBe('bluetooth-off');

      // In the settings he has not turned it on.
      connection.pause();
      connection.resume();
      await advance(1000);
      expect(standing()).toBe('bluetooth-off');
    });
  });
});

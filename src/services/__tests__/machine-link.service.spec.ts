import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { of } from 'rxjs';

import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { advance, withMockClock } from '../../test-utils/fake-clock';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../local-network-access.service';
import { MACHINE_ANSWER_MS, MachineLink } from '../machine-link.service';
import { UILog } from '../uiLog';
import { UIPreparationHelper } from '../uiPreparationHelper';

/** A device of class `type` without its constructor, with the given methods. */
function fake<T extends object>(
  type: abstract new (...args: never[]) => T,
  methods: Record<string, unknown>,
): T {
  return Object.assign(Object.create(type.prototype as object) as T, methods);
}

function method(): IPreparation {
  const preparation = new Preparation();
  preparation.config.uuid = 'm1';
  preparation.connectedPreparationDevice.type =
    PreparationDeviceType.SANREMO_YOU;
  preparation.connectedPreparationDevice.url = 'http://10.0.0.2';
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('MachineLink', () => {
  let device: PreparationDevice | null;
  let getConnectedDevice: jasmine.Spy;
  let bluetooth: jasmine.SpyObj<CoffeeBluetoothDevicesService>;
  let link: MachineLink;
  let allowed: jasmine.Spy;

  beforeEach(() => {
    device = null;
    getConnectedDevice = jasmine
      .createSpy('getConnectedDevice')
      .and.callFake(() => device);
    bluetooth = jasmine.createSpyObj<CoffeeBluetoothDevicesService>(
      'CoffeeBluetoothDevicesService',
      [
        'enableIOSBluetooth',
        'hasLocationPermission',
        'requestLocationPermissions',
        'hasBluetoothPermission',
        'requestBluetoothPermissions',
        'isBleEnabled',
        'scanForDevicesAndReport',
      ],
    );
    allowed = jasmine.createSpy('allowed').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LocalNetworkAccess,
          useValue: { allowed, allowedOrTold: allowed },
        },
        { provide: UIPreparationHelper, useValue: { getConnectedDevice } },
        { provide: CoffeeBluetoothDevicesService, useValue: bluetooth },
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: { error: () => undefined } },
      ],
    });
    link = TestBed.inject(MachineLink);
  });

  it('builds the device of the connection the wizard is about to store', () => {
    link.device(method(), {
      type: PreparationDeviceType.XENIA,
      url: 'http://xenia.local',
      bluetoothId: '',
      bluetoothName: '',
      customParams: {},
    });

    const legacy = getConnectedDevice.calls.mostRecent().args[0] as Preparation;
    expect(legacy.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.XENIA,
    );
    expect(legacy.connectedPreparationDevice.url).toBe('http://xenia.local');
  });

  it('asks no machine the phone keeps the app away from', async () => {
    const deviceConnected = jasmine.createSpy('deviceConnected');
    const turnOnMachine = jasmine.createSpy('turnOnMachine');
    device = fake(SanremoYOUDevice, { deviceConnected, turnOnMachine });
    allowed.and.resolveTo(false);

    expect(await link.reachable(method())).toBe('blocked');
    expect(await link.readPower(method())).toBe('offline');
    expect(await link.switchPower(method(), 'on')).toBeFalse();
    expect(deviceConnected).not.toHaveBeenCalled();
    expect(turnOnMachine).not.toHaveBeenCalled();
    // The state shown in a menu is no reason to ask a user again who refused.
    expect(allowed.calls.allArgs()).toEqual([
      ['http://10.0.0.2', 'always'],
      ['http://10.0.0.2', 'unasked'],
      ['http://10.0.0.2', 'always'],
    ]);
  });

  it('needs no access to the network for a Bluetooth machine', async () => {
    const move2 = method();
    move2.connectedPreparationDevice.type = PreparationDeviceType.MOVE2;
    await link.allowed(move2, 'always');

    expect(allowed).toHaveBeenCalledOnceWith(undefined, 'always');
  });

  describe('reachable', () => {
    it('is failed without a device', async () => {
      expect(await link.reachable(method())).toBe('failed');
    });

    it('is ok when the machine answers', async () => {
      device = fake(SanremoYOUDevice, {
        deviceConnected: () => Promise.resolve(true),
      });
      expect(await link.reachable(method())).toBe('ok');
    });

    it('is failed when the machine refuses or errs', async () => {
      device = fake(GaggiuinoDevice, {
        deviceConnected: () => Promise.resolve(false),
      });
      expect(await link.reachable(method())).toBe('failed');
      device = fake(GaggiuinoDevice, {
        deviceConnected: () => Promise.reject(new Error('down')),
      });
      expect(await link.reachable(method())).toBe('failed');
    });

    it(
      'times out when the machine does not answer',
      withMockClock(async () => {
        device = fake(MeticulousDevice, {
          deviceConnected: () => new Promise(() => undefined),
        });
        let answer: string | undefined;
        void link.reachable(method()).then((result) => (answer = result));
        await advance(MACHINE_ANSWER_MS);
        expect(answer).toBe('timeout');
      }),
    );

    it('connects a Bluetooth machine and leaves it again', async () => {
      const disconnect = jasmine.createSpy('disconnect').and.resolveTo();
      device = fake(Move2Device, {
        deviceConnected: () => Promise.resolve(false),
        connect: (ok: () => void) => {
          ok();
          return Promise.resolve();
        },
        disconnect,
      });
      expect(await link.reachable(method())).toBe('ok');
      expect(disconnect).toHaveBeenCalled();

      device = fake(Move2Device, {
        deviceConnected: () => Promise.resolve(false),
        connect: (_ok: () => void, failed: () => void) => {
          failed();
          return Promise.resolve();
        },
        disconnect,
      });
      expect(await link.reachable(method())).toBe('failed');
    });
  });

  it('leaves a Bluetooth machine connected that the brew holds', async () => {
    const connect = jasmine
      .createSpy('connect')
      .and.callFake((ok: () => void) => {
        ok();
        return Promise.resolve();
      });
    const disconnect = jasmine.createSpy('disconnect').and.resolveTo();
    const enable = jasmine.createSpy('enableValueTransmission');
    device = fake(Move2Device, {
      deviceConnected: () => Promise.resolve(true),
      connect,
      disconnect,
      enableValueTransmission: enable,
      disableValueTransmission: () => Promise.resolve(),
      getPressure: () => 1.5,
      getTemperature: () => 92,
    });

    expect(await link.reachable(method())).toBe('ok');
    expect(await link.readValues(method())).toEqual({
      pressure: 1.5,
      temperature: 92,
    });
    expect(connect).not.toHaveBeenCalled();
    expect(enable).not.toHaveBeenCalled();
    expect(disconnect).not.toHaveBeenCalled();
  });

  describe('readPower', () => {
    it('reads a Xenia from its overview', async () => {
      device = fake(XeniaDevice, {
        getOverview: () => Promise.resolve({ MA_STATUS: 0 }),
      });
      expect(await link.readPower(method())).toBe('off');
    });

    it('reads a Sanremo YOU from its runtime', async () => {
      device = fake(SanremoYOUDevice, {
        deviceConnected: () => Promise.resolve(true),
        isTurnedOff: () => false,
      });
      expect(await link.readPower(method())).toBe('on');
    });

    it(
      'is offline when the machine does not answer in time',
      withMockClock(async () => {
        device = fake(SanremoYOUDevice, {
          deviceConnected: () => new Promise(() => undefined),
        });
        let power: string | undefined;
        void link.readPower(method()).then((result) => (power = result));
        await advance(MACHINE_ANSWER_MS);
        expect(power).toBe('offline');
      }),
    );

    it('is offline for a machine without power control', async () => {
      device = fake(GaggimateDevice, {});
      expect(await link.readPower(method())).toBe('offline');
    });
  });

  it('switches the machine and tells whether it did', async () => {
    const turnOnMachine = jasmine.createSpy('on').and.resolveTo(true);
    const turnOffMachine = jasmine
      .createSpy('off')
      .and.rejectWith(new Error('down'));
    device = fake(SanremoYOUDevice, { turnOnMachine, turnOffMachine });

    expect(await link.switchPower(method(), 'on')).toBeTrue();
    expect(await link.switchPower(method(), 'off')).toBeFalse();
  });

  describe('readValues', () => {
    it('reads pressure and temperature of a Sanremo YOU', async () => {
      device = fake(SanremoYOUDevice, {
        fetchRuntimeData: (done: () => void) => {
          done();
          return Promise.resolve();
        },
        getPressure: () => 0,
        getTemperature: () => 93,
      });
      expect(await link.readValues(method())).toEqual({
        pressure: 0,
        temperature: 93,
      });
    });

    it('has none when the machine answers without its values', async () => {
      device = fake(SanremoYOUDevice, {
        fetchRuntimeData: (done: () => void) => {
          done();
          return Promise.resolve();
        },
        getPressure: () => undefined,
        getTemperature: () => undefined,
      });
      expect(await link.readValues(method())).toBeUndefined();
    });

    it('reads a Xenia', async () => {
      device = fake(XeniaDevice, {
        fetchPressureAndTemperature: (done: () => void) => {
          done();
          return Promise.resolve();
        },
        getPressure: () => 1.5,
        getTemperature: () => 92,
      });
      expect(await link.readValues(method())).toEqual({
        pressure: 1.5,
        temperature: 92,
      });
    });

    it(
      'has none when the machine sends nothing in time',
      withMockClock(async () => {
        device = fake(SanremoYOUDevice, {
          fetchRuntimeData: () => Promise.resolve(),
        });
        let values: unknown = 'pending';
        void link.readValues(method()).then((result) => (values = result));
        await advance(MACHINE_ANSWER_MS);
        expect(values).toBeUndefined();
      }),
    );

    it(
      'listens to a Move 2 shortly and leaves it again',
      withMockClock(async () => {
        const disconnect = jasmine.createSpy('disconnect').and.resolveTo();
        device = fake(Move2Device, {
          deviceConnected: () => Promise.resolve(false),
          connect: (ok: () => void) => {
            ok();
            return Promise.resolve();
          },
          enableValueTransmission: () => undefined,
          disableValueTransmission: () => Promise.resolve(),
          disconnect,
          getPressure: () => 0.2,
          getTemperature: () => 90,
        });
        let values: unknown;
        void link.readValues(method()).then((result) => (values = result));
        await advance(2000);
        expect(values).toEqual({ pressure: 0.2, temperature: 90 });
        expect(disconnect).toHaveBeenCalled();
      }),
    );
  });

  it('reads the last shot of an import machine', async () => {
    device = fake(GaggimateDevice, {
      getRecentShots: () => Promise.resolve([{ id: 1 }]),
    });
    expect(await link.lastShotReadable(method())).toBeTrue();
    device = fake(GaggiuinoDevice, {
      getLastShotId: () => Promise.resolve(0),
    });
    expect(await link.lastShotReadable(method())).toBeFalse();
  });

  it('counts the profiles of a Meticulous', async () => {
    device = fake(MeticulousDevice, {
      loadProfiles: () => Promise.resolve(),
      getProfiles: () => [{}, {}],
    });
    expect(await link.profileCount(method())).toBe(2);
    device = fake(MeticulousDevice, {
      loadProfiles: () => Promise.resolve(),
      getProfiles: () => [],
      deviceConnected: () => Promise.reject(new Error('silent')),
    });
    expect(await link.profileCount(method())).toBeUndefined();
    device = fake(MeticulousDevice, {
      loadProfiles: () => Promise.resolve(),
      getProfiles: () => [],
      deviceConnected: () => Promise.resolve(true),
    });
    expect(await link.profileCount(method())).toBe(0);
  });

  describe('searchProblem', () => {
    beforeEach(() => {
      bluetooth.hasLocationPermission.and.resolveTo(true);
      bluetooth.hasBluetoothPermission.and.resolveTo(true);
      bluetooth.isBleEnabled.and.resolveTo(true);
    });

    it('has none when the search can run', async () => {
      expect(await link.searchProblem()).toBeUndefined();
    });

    it('asks for a missing permission and tells when it stays missing', async () => {
      bluetooth.hasBluetoothPermission.and.resolveTo(false);
      bluetooth.requestBluetoothPermissions.and.resolveTo(false);

      expect(await link.searchProblem()).toBe('permission');
      expect(bluetooth.requestBluetoothPermissions.calls.count()).toBe(1);
    });

    it('tells when Bluetooth is off', async () => {
      bluetooth.isBleEnabled.and.resolveTo(false);
      expect(await link.searchProblem()).toBe('bluetooth-off');
    });
  });

  it('searches machines over Bluetooth', () => {
    bluetooth.scanForDevicesAndReport.and.returnValue(
      of({ id: 'AA', name: 'MOVE2' }),
    );
    let found: unknown;
    link.searchMachines().subscribe((machine) => (found = machine));
    expect(found).toEqual({ id: 'AA', name: 'MOVE2' });
  });
});

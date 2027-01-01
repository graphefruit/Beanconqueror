import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { of } from 'rxjs';

import { Preparation } from '../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { advance, withMockClock } from '../../test-utils/fake-clock';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { LocalNetworkAccess } from '../local-network-access.service';
import { MACHINE_ANSWER_MS, MachineLink } from '../machine-link.service';
import { UILog } from '../uiLog';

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
  let bluetooth: jasmine.SpyObj<CoffeeBluetoothDevicesService>;
  let link: MachineLink;
  let makes: jasmine.Spy<MachineLink['device']>;
  let allowed: jasmine.Spy;

  beforeEach(() => {
    device = null;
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
        { provide: HttpClient, useValue: {} },
        { provide: CoffeeBluetoothDevicesService, useValue: bluetooth },
        { provide: Platform, useValue: { is: () => false } },
        { provide: UILog, useValue: { error: () => undefined } },
      ],
    });
    link = TestBed.inject(MachineLink);
    makes = spyOn(link, 'device').and.callFake(() => device);
  });

  it('builds the device of the connection the wizard is about to store', () => {
    makes.and.callThrough();
    const built = link.device(method(), {
      type: PreparationDeviceType.XENIA,
      url: 'http://xenia.local',
      bluetoothId: '',
      bluetoothName: '',
      customParams: {},
    });

    expect(built).toBeInstanceOf(XeniaDevice);
    expect(built.getAddress()).toBe('http://xenia.local');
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

  it('searches machines over Bluetooth', () => {
    bluetooth.scanForDevicesAndReport.and.returnValue(
      of({ id: 'AA', name: 'MOVE2' }),
    );
    let found: unknown;
    link.searchMachines().subscribe((machine) => (found = machine));
    expect(found).toEqual({ id: 'AA', name: 'MOVE2' });
  });

  describe('a machine over Bluetooth on its page', () => {
    const asks = (isConnected: jasmine.Spy | undefined) => {
      const ble = jasmine.createSpyObj<Record<string, () => void>>('ble', [
        'connect',
        'write',
        'disconnect',
      ]);
      Object.assign(window, {
        ble: isConnected && Object.assign(ble, { isConnected }),
      });
      const move2 = method();
      Object.assign(move2.connectedPreparationDevice, {
        type: PreparationDeviceType.MOVE2,
        bluetoothId: 'AA',
      });
      makes.and.callThrough();
      return { ble, move2 };
    };
    const before = (window as { ble?: unknown }).ble;
    afterEach(() => Object.assign(window, { ble: before }));

    for (const isHeld of [true, false]) {
      it(`asks the phone whether ${isHeld ? 'a' : 'no'} brew holds it, and neither connects nor sends`, async () => {
        const { ble, move2 } = asks(
          jasmine
            .createSpy('isConnected')
            .and.callFake((_id: string, yes: () => void, no: () => void) =>
              isHeld ? yes() : no(),
            ),
        );

        expect(await link.isHeld(move2)).toBe(isHeld);
        expect(ble['connect']).not.toHaveBeenCalled();
        expect(ble['write']).not.toHaveBeenCalled();
        expect(ble['disconnect']).not.toHaveBeenCalled();
      });
    }

    it('is held by nobody where there is no Bluetooth', async () => {
      const { move2 } = asks(undefined);
      expect(await link.isHeld(move2)).toBeFalse();
    });
  });
});

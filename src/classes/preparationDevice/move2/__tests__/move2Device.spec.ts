import { Capacitor } from '@capacitor/core';

import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { FakeBle } from '../../../../test-utils/fake-ble';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { Preparation } from '../../../preparation/preparation';
import { Move2Device, Move2Params } from '../move2Device';

const REGISTER = '873ae834-4c5a-4342-b539-9d900bf7ebd0';
const SHOT_TIME = '873ae837-4c5a-4342-b539-9d900bf7ebd0';
const PRESSURE = '873ae82b-4c5a-4342-b539-9d900bf7ebd0';
const TEMPERATURE = '873ae833-4c5a-4342-b539-9d900bf7ebd0';

/** The driver remembers a machine it has seen, so each test has its own. */
let machines = 0;

/** The bytes a Move 2 gets and how its answers are read, with nothing but the plugin replaced. */
describe('Move2Device on the wire', () => {
  let ble: FakeBle;
  /** Each write as [characteristic, ...bytes]. */
  let written: (string | number)[][];
  /** Each search for the machine, with the time it takes. */
  let searches: number;
  let searchTakes: number;
  let platform: jasmine.Spy;
  let enableBluetooth: jasmine.Spy;
  let device: Move2Device;
  let called: string[];

  const deviceOf = (bluetoothId: string) =>
    new Move2Device(undefined, {
      connectedPreparationDevice: { bluetoothId, bluetoothName: 'MOVE2' },
    } as unknown as Preparation);
  /** Asks for the connection; `called` tells which callbacks ran. */
  const connect = () => {
    const note = (name: string) => () => {
      called.push(name);
    };
    void device.connect(
      note('connected'),
      note('no connection'),
      note('connected again'),
      note('lost'),
    );
  };
  const connected = async () => {
    connect();
    await advance(500);
    written.length = 0;
    called.length = 0;
  };

  beforeEach(() => {
    installFakeClock();
    machines++;
    ble = new FakeBle();
    ble.install();
    written = [];
    ble.onWrite = (characteristic, data) =>
      written.push([characteristic, ...data]);
    searches = 0;
    searchTakes = 0;
    called = [];
    platform = spyOn(Capacitor, 'getPlatform').and.returnValue('android');
    enableBluetooth = jasmine.createSpy('enableIOSBluetooth').and.resolveTo();
    spyOn(CoffeeBluetoothDevicesService, 'getInstance').and.returnValue({
      findDeviceWithDirectId: () => {
        searches++;
        return new Promise((resolve) =>
          setTimeout(() => resolve(ble.inReach), searchTakes),
        );
      },
      enableIOSBluetooth: enableBluetooth,
    } as unknown as CoffeeBluetoothDevicesService);
    device = deviceOf(`wire-${machines}`);
  });

  afterEach(async () => {
    device.destroy();
    await advance(10_000);
    discardPendingTimers();
    uninstallFakeClock();
    ble.uninstall();
    delete (window as { move2Device?: unknown }).move2Device;
  });

  it('is told apart from other devices by its name', () => {
    expect(Move2Device.test({ name: 'Move2-1234' })).toBeTrue();
    expect(Move2Device.test({ name: 'LUNAR' })).toBeFalse();
    expect(Move2Device.test({ name: undefined })).toBeFalsy();
  });

  it('keeps the name and the id of its connection', () => {
    expect(device.getBluetoothId()).toBe(`wire-${machines}`);
    expect(device.getBluetoothName()).toBe('MOVE2');
  });

  describe('its commands', () => {
    beforeEach(() => connected());

    const params = (values: Partial<Move2Params>): Move2Params =>
      Object.assign(new Move2Params(), values);
    /** The first two bytes of a write tell the register it goes to. */
    const registerOf = (high: number, low: number) => (high << 8) + low;
    /** The registers that were written, in turn. */
    const registers = () =>
      written.map(([, high, low]) => registerOf(Number(high), Number(low)));
    const refuse = (register: number) => {
      ble.refuses = ([high, low]) => registerOf(high, low) === register;
    };

    it('wake it up and start it', async () => {
      await device.startShot();
      expect(written).toEqual([
        [REGISTER, 0, 102, 0, 1],
        [REGISTER, 0, 101, 0, 8],
      ]);
    });

    it('switch the pause of the app off before the start', async () => {
      await device.startShot(params({ remotePreinfusionEnable: false }));
      expect(written).toEqual([
        [REGISTER, 0, 102, 0, 1],
        [REGISTER, 11, 206, 0, 1],
        [REGISTER, 7, 219, 0, 0],
        [REGISTER, 0, 101, 0, 8],
      ]);
    });

    it('set the pause of the app before the start, in tenths of a second over two bytes', async () => {
      await device.startShot(
        params({
          remotePreinfusionEnable: true,
          preinfusionPauseStart: 2.96,
          preinfusionPauseTime: 30,
        }),
      );
      expect(written).toEqual([
        [REGISTER, 0, 102, 0, 1],
        [REGISTER, 11, 206, 0, 1],
        [REGISTER, 7, 219, 0, 1],
        [REGISTER, 7, 220, 0, 30],
        [REGISTER, 7, 221, 1, 44],
        [REGISTER, 0, 101, 0, 8],
      ]);
    });

    it('leave out a pause that was never set', async () => {
      await device.startShot(
        params({
          remotePreinfusionEnable: true,
          preinfusionPauseStart: undefined,
          preinfusionPauseTime: null,
        }),
      );
      expect(registers()).toEqual([102, 3022, 2011, 101]);
    });

    it('stop it', async () => {
      await device.stopShot();
      expect(written).toEqual([[REGISTER, 0, 101, 0, 10]]);
    });

    it('switch nothing on or off', async () => {
      expect(await device.turnOnMachine()).toBeTrue();
      expect(await device.turnOffMachine()).toBeTrue();
      expect(written).toEqual([]);
    });

    it('reject when the machine does not take them', async () => {
      ble.refuses = () => true;
      await expectAsync(device.startShot()).toBeRejectedWithError(
        'Failed to write wake up command',
      );
      await expectAsync(device.stopShot()).toBeRejected();
      await expectAsync(
        device.setPreinfusionPauseStart(1),
      ).toBeRejectedWithError('Failed to write preinfusion pause start');
      await expectAsync(
        device.setPreinfusionPauseTime(1),
      ).toBeRejectedWithError('Failed to write preinfusion pause time');
    });

    it('reject when it wakes up, but does not take the start', async () => {
      refuse(101);
      await expectAsync(device.startShot()).toBeRejectedWithError(
        'Failed to write start command',
      );
      expect(registers()).toEqual([102]);
    });

    for (const { setting, register, taken } of [
      {
        setting: 'the switch of the preinfusion',
        register: 3022,
        taken: [2011, 2012, 2013],
      },
      {
        setting: 'the switch of the pause',
        register: 2011,
        taken: [3022],
      },
      {
        setting: 'the begin of the pause',
        register: 2012,
        taken: [3022, 2011],
      },
      {
        setting: 'the length of the pause',
        register: 2013,
        taken: [3022, 2011, 2012],
      },
    ]) {
      it(`start it also when ${setting} does not get through`, async () => {
        refuse(register);
        await device.startShot(params({ remotePreinfusionEnable: true }));
        expect(registers()).toEqual([102, ...taken, 101]);
        expect(written.at(-1)).toEqual([REGISTER, 0, 101, 0, 8]);
      });
    }
  });

  it('rejects its commands without a machine', async () => {
    device = deviceOf('');
    connect();
    await advance();
    expect(called).toEqual(['no connection']);
    await expectAsync(device.startShot()).toBeRejectedWithError('No device ID');
    await expectAsync(device.stopShot()).toBeRejected();
    await expectAsync(
      device.setPreinfusionGlobalEnable(true),
    ).toBeRejectedWithError('No device ID');
    expect(await device.deviceConnected()).toBeFalse();
    expect(written).toEqual([]);
  });

  describe('its readings', () => {
    beforeEach(() => connected());

    for (const { bytes, bar } of [
      { bytes: [0, 0], bar: 0 },
      { bytes: [0x23, 0x28], bar: 9 },
      { bytes: [0x21, 0xc0], bar: 8.6 },
      { bytes: [0xff, 0x38], bar: -0.2 },
    ]) {
      it(`are ${bar} bar for ${bytes.join(', ')}`, () => {
        ble.notify(bytes, PRESSURE);
        expect(device.getPressure()).toBe(bar);
      });
    }

    it('take the temperature from the last two of the twelve bytes', () => {
      ble.notify([0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 93], TEMPERATURE);
      expect(device.getTemperature()).toBe(93);
    });

    it('take no temperature from another message on the same characteristic', () => {
      ble.notify([0, 12, 0, 0, 0, 93], TEMPERATURE);
      ble.notify([0, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0, 93], TEMPERATURE);
      expect(device.getTemperature()).toBeUndefined();
    });
  });

  describe('its connection', () => {
    it('starts with a search, then takes over the shot time and listens', async () => {
      connect();
      await advance(499);
      expect(ble.connects).toBe(0);
      await advance(1);

      expect(called).toEqual(['connected']);
      expect(searches).toBe(1);
      expect(written).toEqual([[SHOT_TIME, 1]]);
      expect([PRESSURE, TEMPERATURE].map((uuid) => ble.hears(uuid))).toEqual([
        true,
        true,
      ]);
      expect(await device.deviceConnected()).toBeTrue();
    });

    it('sends nothing, neither as it comes nor as it goes, for one who only reads', async () => {
      device.readOnly = true;
      connect();
      await advance(500);
      expect(called).toEqual(['connected']);
      expect(ble.hears(PRESSURE)).toBeTrue();
      device.destroy();

      expect(ble.hears(PRESSURE)).toBeFalse();
      expect(written).toEqual([]);
    });

    it('needs no search for a machine the phone has just seen', async () => {
      Move2Device.markSeen(`wire-${machines}`);
      connect();
      await advance();

      expect(called).toEqual(['connected']);
      expect(searches).toBe(0);
    });

    it('needs no search for a machine it has found before', async () => {
      await connected();
      device.destroy();
      device = deviceOf(`wire-${machines}`);
      connect();
      await advance();

      expect(called).toEqual(['connected']);
      expect(searches).toBe(1);
    });

    it('ends with the shot time given back and nothing listened to', async () => {
      await connected();
      device.destroy();
      await advance(20_000);

      expect(written).toEqual([[SHOT_TIME, 0]]);
      expect([PRESSURE, TEMPERATURE].map((uuid) => ble.hears(uuid))).toEqual([
        false,
        false,
      ]);
      expect(called).toEqual([]);
      expect(ble.connects).toBe(1);
      expect(await device.deviceConnected()).toBeFalse();
    });

    it('stays with the driver that has taken it over when the one before lets go', async () => {
      await connected();
      const next = deviceOf(`wire-${machines}`);
      void next.connect();
      await advance(500);
      device.destroy();
      await advance(20_000);

      expect(written).not.toContain([SHOT_TIME, 0]);
      expect(ble.hears(PRESSURE)).toBeTrue();
      expect(await next.deviceConnected()).toBeTrue();
      next.destroy();
      expect(await next.deviceConnected()).toBeFalse();
    });

    it('is reported once when it is lost, and once when it is there again', async () => {
      await connected();
      ble.goOutOfReach();
      await advance();
      expect(called).toEqual(['lost']);

      ble.inReach = true;
      await advance(1500);
      expect(called).toEqual(['lost', 'connected again', 'connected']);
      expect(ble.connects).toBe(2);
    });

    it('is given up after two tries of five seconds, and tried on all the same', async () => {
      ble.inReach = false;
      connect();
      // Half a second after the search the first try, which lasts five.
      await advance(5500);
      expect([ble.connects, called]).toEqual([1, []]);
      // Two seconds later the second, and half a second after its end the answer.
      await advance(7500);
      expect([ble.connects, called]).toEqual([2, ['no connection']]);

      ble.inReach = true;
      await advance(1500);
      expect(called).toEqual(['no connection', 'connected']);
    });

    it('comes not about once it is no longer wanted', async () => {
      searchTakes = 3000;
      connect();
      await advance(1000);
      device.destroy();
      await advance(20_000);

      expect(ble.connects).toBe(0);
      expect(called).toEqual(['no connection']);
    });

    for (const { moment, ms } of [
      { moment: 'right after the search', ms: 3100 },
      { moment: 'while it is asked for', ms: 4000 },
    ]) {
      it(`is not kept when it is given up ${moment}`, async () => {
        searchTakes = 3000;
        ble.inReach = false;
        connect();
        await advance(ms);
        device.destroy();
        ble.inReach = true;
        const { connects } = ble;
        await advance(20_000);
        expect(ble.connects).toBe(connects);
        expect(called).not.toContain('connected');
      });
    }

    it('is looked for no more when it is given up after a loss', async () => {
      await connected();
      ble.goOutOfReach();
      await advance(100);
      await device.disconnect();
      ble.inReach = true;
      await advance(20_000);

      expect(ble.connects).toBe(1);
      expect(called).toEqual(['lost', 'no connection']);
    });

    it('is given up when the phone fails at it', async () => {
      const plugin = (window as unknown as { ble: { connect: () => void } })
        .ble;
      spyOn(plugin, 'connect').and.throwError('Bluetooth is off');
      connect();
      await advance(500);
      expect(called).toEqual(['no connection']);
    });

    it('asks an iPhone for Bluetooth first, and starts the notifications anew after a loss', async () => {
      platform.and.returnValue('ios');
      await connected();
      expect(enableBluetooth).toHaveBeenCalledTimes(1);

      // Only a machine that has reported counts as listened to.
      ble.notify([0, 0], PRESSURE);
      ble.endNotifications();
      ble.goOutOfReach();
      ble.inReach = true;
      await advance(1500);

      expect(enableBluetooth).toHaveBeenCalledTimes(3);
      expect(written).toEqual([[SHOT_TIME, 1]]);
      expect(ble.hears(PRESSURE)).toBeTrue();
    });
  });
});

import { ISettings } from '../../interfaces/settings/iSettings';
import { FakeBleDevice } from '../../test-utils/fake-bluetooth';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BleScale } from './ble-scales';
import {
  BlePressureSensor,
  BleRefractometer,
  BleThermometer,
} from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { NearbyDevices } from './phone-bluetooth';
import { useBrewWithDevices } from './use-brew-with-devices';

interface Kind {
  readonly name: keyof NearbyDevices;
  readonly make: () => FakeBleDevice;
  /** What the messages about it begin with. */
  readonly key: string;
  readonly staysConnected: keyof ISettings;
}

const KINDS: readonly Kind[] = [
  {
    name: 'scale',
    make: () => new BleScale(),
    key: 'SCALE',
    staysConnected: 'bluetooth_scale_stay_connected',
  },
  {
    name: 'pressure',
    make: () => new BlePressureSensor(),
    key: 'PRESSURE',
    staysConnected: 'pressure_stay_connected',
  },
  {
    name: 'thermometer',
    make: () => new BleThermometer(),
    key: 'TEMPERATURE',
    staysConnected: 'temperature_stay_connected',
  },
  {
    name: 'refractometer',
    make: () => new BleRefractometer(),
    key: 'REFRACTOMETER',
    staysConnected: 'refractometer_stay_connected',
  },
];

const SILENT: Partial<ISettings> = {
  bluetooth_devices_show_connection_messages: false,
};

/** Those that measure while a brew runs. */
const MEASURING = KINDS.filter(({ name }) => name !== 'refractometer');

/** What the app says when a device comes or goes, and which ones it keeps in the background. */
describe('A device of the app', () => {
  let driver: BrewSessionDriver;
  const { openWith } = useBrewWithDevices((own) => (driver = own));

  const messages = () => driver.result().messages;
  /** It is switched off and, some seconds later, on again; the app finds it by itself. */
  const loseAndFind = async (device: FakeBleDevice) => {
    device.switchOff();
    await driver.wait(3000);
    device.switchOn();
    await driver.wait(6000);
  };

  for (const { name, make, key, staysConnected } of KINDS) {
    describe(`(${name})`, () => {
      let device: FakeBleDevice;

      beforeEach(() => {
        device = make();
      });

      it('is said to be connected, by its name, and to be lost', async () => {
        const { id, name: called } = device.peripheral;
        const connected = `${key}.CONNECTED_SUCCESSFULLY - ${called} / ${id}`;
        await openWith({ [name]: device });
        expect(messages()).toEqual([connected]);

        await loseAndFind(device);
        expect(messages()).toEqual([
          connected,
          `${key}.DISCONNECTED_UNPLANNED`,
          connected,
        ]);
      });

      it('is let go in the background without a word, and asked for again', async () => {
        await openWith({ [name]: device });
        const { length } = messages();

        await driver.showApp(false);
        await driver.wait(1000);
        expect(device.isConnected).toBeFalse();
        expect(messages().length).toBe(length);

        await driver.showApp(true);
        await driver.wait(1000);
        expect(device.isConnected).toBeTrue();
      });

      it(`stays connected in the background with ${staysConnected}`, async () => {
        await openWith(
          { [name]: device },
          { settings: { [staysConnected]: true } },
        );
        const { length } = messages();
        await driver.showApp(false);
        await driver.wait(1000);
        expect(device.isConnected).toBeTrue();

        await driver.showApp(true);
        await driver.wait(1000);
        expect(messages().length)
          .withContext('not connected anew')
          .toBe(length);
      });
    });
  }

  for (const { name, make } of MEASURING) {
    it(`comes and goes without a word while the messages are off (${name})`, async () => {
      const device = make();
      await openWith({ [name]: device }, { settings: SILENT });
      await loseAndFind(device);
      expect(device.isConnected).toBeTrue();
      expect(messages()).toEqual([]);
    });

    describe(`(${name}), when the app goes to the background while a brew is recorded,`, () => {
      let device: FakeBleDevice;

      beforeEach(async () => {
        device = make();
        await openWith({ [name]: device });
        await driver.press('start');
        await driver.wait(2000);
        await driver.showApp(false);
        await driver.wait(1000);
      });

      it('stays connected, and nothing is asked for again', async () => {
        expect(device.isConnected).toBeTrue();
        const { length } = messages();
        await driver.showApp(true);
        await driver.wait(1000);
        expect(device.isConnected).toBeTrue();
        expect(messages().length).toBe(length);
      });

      it('is found again when it is lost meanwhile', async () => {
        await loseAndFind(device);
        expect(device.isConnected).toBeTrue();
      });

      it('is let go once the brew is over, and asked for when the app is back', async () => {
        await driver.press('finish');
        await driver.wait(1000);
        expect(device.isConnected).toBeFalse();

        await driver.showApp(true);
        await driver.wait(1000);
        expect(device.isConnected).toBeTrue();
      });
    });
  }

  itKnownWrong(
    'connects without a word while the messages are off (refractometer)',
    'it is said to be connected all the same',
    async () => {
      const refractometer = new BleRefractometer();
      await openWith({ refractometer }, { settings: SILENT });
      expect(messages()).toEqual([]);
    },
  );

  it('goes without a word while the messages are off (refractometer)', async () => {
    const refractometer = new BleRefractometer();
    await openWith({ refractometer }, { settings: SILENT });
    const { length } = messages();
    refractometer.switchOff();
    await driver.wait(1000);
    expect(messages().length).toBe(length);
  });
});

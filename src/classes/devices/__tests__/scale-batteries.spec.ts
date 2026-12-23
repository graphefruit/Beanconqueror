import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { PeripheralData } from '../ble.types';
import { BluetoothScale } from '../bluetoothDevice';
import { BookooScale } from '../bokooScale';
import { DecentScale } from '../decentScale';
import { diFluid } from '../diFluid/protocol';
import { DifluidMicrobalance } from '../difluidMicrobalance';
import { DifluidMicrobalanceTi } from '../difluidMicrobalanceTi';
import { FelicitaScale } from '../felicitaScale';
import { ScaleType } from '../types';
import { VariaAkuScale } from '../variaAku';

const bytes = (text: string) =>
  text.split(' ').map((byte) => parseInt(byte, 16));
const hex = (data: Uint8Array) =>
  Array.from(data, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(
    ' ',
  );

describe('The battery of the scales, as their makers describe it', () => {
  const peripheral = { id: 'AA:BB', name: 'Scale', rssi: -50 };
  let ble: FakeBle;
  let scale: BluetoothScale;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 8, 0, 0));
    ble = new FakeBle();
    ble.install();
  });

  afterEach(() => {
    scale.disconnectTriggered();
    ble.uninstall();
    jasmine.clock().uninstall();
  });

  async function connected(
    type: new (data: PeripheralData, type: ScaleType) => BluetoothScale,
  ): Promise<void> {
    scale = new type(peripheral as unknown as PeripheralData, ScaleType.DECENT);
    await settle();
    ble.written.length = 0;
  }

  async function receive(data: number[]): Promise<void> {
    ble.notify(data);
    await settle(50);
  }

  it('is byte 14 of the weight message of a Bookoo', async () => {
    await connected(BookooScale);
    const message = new Array<number>(20).fill(0);
    message[0] = 0x03;
    message[1] = 0x0b;
    message[13] = 73;

    await receive(message);

    expect(scale.battery()).toBe(73);
    expect(scale.batteryLevel).toBe(73);
  });

  it('is not read from the mode and the dose a Bookoo Ultra sends, nor is a weight', async () => {
    await connected(BookooScale);
    const message = (type: number) =>
      [0x03, type, 0, 0, 0, 1, 43, 0, 0x0e, 0x10, 43, 0, 0, 73].concat(
        new Array<number>(6).fill(0),
      );
    await receive(message(0x0b));

    for (const type of [0x0d, 0x0f]) {
      await receive([0x03, type, ...new Array<number>(18).fill(0)]);
    }

    expect(scale.battery()).toBe(73);
    expect(scale.getWeight()).toBe(36);
  });

  it('is a message of its own of a Varia AKU, read only when its checksum is right', async () => {
    await connected(VariaAkuScale);
    await receive(bytes('FA 01 03 00 86 43 C7'));
    expect(scale.battery()).toBeUndefined();

    await receive(bytes('FA 85 01 2D A9'));
    expect(scale.battery()).toBe(45);
    expect(scale.getWeight()).toBe(343.71);

    await receive(bytes('FA 85 01 50 A9'));
    // The time of the scale.
    await receive(bytes('FA 87 02 00 6D E8'));
    expect(scale.battery()).toBe(45);
  });

  it('is byte 16 of a Felicita, from 129 for empty to 158 for full', async () => {
    await connected(FelicitaScale);
    const message = (battery: number) => {
      const data = [...'\u0001\u0002+001234 g'].map((c) => c.charCodeAt(0));
      return [...data, ...new Array<number>(18 - data.length).fill(0)].map(
        (byte, i) => (i === 15 ? battery : byte),
      );
    };
    expect(scale.battery()).toBeUndefined();

    const seen: number[] = [];
    for (const raw of [129, 144, 158, 100, 170]) {
      await receive(message(raw));
      seen.push(scale.battery());
    }

    expect(seen).toEqual([0, 52, 100, 0, 100]);
    expect(scale.getWeight()).toBe(12.34);
  });

  describe('of a Decent scale', () => {
    const LED_ON = '03 0A 01 01 00 00 09';
    /** Weight messages of the Half Decent Scale and of the Decent Scale since firmware 1.2. */
    const SHORT_WEIGHT = bytes('03 CE 00 65 00 00 A8');
    const LONG_WEIGHT = bytes('03 CE 00 65 01 02 04 00 00 A8');

    it('is asked for once with the first weight and read from the answer to the LED command', async () => {
      await connected(DecentScale);

      await receive(SHORT_WEIGHT);
      await settle(300);
      expect(ble.written.map(hex).filter((data) => data === LED_ON)).toEqual([
        LED_ON,
      ]);
      // Weight 0.0, battery 82 %, firmware 3.1.17.
      await receive([0x03, 0x0a, 0x00, 0x00, 82, 0x03, 0x11]);
      expect(scale.battery()).toBe(82);

      ble.written.length = 0;
      await receive(SHORT_WEIGHT);
      await settle(120_000);
      expect(ble.written.map(hex)).not.toContain(LED_ON);
    });

    it('stays unknown on USB, and a level read before stays', async () => {
      await connected(DecentScale);
      await receive(SHORT_WEIGHT);

      await receive([0x03, 0x0a, 0x00, 0x00, 0xff, 0x03, 0x11]);
      expect(scale.battery()).toBeUndefined();

      await receive([0x03, 0x0a, 0x00, 0x00, 40, 0x03, 0x11]);
      await receive([0x03, 0x0a, 0x00, 0x00, 0xff, 0x03, 0x11]);
      expect(scale.battery()).toBe(40);
    });

    it('is not taken from the Decent Scale, which always answers 100 %', async () => {
      await connected(DecentScale);
      // Firmware 1.1, the example of the maker.
      await receive(SHORT_WEIGHT);
      await receive(bytes('03 0A 00 00 64 02 6F'));
      expect(scale.battery()).toBeUndefined();
      scale.disconnectTriggered();

      await connected(DecentScale);
      // Firmware 1.2: longer weights, and it is not even asked.
      await receive(bytes('03 0A 00 00 64 03 6E'));
      await receive(LONG_WEIGHT);
      await receive(bytes('03 0A 00 00 64 03 6E'));
      await settle(300);
      expect(scale.battery()).toBeUndefined();
      expect(ble.written.map(hex)).not.toContain(LED_ON);
    });
  });

  for (const type of [DifluidMicrobalance, DifluidMicrobalanceTi]) {
    describe(`of a ${type.name}`, () => {
      const GET_STATUS = 'DF DF 03 05 00 C6';
      const STATUS = bytes('DF DF 03 05 08 05 64 01 00 00 00 00 00 38');
      const WEIGHT = bytes(
        'DF DF 03 00 0D 00 00 02 F8 00 00 00 00 00 0A 27 B0 00 A9',
      );
      const asked = () =>
        ble.written.map(hex).filter((data) => data === GET_STATUS).length;

      it('is asked for with the first weight, then once a minute while weights arrive', async () => {
        await connected(type);
        expect(asked()).toBe(0);

        await receive(WEIGHT);
        await receive(WEIGHT);
        expect(scale.getWeight()).toBe(76);
        expect(asked()).toBe(1);

        await settle(60_000);
        expect(asked()).toBe(1);
        await receive(WEIGHT);
        expect(asked()).toBe(2);
      });

      it('is read from the device status and leaves the weight alone', async () => {
        await connected(type);
        await receive(WEIGHT);
        expect(scale.battery()).toBeUndefined();

        await receive(STATUS);

        expect(scale.battery()).toBe(100);
        expect(scale.getWeight()).toBe(76);
      });
    });
  }

  it('is not read from a broken DiFluid status or one above 100 %', async () => {
    await connected(BookooScale);
    const { batteryOf } = diFluid.Microbalance;
    const status = (percent: number) =>
      diFluid.buildRawCmd({
        func: 3,
        cmd: 5,
        data: new Uint8Array([5, percent, 0, 0, 0, 0, 0, 0]),
      });

    expect(batteryOf(status(55))).toBe(55);
    expect(batteryOf(status(101))).toBeUndefined();
    const broken = status(55);
    broken[broken.length - 1]++;
    expect(batteryOf(broken)).toBeUndefined();
    expect(batteryOf(new Uint8Array([0xdf]))).toBeUndefined();
  });
});

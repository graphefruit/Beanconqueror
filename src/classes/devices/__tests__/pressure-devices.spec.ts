import { makePressureDevice, PressureType } from '..';
import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { BookooPressure } from '../bookooPressure';
import { PopsiclePressure } from '../popsiclePressure';
import { PressureDevice, psiToBar } from '../pressureBluetoothDevice';
import { PrsPressure } from '../prsPressure';
import { TransducerDirectPressure } from '../transducerDirectPressure';

describe('Pressure sensors', () => {
  const peripheral = { id: 'AA:BB', name: 'Sensor', rssi: -50 } as never;
  let ble: FakeBle;
  let pressures: number[];

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 8, 0, 0));
    ble = new FakeBle();
    ble.install();
    pressures = [];
  });

  afterEach(() => {
    ble.uninstall();
    jasmine.clock().uninstall();
  });

  async function connected<T extends PressureDevice>(device: T): Promise<T> {
    device.pressureChange.subscribe((event) => pressures.push(event.actual));
    await settle();
    return device;
  }

  /** Sends a reading after the interval in which readings are dropped. */
  function send(bytes: number[] | ArrayBuffer) {
    jasmine.clock().tick(100);
    ble.notify(bytes);
  }

  it('converts psi into bar', () => {
    expect(psiToBar(100)).toBeCloseTo(6.89476, 5);
    expect(psiToBar(0)).toBe(0);
  });

  it('reads the psi of a Popsicle and reports it in bar', async () => {
    await connected(new PopsiclePressure(peripheral));

    send(new Float32Array([130.5]).buffer);

    expect(pressures.length).toBe(1);
    expect(pressures[0]).toBeCloseTo(130.5 * 0.0689476, 4);
  });

  it('reads the tenths of psi of a Transducer Direct, high byte first, and reports bar', async () => {
    await connected(new TransducerDirectPressure(peripheral));

    // 1305 = 0x0519: 130.5 psi
    send([0x05, 0x19]);

    expect(pressures[0]).toBeCloseTo(130.5 * 0.0689476, 4);
  });

  it('reads the thousandths of bar of a PRS, rounded to one decimal, also below zero', async () => {
    const prs = await connected(new PrsPressure(peripheral));
    prs.enableValueTransmission();

    send([0x23, 0x47]); // 9031
    send([0xff, 0x38]); // -200

    expect(pressures).toEqual([9, -0.2]);
  });

  it('reads the hundredths of bar of a Bookoo from a 10 byte reading only', async () => {
    await connected(new BookooPressure(peripheral));

    send([0, 0, 0, 0, 0x03, 0x84, 0, 0, 0, 0]); // 900
    send([0, 0, 0, 0, 0x03, 0x84]);
    send([0, 0, 0, 0, 0x03, 0x84, 0, 0]);
    send([0, 0, 0, 0, 0x03, 0x84, 0, 0, 0, 0, 0, 0]);

    expect(pressures).toEqual([9]);
  });

  it('takes at most one reading every 100 ms', async () => {
    const prs = await connected(new PrsPressure(peripheral));
    prs.enableValueTransmission();

    send([0x03, 0xe8]); // 1 bar
    jasmine.clock().tick(50);
    ble.notify([0x07, 0xd0]); // 2 bar, too early
    jasmine.clock().tick(50);
    ble.notify([0x0b, 0xb8]); // 3 bar

    expect(pressures).toEqual([1, 3]);
    expect(prs.getPressure()).toBe(3);
  });

  it('reports the reading before as the old pressure', async () => {
    const prs = await connected(new PrsPressure(peripheral));
    prs.enableValueTransmission();
    const old: number[] = [];
    prs.pressureChange.subscribe((event) => old.push(event.old));

    send([0x03, 0xe8]);
    send([0x07, 0xd0]);

    expect(old).toEqual([0, 1]);
    expect(prs.getOldPressure()).toBe(2);
  });

  it('say whether they can be set to zero, for which not all have a command', () => {
    const { PRS, POPSICLE, DIRECT } = PressureType;
    const can = Object.values(PressureType).filter(
      (type) => makePressureDevice(type, peripheral).supportsZeroing,
    );
    expect(new Set(can)).toEqual(new Set([PRS, POPSICLE, DIRECT]));
  });

  for (const type of [
    PressureType.BOKOOPRESSURE,
    PressureType.COFFEESENSOR,
    PressureType.GEISINGER,
  ]) {
    it(`send nothing and are done at once where they cannot be set to zero (${type})`, async () => {
      const sensor = await connected(makePressureDevice(type, peripheral));
      await expectAsync(sensor.updateZero()).toBeResolved();
      expect(ble.written).toEqual([]);
    });
  }

  /** Those that can be set to zero. */
  const zeroed: [string, () => PressureDevice][] = [
    ['Popsicle', () => new PopsiclePressure(peripheral)],
    ['Transducer Direct', () => new TransducerDirectPressure(peripheral)],
    ['PRS', () => new PrsPressure(peripheral)],
  ];
  for (const [name, make] of zeroed) {
    it(`sets a ${name} to zero when asked, but not because it has connected`, async () => {
      const sensor = await connected(make());
      expect(ble.written.length).toBe(0);

      await sensor.updateZero();

      expect(ble.written.length).toBe(1);
    });
  }

  describe('found in a scan', () => {
    /**
     * Advertising as Android reports it: packets of length, type and data,
     * here the flags and then the manufacturer data (type 0xFF).
     */
    function android(...manufacturer: number[]): ArrayBuffer {
      return new Uint8Array([
        0x02,
        0x01,
        0x06,
        manufacturer.length + 1,
        0xff,
        ...manufacturer,
      ]).buffer;
    }

    /** Advertising as iOS reports it. */
    function ios(...manufacturer: number[]) {
      return {
        kCBAdvDataManufacturerData: new Uint8Array(manufacturer).buffer,
      };
    }

    function found(advertising: unknown) {
      return { id: 'AA:BB', name: 'Sensor', rssi: -50, advertising } as never;
    }

    it('tells a Popsicle and a Transducer Direct by their manufacturer data', () => {
      for (const seen of [android(0xea, 0xf0, 1), ios(0xea, 0xf0)]) {
        expect(PopsiclePressure.test(found(seen))).toBeTrue();
        expect(TransducerDirectPressure.test(found(seen))).toBeFalsy();
      }
      for (const seen of [android(0x0c, 0x01, 1), ios(0x0c, 0x01)]) {
        expect(TransducerDirectPressure.test(found(seen))).toBeTrue();
        expect(PopsiclePressure.test(found(seen))).toBeFalsy();
      }
    });

    it('takes a device without their manufacturer data for neither', () => {
      for (const seen of [android(0xea), new ArrayBuffer(0), {}, undefined]) {
        expect(PopsiclePressure.test(found(seen))).toBeFalsy();
        expect(TransducerDirectPressure.test(found(seen))).toBeFalsy();
      }
    });

    it('tells a PRS by its name, in any case', () => {
      expect(PrsPressure.test({ name: 'PRS-1234' })).toBeTrue();
      expect(PrsPressure.test({ name: 'my prs' })).toBeTrue();
      expect(PrsPressure.test({ name: 'Popsicle' })).toBeFalse();
      expect(PrsPressure.test({ name: undefined })).toBeFalsy();
      expect(PrsPressure.test(undefined)).toBeFalsy();
    });
  });

  it('stops reading when disconnected', async () => {
    const popsicle = new PopsiclePressure(peripheral);
    const transducer = new TransducerDirectPressure(peripheral);
    const prs = new PrsPressure(peripheral);
    await settle();
    prs.enableValueTransmission();

    for (const device of [popsicle, transducer, prs]) {
      device.disconnect();
    }

    expect(() => ble.notify([0x03, 0xe8])).toThrowError(
      'The device listens to no notification',
    );
  });

  it('stops reading a PRS when its value transmission is turned off', async () => {
    const prs = await connected(new PrsPressure(peripheral));
    prs.enableValueTransmission();

    void prs.disableValueTransmission();

    expect(() => ble.notify([0x03, 0xe8])).toThrowError(
      'The device listens to no notification',
    );
  });

  for (const type of Object.values(PressureType)) {
    it(`resolve when told to send and to stop sending (${type})`, async () => {
      const sensor = await connected(makePressureDevice(type, peripheral));

      await expectAsync(sensor.enableValueTransmission()).toBeResolved();
      await expectAsync(sensor.disableValueTransmission()).toBeResolved();
    });
  }

  describe('when the sensor refuses a write', () => {
    beforeEach(() => {
      bleApi().writeWithoutResponse = (...args: unknown[]) =>
        (args[5] as () => void)();
    });

    for (const [name, make] of zeroed) {
      it(`tells that a ${name} was not set to zero`, async () => {
        const sensor = await connected(make());

        await expectAsync(sensor.updateZero()).toBeRejected();
        expect(sensor.getPressure()).toBe(0);
      });
    }

    it('tells that a Bookoo took neither the start nor the stop', async () => {
      bleApi().write = (...args: unknown[]) => (args[5] as () => void)();
      const bookoo = await connected(new BookooPressure(peripheral));

      await expectAsync(bookoo.enableValueTransmission()).toBeRejected();
      await expectAsync(bookoo.disableValueTransmission()).toBeRejected();
    });
  });

  describe('battery', () => {
    type Read = (
      ok: (data: ArrayBuffer) => void,
      fail: (err: unknown) => void,
    ) => void;

    /** Lets the next battery reads end as `outcome` says. */
    function readEnds(outcome: Read): jasmine.Spy {
      const read = jasmine
        .createSpy('read')
        .and.callFake((...args: unknown[]) =>
          outcome(
            args[3] as (data: ArrayBuffer) => void,
            args[4] as (err: unknown) => void,
          ),
        );
      bleApi().read = read;
      return read;
    }

    it('reads the level in percent from the battery service', async () => {
      const prs = await connected(new PrsPressure(peripheral));
      const read = readEnds((ok) => ok(new Uint8Array([87]).buffer));

      expect(await prs.getBattery()).toBe(87);
      expect(read.calls.mostRecent().args.slice(0, 3)).toEqual([
        'AA:BB',
        PressureDevice.BATTERY_SERVICE_UUID,
        PressureDevice.BATTERY_CHAR_UUID,
      ]);
    });

    it('is read from a Pressensor once connected and after a brew; a failed read keeps it', async () => {
      const read = readEnds((ok) => ok(new Uint8Array([87]).buffer));
      const prs = new PrsPressure(peripheral);
      expect(prs.battery()).toBeUndefined();
      await settle();
      expect(prs.battery()).toBe(87);

      await prs.enableValueTransmission();
      expect(read).toHaveBeenCalledTimes(1);
      readEnds((ok) => ok(new Uint8Array([80]).buffer));
      await prs.disableValueTransmission();
      await settle(50);
      expect(prs.battery()).toBe(80);

      readEnds((_ok, fail) => fail('gone'));
      await prs.disableValueTransmission();
      await settle(50);
      expect(prs.battery()).toBe(80);
    });

    it('comes with each pressure of a Bookoo', async () => {
      const bookoo = await connected(new BookooPressure(peripheral));

      send([0x02, 0x1b, 0, 0, 0x03, 0x84, 64, 0, 0, 0]);

      expect(pressures).toEqual([9]);
      expect(bookoo.battery()).toBe(64);
    });

    it('passes on why it could not be read, always as an error', async () => {
      const prs = await connected(new PrsPressure(peripheral));

      readEnds((_ok, fail) => fail(new Error('Disconnected')));
      await expectAsync(prs.getBattery()).toBeRejectedWithError('Disconnected');

      readEnds((_ok, fail) => fail({ errorMessage: 'Timeout' }));
      await expectAsync(prs.getBattery()).toBeRejectedWithError(
        '{"errorMessage":"Timeout"}',
      );
    });
  });

  /** The installed plugin, to let single calls end differently. */
  function bleApi(): Record<string, unknown> {
    return (window as unknown as { ble: Record<string, unknown> }).ble;
  }
});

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

  it('sets a Popsicle to zero after connecting and when asked', async () => {
    const popsicle = await connected(new PopsiclePressure(peripheral));
    expect(ble.written.length).toBe(1);

    await popsicle.updateZero();

    expect(ble.written.length).toBe(2);
  });
});

import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { diFluid } from '../diFluid/protocol';
import { DiFluidR2Refractometer } from '../difluidR2Refractometer';

describe('DiFluid R2 readings', () => {
  let ble: FakeBle;
  let refractometer: DiFluidR2Refractometer;
  let results: jasmine.Spy;

  beforeEach(async () => {
    jasmine.clock().install();
    ble = new FakeBle();
    ble.install();
    refractometer = new DiFluidR2Refractometer({
      id: 'AA:BB',
      name: 'R2 Extract',
      rssi: -50,
    } as never);
    results = jasmine.createSpy('result');
    refractometer.resultEvent.subscribe(results);
    await settle(200);
  });

  afterEach(() => {
    ble.uninstall();
    jasmine.clock().uninstall();
  });

  /** Sends a device action as the R2 does, with a valid checksum. */
  function send(cmd: number, data: number[]) {
    const raw = diFluid.buildRawCmd({
      func: diFluid.func['Device Action'],
      cmd,
      data: new Uint8Array(data),
    });
    ble.notify(Array.from(raw));
  }
  const SINGLE = diFluid.R2.action['Single Test'];
  const AVERAGE = diFluid.R2.action['Average Test'];
  const TEST_RESULT = diFluid.R2.action.test['Test Result'];
  const AVERAGE_RESULT = diFluid.R2.action.test['Average Result'];

  it('reads the TDS of a single test in hundredths of a percent', () => {
    // 1.38 % TDS = 138 = 0x008a, high byte first
    send(SINGLE, [TEST_RESULT, 0x00, 0x8a, 0, 0, 0, 0]);

    expect(refractometer.getLastReading().tds).toBe(1.38);
    expect(results).toHaveBeenCalledTimes(1);
  });

  it('reads the TDS of an average test', () => {
    // 9.87 % TDS = 987 = 0x03db
    send(AVERAGE, [AVERAGE_RESULT, 0x03, 0xdb, 0, 0, 0, 0]);

    expect(refractometer.getLastReading().tds).toBe(9.87);
    expect(results).toHaveBeenCalledTimes(1);
  });

  it('reads no TDS of a calibration, which is always zero', () => {
    send(SINGLE, [TEST_RESULT, 0x00, 0x8a, 0, 0, 0, 0]);
    send(diFluid.R2.action['Calibration Result'], [
      diFluid.R2.action.test['Test Status'],
      1,
    ]);

    expect(refractometer.getLastReading().tds).toBe(1.38);
    expect(results).toHaveBeenCalledTimes(1);
  });

  it('reads a test result packet as an R2 sends it, with its checksum', () => {
    // 1.88 % TDS = 188 = 0x00bc; the checksum is the low byte of the sum of
    // all bytes before it: 0x286 -> 0x86.
    ble.notify([
      0xdf, 0xdf, 0x03, 0x00, 0x07, 0x02, 0x00, 0xbc, 0, 0, 0, 0, 0x86,
    ]);

    expect(refractometer.getLastReading().tds).toBe(1.88);
    expect(results).toHaveBeenCalledTimes(1);
  });

  it('ignores a reading with a wrong checksum', () => {
    const raw = Array.from(
      diFluid.buildRawCmd({
        func: diFluid.func['Device Action'],
        cmd: SINGLE,
        data: new Uint8Array([TEST_RESULT, 0x00, 0x8a, 0, 0, 0, 0]),
      }),
    );
    raw[raw.length - 1] ^= 0xff;

    ble.notify(raw);

    expect(refractometer.getLastReading().tds).toBe(0);
    expect(results).not.toHaveBeenCalled();
  });

  it('takes the mean of prism and tank as temperature', () => {
    // prism 25.0 °C (250), tank 27.0 °C (270), unit Celsius
    send(SINGLE, [
      diFluid.R2.action.test['Temperature Info'],
      0x00,
      0xfa,
      0x01,
      0x0e,
      0,
    ]);

    expect(refractometer.getLastReading().temp).toBe(26);
    expect(results).not.toHaveBeenCalled();
  });
});

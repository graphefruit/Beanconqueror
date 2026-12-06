import { storedBluetoothLog } from '../bluetooth-log-rules';

describe('the one Bluetooth log', () => {
  const FORMER = [
    'scale_log',
    'pressure_log',
    'temperature_log',
    'refractometer_log',
  ] as const;
  const before = {
    scale_log: false,
    pressure_log: false,
    temperature_log: false,
    refractometer_log: false,
  };

  it('stays as it is stored', () => {
    expect(storedBluetoothLog({ bluetooth_log: true })).toBeTrue();
    expect(storedBluetoothLog({ bluetooth_log: false })).toBeFalse();
  });

  it('is taken over from settings before it: on while any device log was on', () => {
    expect(storedBluetoothLog(before)).toBeFalse();
    for (const field of FORMER) {
      expect(storedBluetoothLog({ ...before, [field]: true }))
        .withContext(field)
        .toBeTrue();
    }
  });

  it('is not switched on again by a device log once it was switched off', () => {
    expect(
      storedBluetoothLog({
        ...before,
        scale_log: true,
        bluetooth_log: false,
      }),
    ).toBeFalse();
  });

  it('is off for broken or empty settings', () => {
    for (const stored of [
      undefined,
      null,
      'on',
      1,
      {},
      { scale_log: 'true' },
    ]) {
      expect(storedBluetoothLog(stored))
        .withContext(JSON.stringify(stored))
        .toBeFalse();
    }
  });

  it('is taken over from the device logs when the stored value is no switch', () => {
    expect(
      storedBluetoothLog({ bluetooth_log: 'yes', pressure_log: true }),
    ).toBeTrue();
  });
});

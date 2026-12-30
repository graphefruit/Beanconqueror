import { PeripheralData, Property } from '../ble.types';
import { GeisingerPressure } from '../geisingerPressure';
import { GeisingerThermometer } from '../geisingerThermometer';

const PRESSURE = 'ccb58b04-e9aa-48ed-9b13-5aae125ee3d8';
const MODEL = 'ce2ee436-9f89-495a-9ee6-64d62fb9c7a1';
const BATTERY = GeisingerThermometer.BATTERY_CHAR_UUID.toLowerCase();

function device(...pressure: Property[]): PeripheralData {
  return {
    id: 'AA:BB',
    name: 'Geisinger Bruehthermometer',
    advertising: {},
    rssi: -50,
    characteristics: pressure.length
      ? [
          {
            service: GeisingerThermometer.SERVICE_UUID,
            characteristic: PRESSURE.toUpperCase(),
            properties: pressure,
          },
        ]
      : [],
  };
}

describe('Geisinger with a pressure sensor', () => {
  const scope = window as unknown as { ble?: object };
  let values: Record<string, string>;
  let send: ((data: ArrayBuffer) => void) | undefined;
  let stopped: jasmine.Spy;
  let pressures: number[];

  const bytes = (text: string) => new TextEncoder().encode(text).buffer;
  const drain = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 8));
    values = { [BATTERY]: '24', [MODEL]: '2' };
    pressures = [];
    send = undefined;
    stopped = jasmine.createSpy('stopNotification');
    scope.ble = {
      read: (
        _id: string,
        _service: string,
        characteristic: string,
        ok: (data: ArrayBuffer) => void,
        failed: (reason: string) => void,
      ) => {
        const value = values[characteristic.toLowerCase()];
        if (value === undefined) {
          failed('no answer');
        } else {
          ok(bytes(value));
        }
      },
      startNotification: (
        _id: string,
        _service: string,
        _characteristic: string,
        ok: (data: ArrayBuffer) => void,
      ) => (send = ok),
      stopNotification: stopped,
    };
  });

  afterEach(() => {
    delete scope.ble;
    jasmine.clock().uninstall();
  });

  function connect(data: PeripheralData): GeisingerPressure {
    const sensor = new GeisingerPressure(data);
    sensor.pressureChange.subscribe(({ actual }) => pressures.push(actual));
    return sensor;
  }

  it('takes the pressure it sends as text and drops what is no number', async () => {
    const sensor = connect(device(Property.READ, Property.NOTIFY));
    await drain();
    send?.(bytes('4.3'));
    jasmine.clock().tick(100);
    send?.(bytes('?'));
    send?.(bytes('9.0\0'));

    expect(pressures).toEqual([4.3, 9]);
    expect(sensor.battery()).toBe(24);
    sensor.disconnect();
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('reads the pressure again and again where it cannot be sent, until it is let go', async () => {
    values[PRESSURE] = '1.5';
    const sensor = new GeisingerPressure(device(Property.READ));
    await drain();
    expect(sensor.getPressure()).toBe(1.5);

    delete values[PRESSURE];
    jasmine.clock().tick(200);
    await drain();
    values[PRESSURE] = '8.9';
    jasmine.clock().tick(200);
    await drain();
    expect(sensor.getPressure()).toBe(8.9);

    sensor.disconnect();
    values[PRESSURE] = '2.0';
    jasmine.clock().tick(1000);
    await drain();
    expect(sensor.getPressure()).toBe(8.9);
    expect(send).toBeUndefined();
    await expectAsync(sensor.updateZero()).toBeResolved();
  });

  it('tells the two models apart', async () => {
    const measuring = device(Property.READ);
    expect(await GeisingerPressure.hasSensor(measuring)).toBeTrue();
    values[MODEL] = '1';
    expect(await GeisingerPressure.hasSensor(measuring)).toBeFalse();
    values[MODEL] = '?';
    await expectAsync(GeisingerPressure.hasSensor(measuring)).toBeRejected();
    delete values[MODEL];
    await expectAsync(GeisingerPressure.hasSensor(measuring)).toBeRejected();
    // Older firmware has neither characteristic.
    expect(await GeisingerPressure.hasSensor(device())).toBeFalse();
  });

  it('does not wait for ever for an answer', async () => {
    (scope.ble as { read: () => void }).read = () => undefined;
    const asked = GeisingerPressure.hasSensor(device(Property.READ));
    jasmine.clock().tick(5000);
    await expectAsync(asked).toBeRejected();
  });

  it('reads a charge of one digit as text', async () => {
    values[BATTERY] = '5';
    const thermometer = new GeisingerThermometer(device());
    expect(await thermometer.getBattery()).toBe(5);
  });
});

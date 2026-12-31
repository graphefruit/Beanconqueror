import {
  BluetoothTypes,
  deviceTypeOf,
  GrinderType,
  makeDevice,
  makeGrinderDevice,
  makePressureDevice,
  makeRefractometerDevice,
  makeTemperatureDevice,
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from '..';
import { FakeBle, settle } from '../../../test-utils/fake-ble';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { PeripheralData } from '../ble.types';

function named(name: string): PeripheralData {
  return {
    id: 'AA:BB',
    name,
    rssi: -50,
    advertising: new ArrayBuffer(0),
    // Without this one an Acaia scale refuses to be made.
    characteristics: [
      { service: '1820', characteristic: '2A80', properties: [] },
    ],
  };
}

/** A device without a name whose Android advert holds these bytes of its maker. */
function made(...bytes: number[]): PeripheralData {
  const advert = [bytes.length + 1, 0xff, ...bytes];
  return { ...named(''), advertising: new Uint8Array(advert).buffer };
}

interface Kind {
  readonly kind: BluetoothTypes;
  readonly types: Readonly<Record<string, string>>;
  /** Every type with what a device of it advertises. */
  readonly known: readonly (readonly [string, PeripheralData])[];
  readonly make: (type: never, data: PeripheralData) => object | null;
}

const KINDS: readonly Kind[] = [
  {
    kind: BluetoothTypes.SCALE,
    types: ScaleType,
    known: [
      [ScaleType.DECENT, named('Decent Scale')],
      [ScaleType.ESPRESSI, named('EspressiScale')],
      [ScaleType.LUNAR, named('LUNAR-0A1B2C')],
      [ScaleType.JIMMY, named('HIROIA JIMMY')],
      [ScaleType.FELICITA, named('FELICITA Arc')],
      [ScaleType.FUTULA, named('LFSmart Scale')],
      [ScaleType.EUREKAPRECISA, named('CFS-9002')],
      [ScaleType.SKALE, named('Skale2')],
      [ScaleType.SMARTCHEF, named('SmartChef')],
      [ScaleType.DIFLUIDMICROBALANCE, named('Microbalance')],
      [ScaleType.DIFLUIDMICROBALANCETI, named('Mb Ti')],
      [ScaleType.BLACKCOFFEE, named('BlackCoffee')],
      [ScaleType.DIYPYTHONCOFFEESCALE, named('mpy-coffee')],
      [ScaleType.DIYRUSTCOFFEESCALE, named('coffee-scale')],
      [ScaleType.BOKOOSCALE, named('BOOKOO_SC 1')],
      [ScaleType.TIMEMORESCALE, named('Timemore Scale')],
      [ScaleType.TIMEMORE_BASIC, named('Timemore Basic')],
      [ScaleType.TIMEMORE_DOT, named('DOT')],
      [ScaleType.VARIA_AKU, named('Varia AKU')],
      [ScaleType.WEIGHMYBRUSCALE, named('WeighMyBru')],
      [ScaleType.WEIGHMASTER, named('WeighMaster')],
    ],
    make: makeDevice,
  },
  {
    kind: BluetoothTypes.PRESSURE,
    types: PressureType,
    known: [
      [PressureType.POPSICLE, made(0xea, 0xf0, 1)],
      [PressureType.DIRECT, made(0x0c, 0x01, 1)],
      [PressureType.PRS, named('PRS')],
      [PressureType.BOKOOPRESSURE, named('BOOKOO_EM 1')],
      [PressureType.COFFEESENSOR, named('ESPROFILE')],
      [PressureType.GEISINGER, named('Geisinger Bruehthermometer')],
    ],
    make: makePressureDevice,
  },
  {
    kind: BluetoothTypes.TEMPERATURE,
    types: TemperatureType,
    known: [
      [TemperatureType.ETI, named('ThermaQ Blue')],
      [TemperatureType.BASICGRILL, named('BLE#0x12')],
      [TemperatureType.MEATER, named('MEATER')],
      [TemperatureType.COMBUSTION, made(0xc7, 0x09, 1)],
      [TemperatureType.ARGOS, named('ARGOS')],
      [TemperatureType.GEISINGER, named('Geisinger Bruehthermometer')],
      [TemperatureType.COFFEESENSOR, named('ESPROFILE')],
      [TemperatureType.EMBER, named('Ember Ceramic Mug')],
      [TemperatureType.INKBIRD_INT11IB, named('INKBIRD')],
      [TemperatureType.INKBIRD_INT11PB, named('INT-11P-B')],
      [TemperatureType.INKBIRD_IHT2PB, named('INK@IHT-2PB')],
      [TemperatureType.INKBIRD_IBBQ, named('iBBQ')],
      [TemperatureType.INKBIRD_TNT11B, named('BG-BT1W')],
    ],
    make: makeTemperatureDevice,
  },
  {
    kind: BluetoothTypes.TDS,
    types: RefractometerType,
    known: [[RefractometerType.R2, named('DiFluid R2')]],
    make: makeRefractometerDevice,
  },
  {
    kind: BluetoothTypes.GRINDER,
    types: GrinderType,
    known: [[GrinderType.BOOKOO_MOTTO, named('BOOKOO MT80 0A1B2C3D')]],
    make: makeGrinderDevice,
  },
];

describe('The Bluetooth devices the app knows', () => {
  for (const { kind, types, known } of KINDS) {
    it(`are found by what they advertise: every ${kind}`, () => {
      for (const [type, advert] of known) {
        expect<string>(deviceTypeOf(kind, advert)).toBe(type);
      }
      expect(known.map(([type]) => type).sort()).toEqual(
        Object.values(types).sort(),
      );
    });
  }

  itKnownWrong(
    'are found by the name their class lists: "Microbalance Ti" is the Ti',
    'the plain Microbalance is asked first and takes it',
    () => {
      expect(deviceTypeOf(BluetoothTypes.SCALE, named('Microbalance Ti'))).toBe(
        ScaleType.DIFLUIDMICROBALANCETI,
      );
    },
  );

  it('are found only among the kind searched for', () => {
    const scale = named('BOOKOO_SC 1');
    const sensor = named('BOOKOO_EM 1');

    expect(deviceTypeOf(BluetoothTypes.PRESSURE, scale)).toBeUndefined();
    expect(deviceTypeOf(BluetoothTypes.SCALE, sensor)).toBeUndefined();
    for (const other of [scale, sensor, named('BOOKOO MT80')]) {
      expect(deviceTypeOf(BluetoothTypes.GRINDER, other)).toBeUndefined();
    }
    const grinder = named('bookoo mt80 0a1b2c3d');
    for (const { kind } of KINDS) {
      expect(deviceTypeOf(kind, grinder)).toBe(
        kind === BluetoothTypes.GRINDER ? GrinderType.BOOKOO_MOTTO : undefined,
      );
    }
    // A machine is a preparation device.
    expect(deviceTypeOf(BluetoothTypes.MACHINE, scale)).toBeUndefined();
  });

  it('are found by the name an iPhone keeps in the advert', () => {
    const grinder: PeripheralData = {
      ...named(''),
      advertising: { kCBAdvDataLocalName: 'BOOKOO MT80 0A1B2C3D' },
    };

    expect(deviceTypeOf(BluetoothTypes.GRINDER, grinder)).toBe(
      GrinderType.BOOKOO_MOTTO,
    );
    expect(
      makeGrinderDevice(GrinderType.BOOKOO_MOTTO, grinder)?.device_name,
    ).toBe('BOOKOO MT80 0A1B2C3D');
  });

  it('are neither a device without a name nor an unknown one', () => {
    for (const { kind } of KINDS) {
      for (const name of ['', 'Headphones']) {
        expect(deviceTypeOf(kind, named(name)))
          .withContext(`${kind} "${name}"`)
          .toBeUndefined();
      }
    }
  });

  describe('once connected', () => {
    let ble: FakeBle;

    beforeEach(() => {
      jasmine.clock().install();
      ble = new FakeBle();
      ble.install();
      // Some thermometers ask for a value once connected.
      Object.assign((window as unknown as { ble: object }).ble, {
        read: () => undefined,
      });
    });

    afterEach(() => {
      ble.uninstall();
      jasmine.clock().uninstall();
    });

    for (const { kind, known, make } of KINDS) {
      it(`are of the class that found them: every ${kind}`, async () => {
        for (const [type, advert] of known) {
          const device = make(type as never, advert);
          await settle();

          const found = device?.constructor as unknown as {
            test(advert: PeripheralData): unknown;
          };
          expect(found?.test(advert)).withContext(type).toBeTruthy();
        }
      });

      it(`are null for a type the app does not know: ${kind}`, () => {
        expect(make('GONE' as never, named(''))).toBeNull();
      });
    }
  });
});

import { ArgosThermometer } from './argosThermometer';
import { BasicGrillThermometer } from './basicGrillThermometer';
import { BlackcoffeeScale } from './blackcoffeeScale';
import { LimitedPeripheralData, PeripheralData } from './ble.types';
import { BluetoothScale } from './bluetoothDevice';
import { BookooScale } from './bokooScale';
import { BookooMotto } from './bookooMotto';
import { BookooPressure } from './bookooPressure';
import { CoffeeSensorPressure } from './coffeeSensorPressure';
import { CoffeeSensorTemperature } from './coffeeSensorTemperature';
import { CombustionThermometer } from './combustionThermometer';
import { DecentScale } from './decentScale';
import { DifluidMicrobalance } from './difluidMicrobalance';
import { DifluidMicrobalanceTi } from './difluidMicrobalanceTi';
import { DiFluidR2Refractometer } from './difluidR2Refractometer';
import { DiyPythonCoffeeScale } from './diyPythonCoffeeScale';
import { DiyRustCoffeeScale } from './diyRustCoffeeScale';
import { EmberThermometer } from './emberThermometer';
import { EspressiScale } from './espressiScale';
import { ETITemperature } from './etiTemperature';
import { EurekaPrecisaScale } from './eurekaPrecisaScale';
import { FelicitaScale } from './felicitaScale';
import { FutulaScale } from './futulaScale';
import { GeisingerPressure } from './geisingerPressure';
import { GeisingerThermometer } from './geisingerThermometer';
import { GrinderDevice } from './grinderBluetoothDevice';
import { InkbirdIbbqThermometer } from './inkbirdIbbqThermometer';
import { InkbirdIht2pbThermometer } from './inkbirdIht2pbThermometer';
import { InkbirdInt11IBThermometer } from './inkbirdInt11IBThermometer';
import { InkbirdInt11PBThermometer } from './inkbirdInt11PBThermometer';
import { InkbirdTnt11BThermometer } from './inkbirdTnt11BThermometer';
import { JimmyScale } from './jimmyScale';
import { LunarScale } from './lunarScale';
import { MeaterThermometer } from './meaterThermometer';
import { PopsiclePressure } from './popsiclePressure';
import { PressureDevice } from './pressureBluetoothDevice';
import { PrsPressure } from './prsPressure';
import { RefractometerDevice } from './refractometerBluetoothDevice';
import { SkaleScale } from './skale';
import { SmartchefScale } from './smartchefScale';
import { TemperatureDevice } from './temperatureBluetoothDevice';
import { TimemoreBasicScale } from './timemoreBasicScale';
import { TimemoreDotScale } from './timemoreDotScale';
import { TimemoreScale } from './timemoreScale';
import { TransducerDirectPressure } from './transducerDirectPressure';
import {
  BluetoothTypes,
  GrinderType,
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from './types';
import { VariaAkuScale } from './variaAku';
import { WeighMasterScale } from './weighMasterScale';
import { WeighMyBruScale } from './weighMyBruScale';

export { BluetoothScale, SCALE_TIMER_COMMAND } from './bluetoothDevice';
export * from './common';
export {
  BluetoothTypes,
  GrinderType,
  MachineType,
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from './types';

/** The class of a device, which also knows whether an advertised one is its own. */
interface DeviceClass<T, D> {
  new (data: PeripheralData, type: T): D;
  test(device: LimitedPeripheralData): unknown;
}

/**
 * The devices of a kind, each with the type it is stored as. The search asks
 * them in this order and takes the first that knows the device: the name
 * "Microbalance Ti" fits two.
 */
type Devices<T, D> = readonly (readonly [T, DeviceClass<T, D>])[];

const SCALES: Devices<ScaleType, BluetoothScale> = [
  [ScaleType.DECENT, DecentScale],
  [ScaleType.ESPRESSI, EspressiScale],
  [ScaleType.LUNAR, LunarScale],
  [ScaleType.JIMMY, JimmyScale],
  [ScaleType.FELICITA, FelicitaScale],
  [ScaleType.FUTULA, FutulaScale],
  [ScaleType.EUREKAPRECISA, EurekaPrecisaScale],
  [ScaleType.SKALE, SkaleScale],
  [ScaleType.SMARTCHEF, SmartchefScale],
  [ScaleType.DIFLUIDMICROBALANCE, DifluidMicrobalance],
  [ScaleType.DIFLUIDMICROBALANCETI, DifluidMicrobalanceTi],
  [ScaleType.BLACKCOFFEE, BlackcoffeeScale],
  [ScaleType.DIYPYTHONCOFFEESCALE, DiyPythonCoffeeScale],
  [ScaleType.DIYRUSTCOFFEESCALE, DiyRustCoffeeScale],
  [ScaleType.BOKOOSCALE, BookooScale],
  [ScaleType.TIMEMORESCALE, TimemoreScale],
  [ScaleType.TIMEMORE_BASIC, TimemoreBasicScale],
  [ScaleType.TIMEMORE_DOT, TimemoreDotScale],
  [ScaleType.VARIA_AKU, VariaAkuScale],
  [ScaleType.WEIGHMYBRUSCALE, WeighMyBruScale],
  [ScaleType.WEIGHMASTER, WeighMasterScale],
];

const PRESSURE_DEVICES: Devices<PressureType, PressureDevice> = [
  [PressureType.POPSICLE, PopsiclePressure],
  [PressureType.DIRECT, TransducerDirectPressure],
  [PressureType.PRS, PrsPressure],
  [PressureType.BOKOOPRESSURE, BookooPressure],
  [PressureType.COFFEESENSOR, CoffeeSensorPressure],
  [PressureType.GEISINGER, GeisingerPressure],
];

const TEMPERATURE_DEVICES: Devices<TemperatureType, TemperatureDevice> = [
  [TemperatureType.ETI, ETITemperature],
  [TemperatureType.BASICGRILL, BasicGrillThermometer],
  [TemperatureType.MEATER, MeaterThermometer],
  [TemperatureType.COMBUSTION, CombustionThermometer],
  [TemperatureType.ARGOS, ArgosThermometer],
  [TemperatureType.GEISINGER, GeisingerThermometer],
  [TemperatureType.COFFEESENSOR, CoffeeSensorTemperature],
  [TemperatureType.EMBER, EmberThermometer],
  [TemperatureType.INKBIRD_INT11IB, InkbirdInt11IBThermometer],
  [TemperatureType.INKBIRD_INT11PB, InkbirdInt11PBThermometer],
  [TemperatureType.INKBIRD_IHT2PB, InkbirdIht2pbThermometer],
  [TemperatureType.INKBIRD_IBBQ, InkbirdIbbqThermometer],
  [TemperatureType.INKBIRD_TNT11B, InkbirdTnt11BThermometer],
];

const REFRACTOMETERS: Devices<RefractometerType, RefractometerDevice> = [
  [RefractometerType.R2, DiFluidR2Refractometer],
];

const GRINDERS: Devices<GrinderType, GrinderDevice> = [
  [GrinderType.BOOKOO_MOTTO, BookooMotto],
];

/**
 * A device that is a pressure sensor and a thermometer at once, over one
 * connection. Not the ESPROFILE, which sends both values in one characteristic.
 */
export function isSensorPair(type: string): boolean {
  return type === String(PressureType.GEISINGER);
}

function typeIn<T, D>(
  devices: Devices<T, D>,
  advertised: LimitedPeripheralData,
): T | undefined {
  return devices.find(([, device]) => device.test(advertised))?.[0];
}

function make<T, D>(
  devices: Devices<T, D>,
  type: T,
  data: PeripheralData,
): D | null {
  const found = devices.find(([of]) => of === type);
  return found ? new found[1](data, type) : null;
}

/**
 * The type of an advertised device when it is one of `kind`. Machines are
 * preparation devices and not among these.
 */
export function deviceTypeOf(
  kind: BluetoothTypes,
  advertised: LimitedPeripheralData,
):
  | ScaleType
  | PressureType
  | TemperatureType
  | RefractometerType
  | GrinderType
  | undefined {
  switch (kind) {
    case BluetoothTypes.SCALE:
      return typeIn(SCALES, advertised);
    case BluetoothTypes.PRESSURE:
      return typeIn(PRESSURE_DEVICES, advertised);
    case BluetoothTypes.TEMPERATURE:
      return typeIn(TEMPERATURE_DEVICES, advertised);
    case BluetoothTypes.TDS:
      return typeIn(REFRACTOMETERS, advertised);
    case BluetoothTypes.GRINDER:
      return typeIn(GRINDERS, advertised);
    default:
      return undefined;
  }
}

export function makeDevice(
  type: ScaleType,
  data: PeripheralData,
): BluetoothScale | null {
  return make(SCALES, type, data);
}

export function makePressureDevice(
  type: PressureType,
  data: PeripheralData,
): PressureDevice | null {
  return make(PRESSURE_DEVICES, type, data);
}

export function makeTemperatureDevice(
  type: TemperatureType,
  data: PeripheralData,
): TemperatureDevice | null {
  return make(TEMPERATURE_DEVICES, type, data);
}

export function makeRefractometerDevice(
  type: RefractometerType,
  data: PeripheralData,
): RefractometerDevice | null {
  return make(REFRACTOMETERS, type, data);
}

export function makeGrinderDevice(
  type: GrinderType,
  data: PeripheralData,
): GrinderDevice | null {
  return make(GRINDERS, type, data);
}

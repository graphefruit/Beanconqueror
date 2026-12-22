import { PeripheralData } from '../../classes/devices/ble.types';
import {
  PressureType,
  RefractometerType,
  TemperatureType,
} from '../../classes/devices/types';
import { FakeBleDevice } from '../../test-utils/fake-bluetooth';

type SensorCommand = 'ZERO' | 'ON' | 'OFF';

/** A kind of pressure sensor in its own bytes. */
interface PressureKind {
  readonly type: PressureType;
  readonly name: string;
  /** The bytes of each command it knows. */
  readonly commands: Readonly<Partial<Record<SensorCommand, string>>>;
  /** Asking for its values turns it on, and asking for no more turns it off. */
  readonly onWhileHeard?: boolean;
  /** The bytes of one reading. */
  readonly pressure: (bar: number) => number[] | ArrayBuffer;
}

const PSI_PER_BAR = 1 / 0.0689476;
/** What a sensor for the absolute pressure shows without any. */
const ATMOSPHERE_BAR = 0.98;
const inWord = (value: number) => {
  const whole = Math.round(value);
  return [(whole >> 8) & 0xff, whole & 0xff];
};

export const PRESSURE_SENSORS = {
  prs: {
    type: PressureType.PRS,
    name: 'PRS',
    commands: { ZERO: '00' },
    onWhileHeard: true,
    pressure: (bar) => inWord(bar * 1000),
  },
  popsicle: {
    type: PressureType.POPSICLE,
    name: 'Popsicle',
    commands: { ZERO: '00' },
    pressure: (bar) => new Float32Array([bar * PSI_PER_BAR]).buffer,
  },
  transducer: {
    type: PressureType.DIRECT,
    name: 'Transducer Direct',
    commands: { ZERO: '00' },
    pressure: (bar) => inWord(bar * PSI_PER_BAR * 10),
  },
  bookoo: {
    type: PressureType.BOKOOPRESSURE,
    name: 'bookoo_em',
    commands: { ON: '02 0C 01 00 00 00 0F', OFF: '02 0C 00 00 00 00 0E' },
    pressure: (bar) => [0, 0, 0, 0, ...inWord(bar * 100), 0, 0, 0, 0],
  },
  coffeeSensor: {
    type: PressureType.COFFEESENSOR,
    name: 'Esprofile',
    commands: {},
    pressure: (bar) => {
      const reading = new DataView(new ArrayBuffer(18));
      reading.setFloat32(8, bar + ATMOSPHERE_BAR, true);
      return reading.buffer;
    },
  },
} satisfies Record<string, PressureKind>;

const peripheral = (id: string, name: string): PeripheralData => ({
  id,
  name,
  characteristics: [],
  advertising: new ArrayBuffer(0),
  rssi: -50,
});

/**
 * A pressure sensor at the other end of the radio, read and commanded through
 * its real driver; see BleScale. Turned off, it reports nothing.
 */
export class BlePressureSensor extends FakeBleDevice {
  private bar = 0;
  private on: boolean;

  public constructor(
    private readonly kind: PressureKind = PRESSURE_SENSORS.prs,
  ) {
    super(peripheral('pressure', kind.name));
    this.on = !('ON' in kind.commands) && !kind.onWhileHeard;
  }

  public get type(): PressureType {
    return this.kind.type;
  }

  public put(bar: number): void {
    this.bar = bar;
  }

  /** One reading of the pressure now. */
  public report(): void {
    if (this.on) {
      this.send(this.kind.pressure(this.bar));
    }
  }

  /** Bytes it does not know stay as they are, so a test finds them. */
  protected override commandOf(bytes: string): string {
    const [command] = Object.entries(this.kind.commands).find(
      ([, words]) => words === bytes,
    ) ?? [bytes];
    return command;
  }

  protected override heard(on: boolean): void {
    if (this.kind.onWhileHeard) {
      this.note(on ? 'ON' : 'OFF');
    }
  }

  protected override note(command: string): void {
    super.note(command);
    if (command === 'ON' || command === 'OFF') {
      this.on = command === 'ON';
    }
  }
}

/** A thermometer at the other end of the radio, which the app only reads. */
export class BleThermometer extends FakeBleDevice {
  public readonly type = TemperatureType.ETI;
  private celsius = 20;

  public constructor() {
    super(peripheral('thermometer', 'ThermaQ Blue'));
  }

  public put(celsius: number): void {
    this.celsius = celsius;
  }

  /** One reading of the temperature now. */
  public report(): void {
    this.send(new Float32Array([this.celsius]).buffer);
  }

  protected override commandOf(bytes: string): string {
    return bytes;
  }
}

/** A refractometer at the other end of the radio; its commands stay in hex. */
export class BleRefractometer extends FakeBleDevice {
  public readonly type = RefractometerType.R2;

  public constructor() {
    super(peripheral('refractometer', 'R2 Extract'));
  }

  protected override commandOf(bytes: string): string {
    return bytes;
  }
}

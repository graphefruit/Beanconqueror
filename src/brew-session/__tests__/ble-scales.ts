import { checksum } from '../../classes/devices/acaia/protocol';
import { Characteristic } from '../../classes/devices/ble.types';
import { ScaleType } from '../../classes/devices/types';
import { FakeBleDevice } from '../../test-utils/fake-bluetooth';
import { Plate } from './recorded-devices';

type ScaleCommand = 'TARE' | 'START' | 'STOP' | 'RESET';
/** `timer` is the one button that starts and stops; `tare` also tares the scale itself. */
export type ScaleButton = 'start' | 'stop' | 'reset' | 'timer' | 'tare';

/** A kind of scale in its own bytes. */
interface ScaleKind {
  readonly type: ScaleType;
  /** As it advertises itself; some drivers tell the model by it. */
  readonly name: string;
  readonly characteristics?: readonly Pick<
    Characteristic,
    'service' | 'characteristic'
  >[];
  /** The bytes of each command it knows. */
  readonly commands: Readonly<Partial<Record<ScaleCommand, RegExp>>>;
  /** What sets it up or keeps it awake, which a brew does not ask for. */
  readonly besides?: RegExp;
  /** The bytes of one reading. */
  readonly weight: (grams: number) => number[];
  readonly buttons?: Readonly<Partial<Record<ScaleButton, number[]>>>;
}

/** A whole number in `count` bytes, the high one first. */
const bytesOf = (value: number, count: number) =>
  Array.from(
    { length: count },
    (_, i) => Math.floor(value / 256 ** (count - 1 - i)) & 0xff,
  );
const zeros = (count: number) => Array<number>(count).fill(0);
const tenths = (grams: number) => Math.round(grams * 10);

/** An event message of an Acaia scale. */
const acaiaEvent = (...item: number[]) => {
  const payload = [item.length + 1, ...item];
  return [0xef, 0xdd, 0x0c, ...payload, ...checksum(payload)];
};
/** The weight as an item of it: tenths of a gram, the low byte first. */
const acaiaWeight = (grams: number) => {
  const [high, low] = bytesOf(Math.abs(tenths(grams)), 2);
  return [low, high, 0, 0, 1, grams < 0 ? 2 : 0];
};
const NO_TIME = [0, 0, 0, 5];

const decentWeight = (grams: number) => [
  0x03,
  0xce,
  ...bytesOf(tenths(grams), 2),
  ...zeros(3),
];
/** The words a Decent and an Espressi share; a tare carries a count and its checksum. */
const DECENT_COMMANDS: ScaleKind['commands'] = {
  TARE: /^03 0F FD .. 00 01 ..$/,
  START: /^03 0B 03 00 00 00 0B$/,
  STOP: /^03 0B 00 00 00 00 08$/,
  RESET: /^03 0B 02 00 00 00 0A$/,
};
const DECENT_BUTTONS = { timer: [0x03, 0xaa, 0x02, 0x01, 0, 0, 0] };

/**
 * A DiFluid reports the start of its timer, also when the app has started it.
 * The app has a driver for each of the two models, which speak alike and know
 * no reset.
 */
const DIFLUID: Omit<ScaleKind, 'type' | 'name'> = {
  commands: {
    TARE: /^DF DF 03 02 01 01 C5$/,
    START: /^DF DF 03 02 01 00 C4$/,
    STOP: /^DF DF 03 01 01 00 C3$/,
  },
  besides: /^DF DF (01|03 05) /,
  weight: (grams) => [
    0xdf,
    0xdf,
    0x03,
    0x00,
    0x0d,
    ...bytesOf(tenths(grams), 4),
    ...zeros(10),
  ],
  buttons: { start: [0xdf, 0xdf, 0x03, 0x02, 0x01, 0x02, 0xc6] },
};

/** What an Acaia takes and tells on the open protocol; its timer needs a quarter of a second for each command. */
const ACAIA_OPEN: Omit<ScaleKind, 'name' | 'characteristics'> = {
  type: ScaleType.LUNAR,
  commands: {
    TARE: /^EF DD 04 00 00 00$/,
    // With a count and its checksum.
    START: /^EF DD 0D .. 00 .. 00$/,
    STOP: /^EF DD 0D .. 02 .. 02$/,
    RESET: /^EF DD 0D .. 01 .. 01$/,
  },
  besides: /^EF DD (06|0B|0C) /,
  weight: (grams) => acaiaEvent(5, ...acaiaWeight(grams)),
  buttons: {
    tare: acaiaEvent(8, 0),
    start: acaiaEvent(8, 8),
    stop: acaiaEvent(8, 10),
    reset: acaiaEvent(8, 9),
  },
};

export const SCALES = {
  /** A scale with a timer that takes each command once and reports no button. */
  eureka: {
    type: ScaleType.EUREKAPRECISA,
    name: 'CFS-9002',
    commands: {
      TARE: /^AA 02 31 31$/,
      START: /^AA 02 33 33$/,
      STOP: /^AA 02 34 34$/,
      RESET: /^AA 02 35 35$/,
    },
    weight: (grams) => {
      const [high, low] = bytesOf(Math.abs(tenths(grams)), 2);
      return [...zeros(6), grams < 0 ? 1 : 0, low, high, 0, 0];
    },
  },
  /** Can neither be tared nor has it a timer. */
  blackcoffee: {
    type: ScaleType.BLACKCOFFEE,
    name: 'Blackcoffee',
    commands: {},
    weight: (grams) => [
      ...zeros(2),
      grams < 0 ? 0x80 : 0,
      ...bytesOf(Math.abs(Math.round(grams * 1000)), 4),
      ...zeros(8),
    ],
  },
  /** Has one button for its timer, and gets every command twice. */
  decent: {
    type: ScaleType.DECENT,
    name: 'Decent Scale',
    commands: DECENT_COMMANDS,
    besides: /^03 0A /,
    weight: decentWeight,
    buttons: DECENT_BUTTONS,
  },
  /** As a Decent, whose words it speaks. */
  espressi: {
    type: ScaleType.ESPRESSI,
    name: 'EspressiScale',
    commands: DECENT_COMMANDS,
    weight: decentWeight,
    buttons: DECENT_BUTTONS,
  },
  /** Shows a tare later than others. The last byte of a command is the XOR of the three before it. */
  variaAku: {
    type: ScaleType.VARIA_AKU,
    name: 'Varia AKU',
    commands: {
      TARE: /^FA 82 01 01 82$/,
      START: /^FA 88 01 01 88$/,
      STOP: /^FA 89 01 01 89$/,
      // The app sends 89 as the last byte, see scale-commands.characterization.spec.ts.
      RESET: /^FA 8A 01 01 8A$/,
    },
    weight: (grams) => {
      const [top, high, low] = bytesOf(Math.abs(Math.round(grams * 100)), 3);
      return [0xfa, 0x01, 0x03, (grams < 0 ? 0x10 : 0) | top, high, low, 0];
    },
  },
  difluid: {
    type: ScaleType.DIFLUIDMICROBALANCE,
    name: 'Microbalance',
    ...DIFLUID,
  },
  difluidTi: {
    type: ScaleType.DIFLUIDMICROBALANCETI,
    name: 'Mb Ti',
    ...DIFLUID,
  },
  /** Reports each of its buttons, and takes a command only with its next reading. */
  lunar: {
    type: ScaleType.LUNAR,
    name: 'LUNAR-1A2B',
    characteristics: [{ service: '1820', characteristic: '2A80' }],
    commands: {
      TARE: /^EF DD 04 00 00 00$/,
      START: /^EF DD 0D 00 00 00 00$/,
      STOP: /^EF DD 0D 00 02 00 02$/,
      RESET: /^EF DD 0D 00 01 00 01$/,
    },
    besides: /^(EF DD (00|0B|0C) |00 01$)/,
    weight: (grams) => acaiaEvent(5, ...acaiaWeight(grams)),
    buttons: {
      tare: acaiaEvent(8, 0, 5, ...acaiaWeight(0)),
      start: acaiaEvent(8, 8, 5, ...acaiaWeight(0)),
      stop: acaiaEvent(8, 10, 7, ...NO_TIME, ...acaiaWeight(0)),
      reset: acaiaEvent(8, 9, 7, ...NO_TIME, ...acaiaWeight(0)),
    },
  },
  /** An Acaia that has always been on the open protocol, whatever connection mode is chosen. */
  pyxis: {
    ...ACAIA_OPEN,
    name: 'ACAIAS-P1A2B',
    characteristics: [
      {
        service: '0000FE40-CC7A-482A-984A-7F2ED5B3E58F',
        characteristic: '0000FE42-8E22-4541-9D4C-21EDAE82ED19',
      },
      {
        service: '0000FE40-CC7A-482A-984A-7F2ED5B3E58F',
        characteristic: '0000FE41-8E22-4541-9D4C-21EDAE82ED19',
      },
    ],
  },
  /** The scale of `lunar` as a new installation connects it: on the open protocol. */
  lunarOpen: {
    ...ACAIA_OPEN,
    name: 'LUNAR-1A2B',
    characteristics: [{ service: '1820', characteristic: '2A80' }],
  },
} satisfies Record<string, ScaleKind>;

/**
 * A scale at the other end of the radio: the app reads and commands it through
 * its real driver, so what a test sees here has gone through the bytes of this
 * kind. RecordedScale is the scale for tests that only need its readings.
 */
export class BleScale extends FakeBleDevice {
  /** It stays connected, but reports nothing. */
  public silent = false;
  private readonly plate: Plate;

  /** `tareTakes`: milliseconds in which it still reports what a tare takes off. */
  public constructor(
    private readonly kind: ScaleKind = SCALES.eureka,
    { id = 'scale', tareTakes = 0 } = {},
  ) {
    super({
      id,
      name: kind.name,
      characteristics: kind.characteristics as Characteristic[],
      advertising: new ArrayBuffer(0),
      rssi: -50,
    });
    this.plate = new Plate(tareTakes);
  }

  public get type(): ScaleType {
    return this.kind.type;
  }

  public put(what: Parameters<Plate['put']>[0]): void {
    this.plate.put(what);
  }

  /** One reading of what lies on it now. */
  public report(): void {
    if (!this.silent) {
      this.send(this.kind.weight(this.plate.shown().first));
    }
  }

  public pressButton(button: ScaleButton): void {
    if (button === 'tare') {
      this.plate.tare();
    }
    this.send(this.kind.buttons[button]);
  }

  /** Bytes it does not know stay as they are, so a test finds them. */
  protected override commandOf(bytes: string): string | undefined {
    if (this.kind.besides?.test(bytes)) {
      return undefined;
    }
    const [command] = Object.entries(this.kind.commands).find(([, words]) =>
      words.test(bytes),
    ) ?? [bytes];
    return command;
  }

  protected override note(command: string): void {
    super.note(command);
    if (command === 'TARE') {
      this.plate.tare();
    }
  }
}

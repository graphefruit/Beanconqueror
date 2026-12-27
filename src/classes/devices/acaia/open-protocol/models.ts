/**
 * The scale models and what differs between them (sections 2.1, 5.1, 5.5 and 7 of the
 * Acaia Open Protocol), plus the services and characteristics (section 2.2).
 */

/** A supported model. The values are the names used in the official test vectors. */
export enum ScaleModel {
  CINCO = 'cinco',
  COSMO = 'cosmo',
  LUNAR = 'lunar',
  ONYX = 'onyx',
  /** A scale of the Umbra family whose name does not give its model. Treated as Umbra. */
  OTHER = 'other',
  PEARL = 'pearl',
  /** Pearl or Lunar: the name does not say which. Treated as Pearl. */
  PEARL_OR_LUNAR = 'pearl_or_lunar',
  PEARL_S = 'pearl_s',
  PYXIS = 'pyxis',
  /** Pyxis2 / Pyxis Black, advertised as ACAIAS-P. */
  PYXIS_2 = 'pyxis_2',
  /** Umbra and Umbra Duo. */
  UMBRA = 'umbra',
}

/** Name prefixes in uppercase. The longest matching prefix wins (section 2.1). */
const NAME_PREFIXES: readonly (readonly [string, ScaleModel])[] = [
  ['CINCO', ScaleModel.CINCO],
  ['COSMO', ScaleModel.COSMO],
  ['LUNAR-', ScaleModel.LUNAR],
  ['ACAIAL', ScaleModel.LUNAR],
  ['ACAIAM-O', ScaleModel.ONYX],
  ['ACAIAS', ScaleModel.OTHER],
  ['PEARL', ScaleModel.PEARL],
  ['ACAIAP', ScaleModel.PEARL],
  ['INFOS', ScaleModel.PEARL_OR_LUNAR],
  ['PROCHBT', ScaleModel.PEARL_OR_LUNAR],
  ['PEARLS', ScaleModel.PEARL_S],
  ['PYXIS', ScaleModel.PYXIS],
  ['ACAIAS-P', ScaleModel.PYXIS_2],
  ['UMBRA', ScaleModel.UMBRA],
];

/** The only name prefix whose scales get the heartbeat command (section 5.1). */
const HEARTBEAT_NAME_PREFIX = 'PROCHBT';

const UMBRA_FAMILY: ReadonlySet<ScaleModel> = new Set([
  ScaleModel.COSMO,
  ScaleModel.OTHER,
  ScaleModel.PYXIS_2,
  ScaleModel.UMBRA,
]);

const STANDARD_STATUS_UNIT_OFFSET = 2;
const UMBRA_FAMILY_STATUS_UNIT_OFFSET = 4;

/** What the application needs to know about a scale from its advertised name. */
export interface ModelRules {
  readonly model: ScaleModel;
  /** Send the heartbeat every 2 s (section 5.1). Decided by the name, not the model. */
  readonly needsHeartbeat: boolean;
  /** The model has a timer, so the app may send timer commands (section 5.5). */
  readonly hasTimer: boolean;
  /** Length of the timer item in event messages: 4 with a state byte, else 3. */
  readonly timerItemLength: 3 | 4;
  /** Offset of the unit byte in status messages, or null when not reported (section 6.5). */
  readonly statusUnitOffset: number | null;
  /** Take weight decimals from the status unit, not the weight item (section 6.7). */
  readonly decimalsFromStatus: boolean;
  /** The model sends a timer message when its timer changes on the scale (section 6.8). */
  readonly sendsTimerMessages: boolean;
  /**
   * In the stopped state the timer ignores start: send reset, wait 250 ms, then start
   * (section 5.5). Specified for Onyx and Pyxis2.
   */
  readonly resetBeforeStart: boolean;
}

/** Identify a model from an advertised Bluetooth name, or null when it is not supported. */
export function modelForName(advertisedName: string): ScaleModel | null {
  if (typeof advertisedName !== 'string') {
    return null;
  }
  const match = longestPrefix(advertisedName);
  return match === null ? null : match[1];
}

/**
 * The rules for a scale, from its advertised name, or null when it is not supported. A
 * missing name (not a string) is not supported.
 */
export function rulesForName(advertisedName: string): ModelRules | null {
  if (typeof advertisedName !== 'string') {
    return null;
  }
  const match = longestPrefix(advertisedName);
  if (match === null) {
    return null;
  }
  const [prefix, model] = match;
  return {
    model,
    needsHeartbeat: prefix === HEARTBEAT_NAME_PREFIX,
    hasTimer: model !== ScaleModel.UMBRA && model !== ScaleModel.OTHER,
    timerItemLength: model === ScaleModel.ONYX ? 4 : 3,
    statusUnitOffset: statusUnitOffset(model),
    decimalsFromStatus:
      model === ScaleModel.CINCO || model === ScaleModel.PYXIS,
    sendsTimerMessages: model === ScaleModel.PYXIS_2,
    resetBeforeStart: model === ScaleModel.ONYX || model === ScaleModel.PYXIS_2,
  };
}

function statusUnitOffset(model: ScaleModel): number | null {
  if (model === ScaleModel.ONYX) {
    return null;
  }
  return UMBRA_FAMILY.has(model)
    ? UMBRA_FAMILY_STATUS_UNIT_OFFSET
    : STANDARD_STATUS_UNIT_OFFSET;
}

/**
 * The longest prefix that begins the name. Only the ASCII letters a to z are compared
 * without regard to case; every other character must match exactly. The name is not
 * trimmed, and no locale or Unicode case rules apply.
 */
function longestPrefix(name: string): readonly [string, ScaleModel] | null {
  const upper = asciiUpperCase(name);
  let best: readonly [string, ScaleModel] | null = null;
  for (const entry of NAME_PREFIXES) {
    if (
      upper.startsWith(entry[0]) &&
      (best === null || entry[0].length > best[0].length)
    ) {
      best = entry;
    }
  }
  return best;
}

function asciiUpperCase(text: string): string {
  return text.replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

/** A service a scale can offer, with its characteristics (section 2.2). */
export interface ScaleService {
  readonly service: string;
  /** Scale to application. */
  readonly notify: string;
  /** Application to scale. Always written without response. */
  readonly write: string;
}

/**
 * The three services, in no particular order. Discover the scale's services and use the
 * one it offers; do not choose it from the name. Match them with {@link sameUuid}.
 */
export const SCALE_SERVICES: readonly ScaleService[] = [
  { service: '1820', notify: '2A80', write: '2A80' },
  {
    service: '49535343-FE7D-4AE5-8FA9-9FAFD205E455',
    notify: '49535343-1E4D-4BD9-BA61-23C647249616',
    write: '49535343-8841-43F4-A8D4-ECBE34729BB3',
  },
  {
    service: '0000FE40-CC7A-482A-984A-7F2ED5B3E58F',
    notify: '0000FE42-8E22-4541-9D4C-21EDAE82ED19',
    write: '0000FE41-8E22-4541-9D4C-21EDAE82ED19',
  },
];

const BLUETOOTH_BASE_UUID_SUFFIX = '-0000-1000-8000-00805f9b34fb';
const SHORT_UUID = /^[0-9a-f]{4}$/;
const SHORT_UUID_32 = /^[0-9a-f]{8}$/;

/**
 * Whether two Bluetooth UUIDs are the same, whatever their case or form: `'1820'`,
 * `'00001820'` and `'00001820-0000-1000-8000-00805F9B34FB'` all match. Platforms report
 * UUIDs in different forms, so compare with this rather than `===`.
 */
export function sameUuid(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  return fullUuid(a) === fullUuid(b);
}

function fullUuid(uuid: string): string {
  const lower = uuid.toLowerCase();
  if (SHORT_UUID.test(lower)) {
    return `0000${lower}${BLUETOOTH_BASE_UUID_SUFFIX}`;
  }
  if (SHORT_UUID_32.test(lower)) {
    return `${lower}${BLUETOOTH_BASE_UUID_SUFFIX}`;
  }
  return lower;
}

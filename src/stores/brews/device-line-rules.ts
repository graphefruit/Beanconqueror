import { readingsOf } from '../../brew-session/rules/machine-capabilities';
import type { UnusedReason } from '../../brew-session/rules/measure-sources';
import type { AppText } from '../../interfaces/i18n/appText';
import {
  BesideDevice,
  BrewDevice,
  CellValue,
  DeviceFacts,
  hasPlace,
  isInReach,
  isLocked,
  Place,
  placesOf,
  silenceOf,
  Standing,
  standingOf,
  unusedReason,
  VALUE_OF,
} from './device-standing-rules';
import { againKey, DEVICE_ROLES, DeviceKey, DeviceWords } from './device-text';
import { liveValueName, longestText } from './live-view-rules';

/**
 * The devices of a brew in words: a place for each value and a row for each device; what
 * is wrong with whom says `device-warning-rules.ts`. The form, its sheet, the live view
 * and the barista mode ask here, so that none of them says something else.
 */

const STANDINGS: Readonly<Record<Standing, string>> = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  on: 'PREPARATION_MACHINE_STATE_ON',
  standby: 'PREPARATION_MACHINE_STATE_STANDBY',
  ignored: 'BREW_DEVICE.WEIGHT_IGNORED',
  notConnected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED',
  unreachable: 'PREPARATION_MACHINE_STATE_OFFLINE',
  none: 'BREW_DEVICE.NOT_SET_UP',
  searching: 'SCALE_SEARCH.SEARCHING',
  'not-found': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
  'bluetooth-off': 'SCALE_SEARCH.BLUETOOTH_OFF',
  permission: 'SCALE_SEARCH.NO_ACCESS',
};

function nameOf(
  device: BrewDevice,
  { machine, devices }: DeviceFacts,
  t: AppText,
): string {
  const known = device === 'machine' ? machine : devices[device];
  return known?.name ?? t(DEVICE_ROLES[device]);
}

function silenceText(device: BrewDevice, t: AppText): string {
  return t(
    device === 'scale'
      ? 'BREW_DEVICE.SENDS_NO_WEIGHT'
      : 'BREW_DEVICE.SENDS_NOTHING',
  );
}

/** How a device stands, in one word where there is no room for a reason. */
function stateOf(device: BrewDevice, facts: DeviceFacts, t: AppText): string {
  return silenceOf(device, facts) === undefined
    ? t(STANDINGS[standingOf(device, facts)])
    : silenceText(device, t);
}

/** The place of a value in the brew. */
export interface ReadingCell extends Place {
  /** Of the device: "Bookoo Themis", "connected". */
  readonly name: string;
  readonly state: string;
  /** Beside the name of the value, where that stands for the device: "ignored". */
  readonly note?: string;
  /** The longest number that comes there as a rule, "36.0": so much room it needs. */
  readonly longest: string;
  /** Nobody sends it now, so a dash stands there and never the last number. */
  readonly away: boolean;
}

/** A place for each value that the brew gets, and for each whose device is missed. */
export function readingCells(
  facts: DeviceFacts,
  { t, language }: DeviceWords,
): ReadingCell[] {
  return placesOf(facts).map(({ value, device }) => {
    const standing = standingOf(device, facts);
    return {
      value,
      device,
      name: nameOf(device, facts, t),
      state: stateOf(device, facts, t),
      ...(standing === 'ignored' && { note: t('LIVE.IGNORED') }),
      longest: longestText(value, facts.sources.kind, language),
      away:
        !isInReach(standing) ||
        silenceOf(device, facts) !== undefined ||
        facts.sources.away.includes(device),
    };
  });
}

/**
 * What tells the places apart: their devices, while there are two at most and each has
 * one of its own, else their values.
 */
export function cellsNamedBy(
  cells: readonly Pick<ReadingCell, 'name'>[],
): 'device' | 'value' {
  const names = new Set(cells.map(({ name }) => name));
  return cells.length > 2 || names.size < cells.length ? 'value' : 'device';
}

/** Who sends a value, "Bookoo Themis". */
export type SenderNames = Readonly<Partial<Record<CellValue, string>>>;

/** For a place that shows more values than those that a device sends, as the plate of a brew. */
export function sourceNames(
  cells: readonly Pick<ReadingCell, 'value' | 'name'>[],
): SenderNames {
  return Object.fromEntries(cells.map(({ value, name }) => [value, name]));
}

/** A device in the sheet. */
export interface DeviceLine {
  readonly device: BrewDevice;
  readonly name: string;
  /** "Scale", "connected". */
  readonly role: string;
  readonly state: string;
  /** Connected, and switched on where it tells that: a full dot, else a ring. */
  readonly isOn: boolean;
  /** The brew lacks what it would send. */
  readonly warn: boolean;
  /** "Battery 80%". */
  readonly battery?: string;
  /** What it measures, or why it does not count for this brew. */
  readonly reason?: string;
  /** What stands at its end, by the name in a BrewReading. */
  readonly reads?: 'onScale' | 'pressure' | 'temperature';
  readonly key?: DeviceKey;
}

/** A row for the machine and for each device that is set up, in the order of the devices page. */
export function deviceLines(
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceLine[] {
  const { machine, devices, otherScale } = facts;
  const beside = (device: BesideDevice): DeviceLine[] =>
    devices[device] ? [besideLine(device, facts, words)] : [];
  return [
    ...(machine ? [machineLine(facts, words)] : []),
    ...beside('scale'),
    ...(otherScale ? [otherScaleLine(otherScale, facts, words)] : []),
    ...beside('pressureSensor'),
    ...beside('thermometer'),
    ...(devices.refractometer ? [refractometerLine(facts, words)] : []),
  ];
}

/** What every row has; of one that is not in reach also the key to try again. */
function lineOf(
  device: BrewDevice,
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceLine {
  const { t } = words;
  const standing = standingOf(device, facts);
  const connected = isInReach(standing);
  const name = nameOf(device, facts, t);
  const battery =
    device === 'machine' ? undefined : facts.devices[device]?.battery;
  return {
    device,
    name,
    role: t(DEVICE_ROLES[device]),
    state: t(STANDINGS[standing]),
    isOn: connected && standing !== 'standby',
    warn: false,
    ...(connected &&
      battery !== undefined && {
        battery: t('DEVICES.STATE.BATTERY', { percent: battery }),
      }),
    ...(!connected &&
      standing !== 'searching' &&
      !isLocked(facts) && { key: againKey(name, words) }),
  };
}

/** By what a machine sends of the values that have a place. */
const MEASURES: Readonly<Record<string, string>> = {
  pressure: 'BREW_DEVICE.MEASURES.PRESSURE',
  'pressure temperature': 'BREW_DEVICE.MEASURES.PRESSURE_TEMPERATURE',
  'weight pressure': 'BREW_DEVICE.MEASURES.WEIGHT_PRESSURE',
};
const MACHINE_VALUES = ['weight', 'pressure', 'temperature'] as const;

function machineLine(facts: DeviceFacts, words: DeviceWords): DeviceLine {
  const standing = standingOf('machine', facts);
  const sent = readingsOf(facts.machine.type);
  const measures =
    MEASURES[MACHINE_VALUES.filter((value) => sent.includes(value)).join(' ')];
  const reason =
    unusedReason('machine', facts) === 'afterStart'
      ? 'BREW_DEVICE_UNUSED.FROM_NEXT_BREW'
      : measures;
  return {
    ...lineOf('machine', facts, words),
    warn: standing === 'unreachable',
    ...(isInReach(standing) && reason && { reason: words.t(reason) }),
  };
}

const UNUSED: Readonly<Record<UnusedReason, string>> = {
  machineMeasures: 'BREW_DEVICE_UNUSED.FROM_MACHINE',
  espressoOnly: 'BREW_DEVICE_UNUSED.ESPRESSO_ONLY',
  afterStart: 'BREW_DEVICE_UNUSED.FROM_NEXT_BREW',
  readAtStart: 'BREW_DEVICE_UNUSED.READ_AT_START',
  notBeside: 'BREW_DEVICE_UNUSED.NO_THERMOMETER',
};

function besideLine(
  device: BesideDevice,
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceLine {
  const line = lineOf(device, facts, words);
  const isSilent = silenceOf(device, facts) !== undefined;
  const isUsed = hasPlace(device, facts);
  const reason = besideReason(device, facts, words);
  const key =
    line.isOn && !isSilent ? readingKey(device, facts, words) : line.key;
  return {
    ...line,
    warn: isUsed && (isSilent || !line.isOn),
    ...(reason && { reason }),
    // Beans are weighed on a scale also where the machine weighs the brew.
    ...((device === 'scale' || isUsed) && {
      reads: device === 'scale' ? 'onScale' : VALUE_OF[device],
    }),
    ...(key && { key }),
  };
}

function besideReason(
  device: BesideDevice,
  facts: DeviceFacts,
  { t }: DeviceWords,
): string | undefined {
  if (silenceOf(device, facts) !== undefined) {
    return silenceText(device, t);
  }
  const unused = unusedReason(device, facts);
  if (unused) {
    const { label } = liveValueName(VALUE_OF[device], facts.sources);
    return t(UNUSED[unused], {
      value: t(label),
      machine: facts.machine?.name,
    });
  }
  return device === 'scale' && facts.sources.secondWeight === 'scale'
    ? t('BREW_DEVICE.WATER_AND_COFFEE')
    : undefined;
}

/** What can be done with what a device reads, as the brew session offers it. */
function readingKey(
  device: BesideDevice,
  facts: DeviceFacts,
  { t }: DeviceWords,
): DeviceKey | undefined {
  if (device === 'scale' && facts.offers.has('tare')) {
    return {
      press: 'tare',
      text: t('BREW_BAR.TARE'),
      said: t('BREW_BAR.TARE_NAME'),
    };
  }
  return device === 'pressureSensor' &&
    facts.offers.has('zeroPressure') &&
    !isLocked(facts)
    ? {
        press: 'zeroPressure',
        text: t('BREW_DEVICE.ZERO_PRESSURE'),
        said: t('A11Y.ZERO_PRESSURE'),
      }
    : undefined;
}

/** Only one of two scales is connected at a time, so nobody misses the other. */
function otherScaleLine(
  name: string,
  facts: DeviceFacts,
  { t }: DeviceWords,
): DeviceLine {
  return {
    device: 'scale',
    name,
    role: t(DEVICE_ROLES.scale),
    state: t(STANDINGS.notConnected),
    isOn: false,
    warn: false,
    ...(!isLocked(facts) && {
      key: {
        press: 'other',
        text: t('SCALE_ROLE.USE_OTHER_SCALE', { name }),
        said: t('SCALE_ROLE.USE_OTHER_A11Y', { name }),
      },
    }),
  };
}

function refractometerLine(facts: DeviceFacts, words: DeviceWords): DeviceLine {
  const line = lineOf('refractometer', facts, words);
  return {
    ...line,
    ...(line.isOn &&
      facts.readsTds && { reason: words.t('BREW_DEVICE.READS_TDS') }),
  };
}

/** A part of "Sanremo YOU on · Bookoo Themis connected". */
export interface DeviceStatus {
  readonly text: string;
  readonly warn: boolean;
}

/** Machine and scale in the head of the barista mode, which cannot do without them. */
export function deviceStatus(
  facts: DeviceFacts,
  { t }: DeviceWords,
): DeviceStatus[] {
  const textOf = (device: BrewDevice) =>
    t('BREW_DEVICE.NAME_AND_STATE', {
      name: nameOf(device, facts, t),
      state: stateOf(device, facts, t),
    });
  const machine = standingOf('machine', facts);
  const scale = standingOf('scale', facts);
  const isWeighing =
    isInReach(scale) && silenceOf('scale', facts) === undefined;
  return [
    ...(facts.machine
      ? [{ text: textOf('machine'), warn: machine === 'unreachable' }]
      : []),
    {
      text: scale === 'none' ? t('BREW_DEVICE.NO_SCALE') : textOf('scale'),
      warn: !isWeighing,
    },
  ];
}

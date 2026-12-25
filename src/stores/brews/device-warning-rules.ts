import type { SourceDevice } from '../../brew-session/rules/measure-sources';
import { listText } from '../core/list-text';
import { languageTag } from '../core/number-text';
import {
  DeviceFacts,
  FirstValue,
  isBrewing,
  isInReach,
  isLocked,
  needsWeight,
  Place,
  placesOf,
  silenceOf,
  standingOf,
  VALUE_OF,
  waitsForScale,
} from './device-standing-rules';
import {
  againKey,
  connectKey,
  DEVICE_ROLES,
  DeviceKey,
  DeviceWords,
} from './device-text';

/** Something about devices that the user has to know. */
export interface DeviceWarning {
  readonly devices: readonly SourceDevice[];
  readonly text: string;
  /** What it means for the brew, or what helps. */
  readonly more?: string;
  /**
   * What the app does not do because of it, in the fewest words: for a place with room for one
   * line. Left out where the brew goes on as it should.
   */
  readonly lacks?: string;
  readonly key?: DeviceKey;
}

/** What does not happen, as a sentence and in short. */
interface Lack {
  readonly text: string;
  readonly short: string;
}

function warningOf(
  devices: readonly SourceDevice[],
  text: string,
  more: readonly (string | undefined)[],
  { lack, key }: { readonly lack?: Lack; readonly key?: DeviceKey } = {},
): DeviceWarning {
  const sentences = [lack?.text, ...more]
    .filter((sentence) => !!sentence)
    .join(' ');
  return {
    devices,
    text,
    ...(sentences && { more: sentences }),
    ...(lack && { lacks: lack.short }),
    ...(key && { key }),
  };
}

/** What does not happen without a scale, or while it sends no weight. */
const WITHOUT = {
  scale: {
    start: 'BREW_DEVICE.NO_SCALE_NO_START',
    machine: 'BREW_DEVICE.NO_SCALE_NO_STOP',
    webhook: 'BREW_DEVICE.NO_SCALE_NO_WEBHOOK',
  },
  weight: {
    start: 'BREW_DEVICE.NO_WEIGHT_NO_START',
    machine: 'BREW_DEVICE.NO_WEIGHT_NO_STOP',
    webhook: 'BREW_DEVICE.NO_WEIGHT_NO_WEBHOOK',
  },
} as const;
const WITHOUT_IN_SHORT = {
  scale: { start: 'BREW_DEVICE.LACKS.START', stop: 'BREW_DEVICE.LACKS.STOP' },
  weight: {
    start: 'BREW_DEVICE.LACKS.START_BY_WEIGHT',
    stop: 'BREW_DEVICE.LACKS.STOP_BY_WEIGHT',
  },
} as const;

/** Undefined where the brew does without a weight. */
function lackOf(
  what: keyof typeof WITHOUT,
  facts: DeviceFacts,
  { t }: DeviceWords,
): Lack | undefined {
  if (!needsWeight(facts)) {
    return undefined;
  }
  const isStart = waitsForScale(facts);
  const lacks = isStart ? 'start' : (facts.stopsAt?.by ?? 'machine');
  return {
    text: t(WITHOUT[what][lacks]),
    short: t(WITHOUT_IN_SHORT[what][isStart ? 'start' : 'stop']),
  };
}

/**
 * What is wrong with the devices of a brew, with the key that helps. In the shot that is
 * what has just gone and what it means, as nothing can be done about it there.
 */
export function deviceWarnings(
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceWarning[] {
  const places = placesOf(facts);
  const devices = [...new Set(places.map(({ device }) => device))];
  const gone = devices.filter(
    (device) => !isInReach(standingOf(device, facts)),
  );
  const isUnset = gone.includes('scale') && !facts.devices.scale;
  const known = isUnset ? gone.filter((device) => device !== 'scale') : gone;
  return [
    ...devices.flatMap((device) => silenceWarning(device, facts, words)),
    ...(isUnset ? [unsetScaleWarning(facts, words)] : []),
    ...(isBrewing(facts)
      ? lostWarnings(known, places, facts, words)
      : missedWarnings(known, places, facts, words)),
  ];
}

/** The first sentence says what is wrong, the others what helps. */
function silenceWarning(
  device: SourceDevice,
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceWarning[] {
  const hint = silenceOf(device, facts);
  if (hint === undefined) {
    return [];
  }
  const [text, ...help] = sentencesOf(words.t(hint), words.language);
  const lack = device === 'scale' ? lackOf('weight', facts, words) : undefined;
  return [warningOf([device], text, help, { lack })];
}

function sentencesOf(text: string, language: string): string[] {
  const sentences = new Intl.Segmenter(languageTag(language), {
    granularity: 'sentence',
  }).segment(text);
  return [...sentences].map(({ segment }) => segment.trim());
}

function unsetScaleWarning(
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceWarning {
  const { t } = words;
  return warningOf(['scale'], t('PROFILE_HUB.NO_SCALE'), [], {
    lack: lackOf('scale', facts, words),
    key: isLocked(facts) ? undefined : connectKey(t(DEVICE_ROLES.scale), words),
  });
}

/**
 * Before the shot and after it: one sentence for all that is not connected, with one key
 * that tries them again. The machine has its own line in the form.
 */
function missedWarnings(
  gone: readonly SourceDevice[],
  places: readonly Place[],
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceWarning[] {
  const devices = gone.filter((device) => device !== 'machine');
  const isSearched = isOnlySearched(devices, facts);
  const [lack, help] = devices.includes('scale')
    ? [lackOf('scale', facts, words), searchHelp(facts, words)]
    : [];
  // Its only place says already that it is looked for.
  const isSaid = isSearched && places.length === 1 && !lack;
  if (devices.length === 0 || isSaid) {
    return [];
  }
  const roles = devices.map((device) => words.t(DEVICE_ROLES[device]));
  const key = againKey(listText(roles, words.language), words);
  return [
    warningOf(devices, goneText(devices, facts, words), [help], {
      lack,
      key: isSearched || isLocked(facts) ? undefined : key,
    }),
  ];
}

function isOnlySearched(
  devices: readonly SourceDevice[],
  facts: DeviceFacts,
): boolean {
  return (
    devices.join() === 'scale' && standingOf('scale', facts) === 'searching'
  );
}

/** In the shot the scale has a place of its own, so it is spoken of apart. */
function lostWarnings(
  gone: readonly SourceDevice[],
  places: readonly Place[],
  facts: DeviceFacts,
  words: DeviceWords,
): DeviceWarning[] {
  return [['scale'], ['pressureSensor', 'thermometer'], ['machine']]
    .map((group) => gone.filter((device) => group.includes(device)))
    .filter((devices) => devices.length > 0)
    .map((devices) => {
      const text = goneText(devices, facts, words);
      if (!devices.includes('scale')) {
        const lost = places.filter(({ device }) => devices.includes(device));
        return warningOf(devices, text, [missingText(lost, words)]);
      }
      const lack = lackOf('scale', facts, words);
      const goesOn = words.t('BREW_DEVICE.CLOCK_RUNS_ON');
      return warningOf(devices, text, lack ? [] : [goesOn], { lack });
    });
}

/** By the values that the curve lacks: a sentence for each, and one for some pairs. */
const MISSING: Readonly<Record<string, string> & Record<FirstValue, string>> = {
  weight: 'BREW_DEVICE.MISSING.WEIGHT',
  pressure: 'BREW_DEVICE.MISSING.PRESSURE',
  temperature: 'BREW_DEVICE.MISSING.TEMPERATURE',
  'weight pressure': 'BREW_DEVICE.MISSING.WEIGHT_PRESSURE',
  'pressure temperature': 'BREW_DEVICE.MISSING.PRESSURE_TEMPERATURE',
};

/**
 * What stands beside a machine can measure any of its values in its place, so any of them
 * can be missing together.
 */
function missingText(places: readonly Place[], { t }: DeviceWords): string {
  const values = Object.values(VALUE_OF).filter((value) =>
    places.some((place) => place.value === value),
  );
  const shared = MISSING[values.join(' ')];
  const sentences = shared ? [shared] : values.map((value) => MISSING[value]);
  return sentences.map((sentence) => t(sentence)).join(' ');
}

/** By the devices that are gone, in the order of their values. */
const GONE: Readonly<Record<string, string>> = {
  machine: 'BREW_DEVICE.GONE.MACHINE',
  scale: 'BREW_DEVICE.GONE.SCALE',
  pressureSensor: 'BREW_DEVICE.GONE.PRESSURE',
  thermometer: 'BREW_DEVICE.GONE.TEMPERATURE',
  'scale pressureSensor': 'BREW_DEVICE.GONE.SCALE_PRESSURE',
  'scale thermometer': 'BREW_DEVICE.GONE.SCALE_TEMPERATURE',
  'pressureSensor thermometer': 'BREW_DEVICE.GONE.PRESSURE_TEMPERATURE',
  'scale pressureSensor thermometer': 'BREW_DEVICE.GONE.ALL',
};

/** "Scale not connected"; with two scales set up, how the search for it stands. */
function goneText(
  devices: readonly SourceDevice[],
  facts: DeviceFacts,
  { t }: DeviceWords,
): string {
  if (isOnlySearched(devices, facts)) {
    return t('BREW_DEVICE.SCALE_SEARCHING');
  }
  if (
    devices.join() === 'scale' &&
    standingOf('scale', facts) !== 'notConnected'
  ) {
    return t('BREW_DEVICE.SCALE_NOT_FOUND');
  }
  return t(GONE[devices.join(' ')], { machine: facts.machine?.name });
}

/** Why the scale could not be looked for, with what helps. */
function searchHelp(
  facts: DeviceFacts,
  { t }: DeviceWords,
): string | undefined {
  switch (standingOf('scale', facts)) {
    case 'bluetooth-off':
      return t('BLUETOOTH_DEVICE_CHOOSER.PROBLEM.BLUETOOTH_OFF');
    case 'permission':
      return t('BLUETOOTH_DEVICE_CHOOSER.PROBLEM.PERMISSION', {
        name: facts.devices.scale?.name,
      });
    default:
      return undefined;
  }
}

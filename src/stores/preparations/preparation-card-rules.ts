import moment from 'moment';

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { EquipmentUsage, lastUseOf } from '../brews/brew-usage-rules';
import { ListPicture, listPicture } from '../core/list-picture';
import { DeepReadonly } from '../core/read-only';
import { lastUsedText } from '../mills/mill-card-rules';
import { MachinePower, switchesMachinePower } from './preparation-device-rules';
import { styleKey } from './preparation-list-rules';
import { preparationPicture } from './preparation-rules';
import { styleOf } from './preparation-type-rules';

/** A machine as its card names it: "on", "standby" or "not reachable". */
export type MachineState = 'on' | 'standby' | 'offline';

/** The word for what the menu learned of a machine; none while it asks. */
export function machineState(power: MachinePower): MachineState | undefined {
  switch (power) {
    case 'on':
      return 'on';
    case 'off':
      return 'standby';
    case 'offline':
      return 'offline';
    default:
      return undefined;
  }
}

/** What the card of a method shows, before it is translated. */
export interface PreparationCardFacts {
  /** Its photo, else the picture of its type. */
  readonly picture: ListPicture;
  /** Translation key of the style: pour-over, immersion, espresso, pot & machine. */
  readonly styleKey: string;
  /** The connected machine, named instead of the style. */
  readonly machine: PreparationDeviceType | undefined;
  /** Only for a machine that can be switched (Sanremo YOU, Xenia). */
  readonly machineState: MachineState | undefined;
  readonly brews: number;
  /** Unix seconds of the last brew, -1 for one without a time; undefined without brews. */
  readonly lastAt: number | undefined;
  readonly archived: boolean;
  /** The current tools, in stored order. */
  readonly tools: readonly string[];
}

/**
 * The facts of the card of `preparation`; `power` is what the app learned of
 * its machine. The style is the one stored, which the user may have chosen.
 */
export function preparationCardFacts(
  preparation: DeepReadonly<IPreparation>,
  usage: EquipmentUsage | undefined,
  power: MachinePower,
): PreparationCardFacts {
  const device = preparation.connectedPreparationDevice;
  const machine =
    device?.type && device.type !== PreparationDeviceType.NONE
      ? device.type
      : undefined;
  return {
    picture: listPicture(preparationPicture(preparation.type), preparation),
    styleKey: styleKey(styleOf(preparation)),
    machine,
    machineState: switchesMachinePower(device)
      ? machineState(power)
      : undefined,
    brews: usage?.brews ?? 0,
    lastAt: lastUseOf(usage),
    archived: preparation.finished,
    tools: preparation.tools
      .filter((tool) => !tool.archived)
      .map((tool) => tool.name),
  };
}

/** The date of a last use in this year and in another one. */
export interface DateFormats {
  readonly date: string;
  readonly withYear: string;
}

/** The format of the day of unix seconds `at`: with the year only outside the year of `now`. */
export function formatOfYear(
  at: number | undefined,
  formats: DateFormats,
  now: moment.Moment,
): string {
  return at !== undefined && moment.unix(at).isSame(now, 'year')
    ? formats.date
    : formats.withYear;
}

/** Today and yesterday as words within the sentence "412 brews · today". */
const SENTENCE_WORDS: Readonly<Record<string, string>> = {
  TODAY: 'PREPARATION_LIST_TODAY',
  YESTERDAY: 'PREPARATION_LIST_YESTERDAY',
};

/**
 * When a method was used last: "today", "yesterday", else the date of unix
 * seconds `at`, with the year only outside the year of `now`; undefined
 * without a brew or for one without a time.
 */
export function preparationLastUsed(
  at: number | undefined,
  t: (key: string) => string,
  formats: DateFormats,
  now: moment.Moment = moment(),
): string | undefined {
  return lastUsedText(
    at,
    formatOfYear(at, formats, now),
    (key) => t(SENTENCE_WORDS[key] ?? key),
    now,
  );
}

/**
 * The date formats of `preparationLastUsed` with the month written out, as a
 * screen reader says it: "Dec 3" is shown, "December 3" said (V5 T10).
 */
export function spokenFormats(formats: DateFormats): DateFormats {
  const full = (format: string) => format.replace(/M{3,4}/g, 'MMMM');
  return { date: full(formats.date), withYear: full(formats.withYear) };
}

/**
 * The name a screen reader says for the parts of a card, one stop per card:
 * the parts joined with commas, a middle dot spoken as a comma, empty parts
 * left out.
 */
export function spokenName(parts: readonly (string | undefined)[]): string {
  return parts
    .flatMap((part) => (part ?? '').split('·'))
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .join(', ');
}

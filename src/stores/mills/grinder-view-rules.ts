import { GrinderType } from '../../classes/devices/types';
import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { BrewOrderField } from '../brews/brew-field-order-rules';
import { brewFieldListed, switchedOn } from '../brews/brew-field-summary-rules';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { grindScaleOf } from './grind-scale';
import { GrinderStanding, storedGrinder } from './grinder-link-rules';
import { hasAdjustableFeed } from './mill-rules';

/**
 * What the wizard and the page of a Bluetooth grinder say about it, as keys
 * and as pure functions of store data.
 */

type Mill = DeepReadonly<IMill>;

/** The entry of the list of models that a kind of Bluetooth grinder is. */
export const MODEL_OF_GRINDER: Readonly<Record<GrinderType, string>> = {
  [GrinderType.BOOKOO_MOTTO]: 'bookoo-motto-80',
};

/** Connecting asks for the kind of grinder first unless the model of `mill` tells it. */
export type GrinderWizardStep = 'type' | 'connect' | 'done';

/** Whether the model of `mill` is a grinder that the app can connect. */
export function hasGrinderModel(mill: Pick<Mill, 'model'>): boolean {
  return Object.values(MODEL_OF_GRINDER).some((model) => model === mill.model);
}

export function grinderWizardSteps(
  mill: Pick<Mill, 'model'> | undefined,
): readonly GrinderWizardStep[] {
  return mill && !hasGrinderModel(mill)
    ? ['type', 'connect', 'done']
    : ['connect', 'done'];
}

export type GrinderAction =
  | MILL_ACTION.CONNECT_GRINDER
  | MILL_ACTION.RECONNECT_GRINDER
  | MILL_ACTION.GRINDER_SETTINGS;

const GRINDER_ACTIONS: readonly unknown[] = [
  MILL_ACTION.CONNECT_GRINDER,
  MILL_ACTION.RECONNECT_GRINDER,
  MILL_ACTION.GRINDER_SETTINGS,
] satisfies readonly GrinderAction[];

export function isGrinderAction(role: unknown): role is GrinderAction {
  return GRINDER_ACTIONS.includes(role);
}

/** What a mill shows of its Bluetooth grinder, and where it leads from there. */
export interface GrinderOffer {
  /** Head and card say how it stands. */
  readonly isTold: boolean;
  /** The key in the head and on the open card. */
  readonly key?: Exclude<GrinderAction, MILL_ACTION.GRINDER_SETTINGS>;
  /** The entries of the sheet "More actions". */
  readonly menu: readonly GrinderAction[];
  /** The row in the section "Connection" of the detail. */
  readonly row?: 'device' | 'archived' | 'connect';
}

/**
 * A mill whose model cannot be connected offers nothing, unless a grinder is stored
 * with it. One without a model may be such a grinder, which only its quiet row and its
 * sheet say. An archived one is not connected, its settings stay within reach.
 */
export function grinderOffer(
  mill: Pick<Mill, 'model' | 'connectedMillDevice' | 'finished'>,
  standing: GrinderStanding,
): GrinderOffer {
  const { CONNECT_GRINDER, RECONNECT_GRINDER, GRINDER_SETTINGS } = MILL_ACTION;
  if (storedGrinder(mill)) {
    if (isArchived(mill)) {
      return { isTold: false, menu: [GRINDER_SETTINGS], row: 'archived' };
    }
    return standing === 'connected'
      ? { isTold: true, menu: [GRINDER_SETTINGS], row: 'device' }
      : {
          isTold: true,
          key: RECONNECT_GRINDER,
          menu: [RECONNECT_GRINDER, GRINDER_SETTINGS],
          row: 'device',
        };
  }
  if (isArchived(mill)) {
    return { isTold: false, menu: [] };
  }
  if (hasGrinderModel(mill)) {
    return { isTold: true, key: CONNECT_GRINDER, menu: [CONNECT_GRINDER] };
  }
  return mill.model
    ? { isTold: false, menu: [] }
    : { isTold: false, menu: [CONNECT_GRINDER], row: 'connect' };
}

/** The fields of the template for new brews, as they are stored. */
type Template = Readonly<
  Partial<Record<'grind_size' | 'mill_speed' | 'mill_feed', unknown>>
>;

export interface SyncNotes {
  readonly grind: string;
  readonly speed: string;
  readonly feed: string;
}

const SCALE_NOT_MICRON = 'GRINDER.SCALE_NOT_MICRON';
const OFF_AT_MILL = 'GRINDER.OFF_AT_MILL';
const OFF_IN_TEMPLATE = 'GRINDER.OFF_IN_TEMPLATE';

/** Where a value that takes no part can be made to: a field of the form, or the template. */
export type NoteTarget = 'scale' | 'speed' | 'feed' | 'template';

const TEMPLATE_FIELD: Readonly<Record<keyof SyncNotes, BrewOrderField>> = {
  grind: 'grind_size',
  speed: 'mill_speed',
  feed: 'mill_feed',
};

/** Undefined for a note that leaves nothing to do, or nothing that can be done yet. */
export function noteTarget(
  field: keyof SyncNotes,
  note: string,
): NoteTarget | undefined {
  if (note === OFF_IN_TEMPLATE) {
    return brewFieldListed({ manage_parameters: {} }, TEMPLATE_FIELD[field])
      ? 'template'
      : undefined;
  }
  if (note !== OFF_AT_MILL && note !== SCALE_NOT_MICRON) {
    return undefined;
  }
  return field === 'grind' ? 'scale' : field;
}

/** What becomes of each value between the brews and the grinder of `mill`. */
export function syncNotes(mill: Mill, template: Template): SyncNotes {
  const sent = (isAdjustable: boolean, field: keyof Template): string => {
    if (!isAdjustable) {
      return OFF_AT_MILL;
    }
    return switchedOn(template, field) ? 'GRINDER.GOES_THERE' : OFF_IN_TEMPLATE;
  };
  return {
    grind: !hasMicronScale(mill)
      ? SCALE_NOT_MICRON
      : switchedOn(template, 'grind_size')
        ? 'GRINDER.GRIND_BY_HAND'
        : OFF_IN_TEMPLATE,
    speed: sent(mill.has_adjustable_speed === true, 'mill_speed'),
    feed: sent(hasAdjustableFeed(mill), 'mill_feed'),
  };
}

/** The grind size is compared only in the scale that the grinder tells it in. */
export function hasMicronScale(mill: Mill): boolean {
  return grindScaleOf(mill).kind === 'micron';
}

/**
 * That speed and bean feed only go to the grinder while it is on N, for those
 * that `mill` has; undefined where it has neither. `takesValues` is what the connected
 * grinder tells: false while a preset is chosen on it.
 */
export function neutralNote(
  mill: Mill,
  takesValues: boolean | undefined,
): { readonly key: string; readonly isWaiting: boolean } | undefined {
  const isWaiting = takesValues === false;
  const speed = mill.has_adjustable_speed === true;
  const feed = hasAdjustableFeed(mill);
  if (!speed && !feed) {
    return undefined;
  }
  const keyOf = (): string => {
    if (speed && feed) {
      return isWaiting
        ? 'GRINDER_SYNC.WAITS_FOR_N_BOTH'
        : 'GRINDER.ONLY_ON_N_BOTH';
    }
    if (speed) {
      return isWaiting
        ? 'GRINDER_SYNC.WAITS_FOR_N_SPEED'
        : 'GRINDER.ONLY_ON_N_SPEED';
    }
    return isWaiting
      ? 'GRINDER_SYNC.WAITS_FOR_N_FEED'
      : 'GRINDER.ONLY_ON_N_FEED';
  };
  return { key: keyOf(), isWaiting };
}

/** How a grinder stands, in a word and as it is announced; what blocks the search the phone words. */
export const STANDING_TEXTS: Readonly<
  Record<
    Exclude<GrinderStanding, 'bluetooth-off' | 'permission'>,
    { readonly word: string; readonly said: string }
  >
> = {
  never: {
    word: 'GRINDER.NEVER_CONNECTED',
    said: 'GRINDER.CONNECTION_PAGE_NOW_DISCONNECTED_SCREEN_READER',
  },
  away: {
    word: 'GRINDER.AWAY',
    said: 'GRINDER.CONNECTION_PAGE_NOW_DISCONNECTED_SCREEN_READER',
  },
  searching: {
    word: 'GRINDER.SEARCHING',
    said: 'GRINDER.CONNECTION_PAGE_NOW_SEARCHING_SCREEN_READER',
  },
  connected: {
    word: 'GRINDER.CONNECTED',
    said: 'GRINDER.CONNECTION_PAGE_NOW_CONNECTED_SCREEN_READER',
  },
  unreachable: {
    word: 'PREPARATION_MACHINE_STATE_OFFLINE',
    said: 'GRINDER.CONNECTION_PAGE_NOW_UNREACHABLE_SCREEN_READER',
  },
};

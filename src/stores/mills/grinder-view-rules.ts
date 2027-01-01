import { GrinderType } from '../../classes/devices/types';
import { IMill } from '../../interfaces/mill/iMill';
import { switchedOn } from '../brews/brew-field-summary-rules';
import { DeepReadonly } from '../core/read-only';
import { grindScaleOf } from './grind-scale';
import { GrinderStanding } from './grinder-link-rules';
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

/** The fields of the template for new brews, as they are stored. */
type Template = Readonly<
  Partial<Record<'grind_size' | 'mill_speed' | 'mill_feed', unknown>>
>;

export interface SyncNotes {
  readonly grind: string;
  readonly speed: string;
  readonly feed: string;
}

const OFF_AT_MILL = 'GRINDER.OFF_AT_MILL';
const OFF_IN_TEMPLATE = 'GRINDER.OFF_IN_TEMPLATE';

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
      ? 'GRINDER.SCALE_NOT_MICRON'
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

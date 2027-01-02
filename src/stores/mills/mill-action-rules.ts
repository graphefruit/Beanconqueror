import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { ActionEntry } from '../core/action-entry';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';
import { GrinderAction, GrinderOffer } from './grinder-view-rules';

const EDIT: ActionEntry<MILL_ACTION> = {
  role: MILL_ACTION.EDIT,
  translationKey: 'EDIT',
  icon: 'create-outline',
};

const DETAIL: ActionEntry<MILL_ACTION> = {
  role: MILL_ACTION.DETAIL,
  translationKey: 'DETAIL_ALL',
  icon: 'list-outline',
};

/** What the menu of a grinder depends on besides the grinder. */
export interface MillMenuContext {
  readonly brews: number;
  /** Other burrs can be installed: there are two active ones. */
  readonly changeBurrs?: boolean;
  /** Merging is offered: the grinder is current, and another one is. */
  readonly merge?: boolean;
  /** Burrs can be split off, or the archived grinder was merged. */
  readonly split?: boolean;
  /** The archived grinder was merged; it comes back by splitting only. */
  readonly merged?: boolean;
  /** What its Bluetooth grinder adds. */
  readonly grinder?: readonly GrinderAction[];
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

function shown(entries: readonly [ActionEntry<MILL_ACTION>, boolean][]) {
  return entries.filter(([, show]) => show).map(([entry]) => entry);
}

const A = MILL_ACTION;
const CHANGE_BURRS: ActionEntry<MILL_ACTION> = {
  role: A.CHANGE_BURRS,
  translationKey: 'MILL_BURR_CHANGE',
  icon: 'swap-horizontal-outline',
};
const SPLIT: ActionEntry<MILL_ACTION> = {
  role: A.SPLIT,
  translationKey: 'MILL_SPLIT',
  icon: 'git-branch-outline',
};
const MERGE: ActionEntry<MILL_ACTION> = {
  role: A.MERGE,
  translationKey: 'MILL_MERGE',
  icon: 'git-merge-outline',
};
const ARCHIVE: ActionEntry<MILL_ACTION> = {
  role: A.ARCHIVE,
  translationKey: 'ARCHIVE',
  icon: 'archive-outline',
};
const UNARCHIVE: ActionEntry<MILL_ACTION> = {
  role: A.UNARCHIVE,
  translationKey: 'MILL_UNARCHIVE',
  icon: 'arrow-undo-outline',
};
const GRINDER: Readonly<Record<GrinderAction, ActionEntry<MILL_ACTION>>> = {
  [A.CONNECT_GRINDER]: {
    role: A.CONNECT_GRINDER,
    translationKey: 'GRINDER.CONNECT',
    icon: 'bluetooth-outline',
  },
  [A.RECONNECT_GRINDER]: {
    role: A.RECONNECT_GRINDER,
    translationKey: 'CONNECT',
    icon: 'bluetooth-outline',
  },
  [A.GRINDER_SETTINGS]: {
    role: A.GRINDER_SETTINGS,
    translationKey: 'GRINDER.SETTINGS',
    icon: 'settings-outline',
  },
};

/**
 * The keys of an opened grinder card before its "…", below the row to all
 * details: edit, connecting a Bluetooth grinder (`connects`), and restoring for an
 * archived grinder – but not for one that was `merged`, which comes back by splitting
 * only. Deleting never has a fixed place.
 */
export function millCardBar(
  mill: Pick<DeepReadonly<IMill>, 'finished'>,
  merged: boolean,
  connects?: GrinderOffer['key'],
): ActionEntry<MILL_ACTION>[] {
  if (connects) {
    // The name of the card says what is connected.
    return [EDIT, { ...GRINDER[connects], translationKey: 'CONNECT' }];
  }
  return isArchived(mill) && !merged ? [EDIT, UNARCHIVE] : [EDIT];
}

const DELETE: ActionEntry<MILL_ACTION> = {
  role: A.DELETE,
  translationKey: 'DELETE',
  icon: 'trash-outline',
  danger: true,
};

const MILL_SHEET: SheetOrder<MILL_ACTION> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [
    A.SHOW_BREWS,
    A.CHANGE_BURRS,
    A.SPLIT,
    A.MERGE,
    A.CONNECT_GRINDER,
    A.RECONNECT_GRINDER,
    A.GRINDER_SETTINGS,
  ],
  end: [A.ARCHIVE, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a grinder card or of the grinder detail, in
 * groups: details and editing on top, then the brews, changing
 * burrs, splitting, merging and its Bluetooth grinder, then archiving or restoring and deleting last (`sheetGroups`).
 */
export function millMenu(
  mill: Pick<DeepReadonly<IMill>, 'finished'>,
  context: MillMenuContext,
): ActionEntry<MILL_ACTION>[][] {
  const brews: ActionEntry<MILL_ACTION> = {
    role: A.SHOW_BREWS,
    translationKey: 'POPOVER_SHOW_BREWS',
    icon: 'reorder-three-outline',
    count: context.brews,
  };
  return sheetGroups(
    shown([
      [DETAIL, context.inDetail !== true],
      [EDIT, true],
      [brews, context.brews > 0],
      [CHANGE_BURRS, context.changeBurrs === true],
      [SPLIT, context.split === true],
      [MERGE, !isArchived(mill) && context.merge === true],
      ...(context.grinder ?? []).map(
        (action): [ActionEntry<MILL_ACTION>, boolean] => [
          GRINDER[action],
          true,
        ],
      ),
      [ARCHIVE, !isArchived(mill)],
      [UNARCHIVE, isArchived(mill) && context.merged !== true],
      [DELETE, true],
    ]),
    MILL_SHEET,
  );
}

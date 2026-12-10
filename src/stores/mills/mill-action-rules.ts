import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';

/** An action of a grinder card or of the grinder detail. */
export interface MillActionEntry {
  readonly role: MILL_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown at the end of the row: the brews. */
  readonly count?: number;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}

const EDIT: MillActionEntry = {
  role: MILL_ACTION.EDIT,
  translationKey: 'EDIT',
  icon: 'pencil-outline',
};

const DETAIL: MillActionEntry = {
  role: MILL_ACTION.DETAIL,
  translationKey: 'DETAIL',
  icon: 'list-outline',
};

/** What the menu of a grinder depends on besides the grinder. */
export interface MillMenuContext {
  readonly brews: number;
  /** Merging is offered: the grinder is current, and another one is. */
  readonly merge?: boolean;
  /** Burrs can be split off, or the archived grinder was merged. */
  readonly split?: boolean;
  /** The archived grinder was merged; it comes back by splitting only. */
  readonly merged?: boolean;
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

function shown(entries: readonly [MillActionEntry, boolean][]) {
  return entries.filter(([, show]) => show).map(([entry]) => entry);
}

const A = MILL_ACTION;
const SPLIT: MillActionEntry = {
  role: A.SPLIT,
  translationKey: 'MILL_SPLIT',
  icon: 'git-branch-outline',
};
const MERGE: MillActionEntry = {
  role: A.MERGE,
  translationKey: 'MILL_MERGE',
  icon: 'git-merge-outline',
};
const ARCHIVE: MillActionEntry = {
  role: A.ARCHIVE,
  translationKey: 'ARCHIVE',
  icon: 'archive-outline',
};
const UNARCHIVE: MillActionEntry = {
  role: A.UNARCHIVE,
  translationKey: 'MILL_UNARCHIVE',
  icon: 'arrow-undo-outline',
};
/**
 * The buttons of an opened grinder card before its "…": edit and details,
 * the main action of a grinder, or restoring for an archived one (V4 K10).
 * A grinder merged into another comes back by splitting only, from the
 * menu. Deleting never has a fixed place.
 */
export function millCardBar(
  mill: Pick<DeepReadonly<IMill>, 'finished'>,
  merged: boolean,
): MillActionEntry[] {
  return [EDIT, mill.finished && !merged ? UNARCHIVE : DETAIL];
}

const DELETE: MillActionEntry = {
  role: A.DELETE,
  translationKey: 'DELETE',
  icon: 'trash-outline',
  danger: true,
};

/**
 * The sheet "More actions" of a grinder card or of the grinder detail, in
 * groups (V5 T2): details and editing on top, then the brews, splitting and
 * merging, then archiving or restoring and deleting last. Empty groups are
 * left out.
 */
export function millMenu(
  mill: Pick<DeepReadonly<IMill>, 'finished'>,
  context: MillMenuContext,
): MillActionEntry[][] {
  const brews: MillActionEntry = {
    role: A.SHOW_BREWS,
    translationKey: 'POPOVER_SHOW_BREWS',
    icon: 'reorder-three-outline',
    count: context.brews,
  };
  return [
    shown([
      [DETAIL, context.inDetail !== true],
      [EDIT, true],
    ]),
    shown([
      [brews, context.brews > 0],
      [SPLIT, context.split === true],
      [MERGE, mill.finished === false && context.merge === true],
    ]),
    shown([
      [ARCHIVE, mill.finished === false],
      [UNARCHIVE, mill.finished === true && context.merged !== true],
      [DELETE, true],
    ]),
  ].filter((group) => group.length > 0);
}

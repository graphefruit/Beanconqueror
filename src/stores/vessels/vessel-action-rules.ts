import { VESSEL_ACTION } from '../../enums/vessel/vesselActions';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { ActionEntry } from '../core/action-entry';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

const A = VESSEL_ACTION;
const entry = (
  role: VESSEL_ACTION,
  translationKey: string,
  icon: string,
): ActionEntry<VESSEL_ACTION> => ({ role, translationKey, icon });

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');

/** The buttons of an opened vessel card before its "…": edit and details. */
export const VESSEL_CARD_BAR: readonly ActionEntry<VESSEL_ACTION>[] = [
  EDIT,
  DETAIL,
];

/** What the menu of a vessel depends on besides the vessel. */
export interface VesselMenuContext {
  readonly brews: number;
  /** Merging is offered: the vessel is current, and another one is. */
  readonly merge: boolean;
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

const VESSEL_SHEET: SheetOrder<VESSEL_ACTION> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [A.SHOW_BREWS, A.MERGE],
  end: [A.ARCHIVE, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a vessel card or of the vessel detail, in
 * groups (V5 T2): details and editing on top, then its brews and merging,
 * then archiving or restoring and deleting last (`sheetGroups`).
 */
export function vesselMenu(
  vessel: Pick<DeepReadonly<IVessel>, 'finished'>,
  context: VesselMenuContext,
): ActionEntry<VESSEL_ACTION>[][] {
  const archived = isArchived(vessel);
  const shown: [ActionEntry<VESSEL_ACTION>, boolean][] = [
    [DETAIL, context.inDetail !== true],
    [EDIT, true],
    [
      {
        ...entry(A.SHOW_BREWS, 'POPOVER_SHOW_BREWS', 'reorder-three-outline'),
        count: context.brews,
      },
      context.brews > 0,
    ],
    [
      entry(A.MERGE, 'VESSEL.MERGE', 'git-merge-outline'),
      !archived && context.merge,
    ],
    [entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline'), !archived],
    [entry(A.UNARCHIVE, 'VESSEL.UNARCHIVE', 'arrow-undo-outline'), archived],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    shown.filter(([, show]) => show).map(([action]) => action),
    VESSEL_SHEET,
  );
}

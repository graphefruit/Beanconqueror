import { VESSEL_ACTION } from '../../enums/vessel/vesselActions';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { ActionEntry } from '../core/action-entry';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';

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

/**
 * The sheet "More actions" of a vessel card or of the vessel detail, in
 * groups (V5 T2): details and editing on top, then its brews and merging,
 * then archiving or restoring and deleting last. Empty groups are left out.
 */
export function vesselMenu(
  vessel: Pick<DeepReadonly<IVessel>, 'finished'>,
  context: VesselMenuContext,
): ActionEntry<VESSEL_ACTION>[][] {
  const middle: ActionEntry<VESSEL_ACTION>[] = [
    ...(context.brews > 0
      ? [
          {
            ...entry(
              A.SHOW_BREWS,
              'POPOVER_SHOW_BREWS',
              'reorder-three-outline',
            ),
            count: context.brews,
          },
        ]
      : []),
    ...(!isArchived(vessel) && context.merge
      ? [entry(A.MERGE, 'VESSEL.MERGE', 'git-merge-outline')]
      : []),
  ];
  const keep = isArchived(vessel)
    ? entry(A.UNARCHIVE, 'VESSEL.UNARCHIVE', 'arrow-undo-outline')
    : entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline');
  const remove: ActionEntry<VESSEL_ACTION> = {
    ...entry(A.DELETE, 'DELETE', 'trash-outline'),
    danger: true,
  };
  return [
    context.inDetail === true ? [EDIT] : [DETAIL, EDIT],
    middle,
    [keep, remove],
  ].filter((group) => group.length > 0);
}

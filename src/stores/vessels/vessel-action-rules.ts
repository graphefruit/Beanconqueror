import { VESSEL_ACTION } from '../../enums/vessel/vesselActions';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { DeepReadonly } from '../core/read-only';

/** An action of a vessel card or of the vessel detail. */
export interface VesselActionEntry {
  readonly role: VESSEL_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown at the end of the row: the brews. */
  readonly count?: number;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}

const A = VESSEL_ACTION;
const entry = (
  role: VESSEL_ACTION,
  translationKey: string,
  icon: string,
): VesselActionEntry => ({ role, translationKey, icon });

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');

/** The buttons of an opened vessel card before its "…": edit and details. */
export const VESSEL_CARD_BAR: readonly VesselActionEntry[] = [EDIT, DETAIL];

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
): VesselActionEntry[][] {
  const middle: VesselActionEntry[] = [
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
    ...(!vessel.finished && context.merge
      ? [entry(A.MERGE, 'VESSEL.MERGE', 'git-merge-outline')]
      : []),
  ];
  const keep = vessel.finished
    ? entry(A.UNARCHIVE, 'VESSEL.UNARCHIVE', 'arrow-undo-outline')
    : entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline');
  const remove: VesselActionEntry = {
    ...entry(A.DELETE, 'DELETE', 'trash-outline'),
    danger: true,
  };
  return [
    context.inDetail === true ? [EDIT] : [DETAIL, EDIT],
    middle,
    [keep, remove],
  ].filter((group) => group.length > 0);
}

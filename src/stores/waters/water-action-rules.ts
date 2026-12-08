import { WATER_ACTION } from '../../enums/water/waterActions';
import { IWater } from '../../interfaces/water/iWater';
import { DeepReadonly } from '../core/read-only';

/** An action of a water card or of the water detail. */
export interface WaterActionEntry {
  readonly role: WATER_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown at the end of the row: the brews. */
  readonly count?: number;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}

const A = WATER_ACTION;
const entry = (
  role: WATER_ACTION,
  translationKey: string,
  icon: string,
): WaterActionEntry => ({ role, translationKey, icon });

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');

/**
 * The buttons of an opened water card before its "…": edit and details, the
 * main action of a water (V5 T1). Deleting never has a fixed place.
 */
export const WATER_CARD_BAR: readonly WaterActionEntry[] = [EDIT, DETAIL];

/** What the menu of a water depends on besides the water. */
export interface WaterMenuContext {
  readonly brews: number;
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

/**
 * The sheet "More actions" of a water card or of the water detail, in groups
 * (V4 K3, V5 T2): details and editing on top, then its brews and duplicating,
 * then archiving or restoring and deleting last. A water counts as archived
 * whenever `finished` is truthy, as its lists do.
 */
export function waterMenu(
  water: Pick<DeepReadonly<IWater>, 'finished'>,
  context: WaterMenuContext,
): WaterActionEntry[][] {
  const top = context.inDetail === true ? [EDIT] : [DETAIL, EDIT];
  const brews: WaterActionEntry[] =
    context.brews > 0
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
      : [];
  const keep = water.finished
    ? entry(A.UNARCHIVE, 'WATER_UNARCHIVE', 'arrow-undo-outline')
    : entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline');
  return [
    top,
    [
      ...brews,
      entry(A.DUPLICATE, 'PREPARATION_ACTION_DUPLICATE', 'copy-outline'),
    ],
    [keep, { ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }],
  ];
}

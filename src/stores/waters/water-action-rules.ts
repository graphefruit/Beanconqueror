import { WATER_ACTION } from '../../enums/water/waterActions';
import { IWater } from '../../interfaces/water/iWater';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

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
const UNARCHIVE = entry(A.UNARCHIVE, 'WATER_UNARCHIVE', 'arrow-undo-outline');
const PHOTO = entry(A.PHOTO_CHANGE, 'WATER_PHOTO_CHANGE', 'camera-outline');

/**
 * The buttons of an opened water card before its "…": edit and the main
 * action, details for a current water (V5 T1), restoring for an archived one
 * (V4 K3). Deleting never has a fixed place.
 */
export function waterCardBar(
  water: Pick<DeepReadonly<IWater>, 'finished'>,
): WaterActionEntry[] {
  return [EDIT, water.finished ? UNARCHIVE : DETAIL];
}

/** What the menu of a water depends on besides the water. */
export interface WaterMenuContext {
  readonly brews: number;
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

const WATER_SHEET: SheetOrder<WATER_ACTION> = {
  head: [A.DETAIL, A.EDIT, A.PHOTO_CHANGE],
  byUse: [A.SHOW_BREWS, A.DUPLICATE],
  end: [A.ARCHIVE, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a water card or of the water detail, in groups
 * (V4 K3, V5 T2): details and editing on top, then its brews and duplicating,
 * then archiving or restoring and deleting last. A water counts as archived
 * whenever `finished` is truthy, as its lists do. The detail of a water with
 * a photo offers to change it (V5-12); without one, the detail itself has
 * the row to add one.
 */
export function waterMenu(
  water: Pick<DeepReadonly<IWater>, 'finished'> &
    Partial<Pick<DeepReadonly<IWater>, 'attachments'>>,
  context: WaterMenuContext,
): WaterActionEntry[][] {
  const inDetail = context.inDetail === true;
  const shown: [WaterActionEntry, boolean][] = [
    [DETAIL, !inDetail],
    [EDIT, true],
    [PHOTO, inDetail && (water.attachments?.length ?? 0) > 0],
    [
      {
        ...entry(A.SHOW_BREWS, 'POPOVER_SHOW_BREWS', 'reorder-three-outline'),
        count: context.brews,
      },
      context.brews > 0,
    ],
    [entry(A.DUPLICATE, 'PREPARATION_ACTION_DUPLICATE', 'copy-outline'), true],
    [entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline'), !water.finished],
    [UNARCHIVE, !!water.finished],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    shown.filter(([, show]) => show).map(([action]) => action),
    WATER_SHEET,
  );
}

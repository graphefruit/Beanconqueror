import { SHARE_ICON } from '../../components/ui/share-icon';
import { GRAPH_ACTION } from '../../enums/graph/graphAction';
import { IGraph } from '../../interfaces/graph/iGraph';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

/** An action of the card of a reference curve. */
export interface GraphActionEntry {
  readonly role: GRAPH_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}

const A = GRAPH_ACTION;
const entry = (
  role: GRAPH_ACTION,
  translationKey: string,
  icon: string,
): GraphActionEntry => ({ role, translationKey, icon });

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const UNARCHIVE = entry(A.UNARCHIVE, 'GRAPH_UNARCHIVE', 'arrow-undo-outline');

type Archived = Pick<DeepReadonly<IGraph>, 'finished'>;

/**
 * The button of an opened card before its "…": editing a current curve,
 * restoring an archived one. Deleting never has a fixed place.
 */
export function graphCardBar(graph: Archived): GraphActionEntry[] {
  return [graph.finished ? UNARCHIVE : EDIT];
}

const GRAPH_SHEET: SheetOrder<GRAPH_ACTION> = {
  head: [A.EDIT, A.SHARE],
  byUse: [],
  end: [A.ARCHIVE, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a reference curve: editing and sharing it as
 * a file, then archiving or restoring and deleting last.
 */
export function graphMenu(graph: Archived): GraphActionEntry[][] {
  const shown: [GraphActionEntry, boolean][] = [
    [EDIT, true],
    [entry(A.SHARE, 'GRAPH_SHARE_FILE', SHARE_ICON), true],
    [entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline'), !graph.finished],
    [UNARCHIVE, !!graph.finished],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    shown.filter(([, show]) => show).map(([action]) => action),
    GRAPH_SHEET,
  );
}

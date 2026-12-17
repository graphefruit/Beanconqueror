import { ROASTING_MACHINE_ACTION } from '../../enums/roasting-machine/roastingMachineAction';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { isArchived } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

/** An action of a machine card or of the machine detail. */
export interface MachineActionEntry {
  readonly role: ROASTING_MACHINE_ACTION;
  readonly translationKey: string;
  readonly icon: string;
  /** Deleting: drawn in the accent. */
  readonly danger?: true;
}

const A = ROASTING_MACHINE_ACTION;
const entry = (
  role: ROASTING_MACHINE_ACTION,
  translationKey: string,
  icon: string,
): MachineActionEntry => ({ role, translationKey, icon });

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');
const UNARCHIVE = entry(
  A.UNARCHIVE,
  'ROASTING_MACHINE_UNARCHIVE',
  'arrow-undo-outline',
);

type Archivable = Pick<DeepReadonly<IRoastingMachine>, 'finished'>;

/**
 * The buttons of an opened machine card before its "…", as at a grinder:
 * edit and details, edit and taking it out of the archive when archived.
 */
export function machineCardBar(machine: Archivable): MachineActionEntry[] {
  return [EDIT, isArchived(machine) ? UNARCHIVE : DETAIL];
}

const MACHINE_SHEET: SheetOrder<ROASTING_MACHINE_ACTION> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [],
  end: [A.ARCHIVE, A.UNARCHIVE, A.DELETE],
};

/**
 * The sheet "More actions" of a machine card or of its detail: details and
 * editing on top, then archiving or taking it out of the archive, and
 * deleting last. The detail leaves out "Details" only and keeps "Edit", as
 * the grinder does.
 */
export function machineMenu(
  machine: Archivable,
  inDetail: boolean,
): MachineActionEntry[][] {
  const archived = isArchived(machine);
  const shown: [MachineActionEntry, boolean][] = [
    [DETAIL, !inDetail],
    [EDIT, true],
    [entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline'), !archived],
    [UNARCHIVE, archived],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    shown.filter(([, show]) => show).map(([action]) => action),
    MACHINE_SHEET,
  );
}

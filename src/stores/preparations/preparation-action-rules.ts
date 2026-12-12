import { PreparationDeviceType } from '../../classes/preparationDevice';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { DeepReadonly } from '../core/read-only';
import {
  MachinePower,
  machinePowerMenu,
  switchesMachinePower,
} from './preparation-device-rules';

/**
 * Brewing, brewing in barista mode and bringing an archived method back
 * have no role of the old menu.
 */
export type PreparationRole =
  PREPARATION_ACTION | 'BREW' | 'BARISTA' | 'UNARCHIVE';

/** An action of a method card, of its menu or of its detail. */
export interface PreparationActionEntry {
  readonly role: PreparationRole;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown after the label: the brews of "Brews · 412". */
  readonly count?: number;
  /** Drawn as a destructive action. */
  readonly danger?: true;
}

/** What the actions of a method depend on of it. */
export interface PreparationActionFields {
  readonly finished: boolean;
  readonly connectedPreparationDevice: Pick<
    DeepReadonly<IConnectedPreparationDevice>,
    'type' | 'customParams'
  >;
}

const A = PREPARATION_ACTION;

const EDIT: PreparationActionEntry = {
  role: A.EDIT,
  translationKey: 'EDIT',
  icon: 'pencil-outline',
};

const MAIN: Readonly<
  Record<'BREW' | 'BARISTA' | 'UNARCHIVE', PreparationActionEntry>
> = {
  BREW: {
    role: 'BREW',
    translationKey: 'PREPARATION_ACTION_BREW',
    icon: 'cafe-outline',
  },
  BARISTA: {
    role: 'BARISTA',
    translationKey: 'PREPARATION_ACTION_BARISTA',
    icon: 'flash-outline',
  },
  UNARCHIVE: {
    role: 'UNARCHIVE',
    translationKey: 'PREPARATION_UNARCHIVE',
    icon: 'beanconqueror-unfinish',
  },
};

/**
 * The main action of a method: bringing it back when archived, else brewing,
 * in barista mode with a Sanremo YOU, the only machine barista mode drives.
 */
function mainAction(
  preparation: PreparationActionFields,
): PreparationActionEntry {
  if (preparation.finished) {
    return MAIN.UNARCHIVE;
  }
  return preparation.connectedPreparationDevice.type ===
    PreparationDeviceType.SANREMO_YOU
    ? MAIN.BARISTA
    : MAIN.BREW;
}

/**
 * The bar of an opened card before its "More": edit and the main action,
 * the same places on every card. Deleting never has a place of its own.
 */
export function preparationBar(
  preparation: PreparationActionFields,
): PreparationActionEntry[] {
  return [EDIT, mainAction(preparation)];
}

/** What the menu of a method depends on besides the method. */
export interface PreparationMenuContext {
  readonly brews: number;
  /** The state of a machine that can be switched, as asked when the menu opens. */
  readonly power: MachinePower;
  /** Opened in the detail, which shows the details already. */
  readonly inDetail?: boolean;
}

function shown(
  entries: readonly [PreparationActionEntry, boolean][],
): PreparationActionEntry[] {
  return entries.filter(([, show]) => show).map(([entry]) => entry);
}

function entry(
  role: PreparationRole,
  translationKey: string,
  icon: string,
): PreparationActionEntry {
  return { role, translationKey, icon };
}

const DETAIL = entry(A.DETAIL, 'DETAIL', 'list-outline');
const DUPLICATE = entry(
  A.REPEAT,
  'PREPARATION_ACTION_DUPLICATE',
  'copy-outline',
);
const SWITCH_ON = entry(A.TURN_MACHINE_ON, 'MACHINE_POWER_ON', 'power-outline');
// Standby keeps today's way to switch the machine off.
const STANDBY = entry(
  A.TURN_MACHINE_OFF,
  'MACHINE_POWER_STANDBY',
  'power-outline',
);
const ARCHIVE = entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline');
const DELETE: PreparationActionEntry = {
  ...entry(A.DELETE, 'DELETE', 'trash-outline'),
  danger: true,
};

/**
 * The menu of "More" and of a long press on the card, in groups: editing on
 * top, then the brews and the machine, then archiving and deleting. A
 * machine that can be switched (Sanremo YOU, Xenia with its second API) is
 * switched on in standby and to standby when on; while its state is not
 * known, neither is offered.
 */
export function preparationMenu(
  preparation: PreparationActionFields,
  context: PreparationMenuContext,
): PreparationActionEntry[][] {
  const archived = preparation.finished;
  // An archived method is not brewed with; its machine is not switched.
  const switchable =
    !archived && switchesMachinePower(preparation.connectedPreparationDevice);
  const power = machinePowerMenu(context.power);
  const brews: PreparationActionEntry = {
    ...entry(A.SHOW_BREWS, 'PREPARATION_MENU_BREWS', 'reorder-three-outline'),
    count: context.brews,
  };
  return [
    shown([
      [EDIT, true],
      [DETAIL, context.inDetail !== true],
    ]),
    shown([
      [brews, context.brews > 0],
      [mainAction(preparation), !archived],
      [DUPLICATE, true],
      [SWITCH_ON, switchable && power.switchOn],
      [STANDBY, switchable && power.switchOff],
    ]),
    [archived ? MAIN.UNARCHIVE : ARCHIVE, DELETE],
  ].filter((group) => group.length > 0);
}

/**
 * Whether the menu starts with the line that a long press opens it now, with
 * editing on top: only the first time a long press opens it on the device.
 */
export function showsLongPressHint(
  trigger: 'more' | 'longPress',
  shownBefore: boolean,
): boolean {
  return trigger === 'longPress' && !shownBefore;
}

/**
 * The menu of "More" on a row of the accessories page: editing on top, then
 * archiving, or bringing an archived one back, and deleting.
 */
export function toolMenu(tool: {
  readonly archived: boolean;
}): PreparationActionEntry[][] {
  return [[EDIT], [tool.archived ? MAIN.UNARCHIVE : ARCHIVE, DELETE]];
}

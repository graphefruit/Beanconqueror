import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';
import { connectsMachine } from './preparation-detail-rules';
import {
  MachinePower,
  machinePowerMenu,
  switchesMachinePower,
} from './preparation-device-rules';
import { presetStyleOf } from './preparation-type-rules';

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
  /** Shown at the end of the row: the brews. */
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
  icon: 'create-outline',
};

const MAIN: Readonly<
  Record<'BREW' | 'BARISTA' | 'UNARCHIVE', PreparationActionEntry>
> = {
  BREW: {
    role: 'BREW',
    translationKey: 'PREPARATION_ACTION_BREW',
    icon: 'beanconqueror-nodo-coffee',
  },
  BARISTA: {
    role: 'BARISTA',
    translationKey: 'PREPARATION_ACTION_BARISTA',
    icon: 'flash-outline',
  },
  UNARCHIVE: {
    role: 'UNARCHIVE',
    translationKey: 'PREPARATION_UNARCHIVE',
    icon: 'arrow-undo-outline',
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
 * The bar of an opened card before its "More", below the row to all details:
 * edit and the main action, the same places on every card. Deleting never has a place of its own.
 */
export function preparationBar(
  preparation: PreparationActionFields,
): PreparationActionEntry[] {
  return [EDIT, mainAction(preparation)];
}

/**
 * The main action at the foot of the detail; none for an archived method, which is
 * brought back in the menu.
 */
export function preparationFoot(
  preparation: PreparationActionFields,
): PreparationActionEntry | undefined {
  return preparation.finished ? undefined : mainAction(preparation);
}

/** What the menu of a method depends on of it. */
export interface PreparationMenuFields
  extends
    PreparationActionFields,
    Pick<DeepReadonly<IPreparation>, 'type' | 'style_type' | 'attachments'> {}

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

const DETAIL = entry(A.DETAIL, 'DETAIL_ALL', 'list-outline');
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
const FIELDS = entry(
  A.CUSTOM_PARAMETERS,
  'PREPARATION_DETAIL_FIELDS',
  'options-outline',
);
const PHOTOS = entry(
  A.PHOTO_GALLERY,
  'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
  'images-outline',
);
// Named as the rows of the detail that open the same.
const MACHINE_SETTINGS = entry(
  A.EDIT_DEVICE_CONNECTION,
  'PREPARATION_DETAIL_MACHINE_SETTINGS',
  'settings-outline',
);
const CONNECT = entry(
  A.CONNECT_DEVICE,
  'PREPARATION_FORM_CONNECT',
  'link-outline',
);
const ARCHIVE = entry(A.ARCHIVE, 'ARCHIVE', 'archive-outline');
const DELETE: PreparationActionEntry = {
  ...entry(A.DELETE, 'DELETE', 'trash-outline'),
  danger: true,
};

const PREPARATION_SHEET: SheetOrder<PreparationRole> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [
    A.SHOW_BREWS,
    'BREW',
    'BARISTA',
    A.REPEAT,
    A.CUSTOM_PARAMETERS,
    A.PHOTO_GALLERY,
    A.EDIT_DEVICE_CONNECTION,
    A.CONNECT_DEVICE,
    A.TURN_MACHINE_ON,
    A.TURN_MACHINE_OFF,
  ],
  end: [A.ARCHIVE, 'UNARCHIVE', A.DELETE],
};

/**
 * The sheet "More actions" of "…" and of a long press on the card, in
 * groups: details and editing on top, then the brews, brewing,
 * duplicating, the fields, the photos and the machine, then archiving and
 * deleting. Nothing of the former menu falls away; fields, photos and machine
 * are left to the rows of the detail, as the details are. A machine that can
 * be switched (Sanremo YOU, Xenia with its second API) is switched on in
 * standby and to standby when on; while its state is not known, neither is
 * offered.
 */
export function preparationMenu(
  preparation: PreparationMenuFields,
  context: PreparationMenuContext,
): PreparationActionEntry[][] {
  const archived = preparation.finished;
  const outsideDetail = context.inDetail !== true;
  // Stored methods may lack a type, as in the detail.
  const device = preparation.connectedPreparationDevice?.type;
  const hasMachine = !!device && device !== PreparationDeviceType.NONE;
  // Also as the former menu: by the preset style of the type, archived or not.
  const connects =
    connectsMachine(preparation) ||
    presetStyleOf(preparation.type) === PREPARATION_STYLE_TYPE.ESPRESSO;
  // An archived method is not brewed with; its machine is not switched.
  const switchable =
    !archived && switchesMachinePower(preparation.connectedPreparationDevice);
  const power = machinePowerMenu(context.power);
  const brews: PreparationActionEntry = {
    ...entry(A.SHOW_BREWS, 'POPOVER_SHOW_BREWS', 'reorder-three-outline'),
    count: context.brews,
  };
  return sheetGroups(
    shown([
      [DETAIL, outsideDetail],
      [EDIT, true],
      [brews, context.brews > 0],
      [mainAction(preparation), !archived],
      [DUPLICATE, true],
      [FIELDS, outsideDetail],
      [PHOTOS, outsideDetail && preparation.attachments.length > 0],
      [MACHINE_SETTINGS, outsideDetail && hasMachine],
      [CONNECT, outsideDetail && !hasMachine && connects],
      [SWITCH_ON, switchable && power.switchOn],
      [STANDBY, switchable && power.switchOff],
      [archived ? MAIN.UNARCHIVE : ARCHIVE, true],
      [DELETE, true],
    ]),
    PREPARATION_SHEET,
  );
}

/**
 * The sheet of "…" on a row of the accessories page: editing on top, then
 * archiving, or bringing an archived one back, and deleting.
 */
export function toolMenu(tool: {
  readonly archived: boolean;
}): PreparationActionEntry[][] {
  return sheetGroups(
    [EDIT, tool.archived ? MAIN.UNARCHIVE : ARCHIVE, DELETE],
    PREPARATION_SHEET,
  );
}

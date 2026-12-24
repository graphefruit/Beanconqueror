import type { ChoiceOption } from '../../components/ui/choice-sheet/choice-sheet.component';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../../enums/settings/startupView';
import { IBean } from '../../interfaces/bean/iBean';
import { IMill } from '../../interfaces/mill/iMill';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../core/read-only';
import { millLists } from '../mills/mill-rules';
import { hasDeviceConnection } from '../preparations/preparation-rules';

/** Rules of the barista mode's machine screen, as pure functions of store data. */

export interface BaristaPreselection {
  bean: string | undefined;
  preparation: string | undefined;
  mill: string | undefined;
}

/**
 * What a shot starts with: the first open bean and mill by name, and the
 * method `chosen` the barista mode was opened from while its Sanremo YOU is
 * connected, else the first open Sanremo YOU with its machine connected, in
 * stored order.
 */
export function baristaPreselection(
  beans: readonly DeepReadonly<IBean>[],
  preparations: readonly DeepReadonly<IPreparation>[],
  mills: readonly DeepReadonly<IMill>[],
  chosen?: string,
): BaristaPreselection {
  const bean = beans
    .filter((entry) => !entry.finished)
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))[0];
  const opened = firstSanremoMachine(
    preparations.filter((entry) => entry.config.uuid === chosen),
  );
  return {
    bean: bean?.config.uuid,
    preparation: (
      opened ??
      preparations.find(
        (entry) =>
          !entry.finished &&
          hasDeviceConnection(entry) &&
          entry.type === PREPARATION_TYPES.SANREMO_YOU,
      )
    )?.config.uuid,
    mill: millLists(mills).open[0]?.config.uuid,
  };
}

/**
 * The first open method with a Sanremo YOU connected, in stored order,
 * whatever kind of method it is.
 */
export function firstSanremoMachine(
  preparations: readonly DeepReadonly<IPreparation>[],
): DeepReadonly<IPreparation> | undefined {
  return preparations.find(
    (entry) =>
      !entry.finished &&
      entry.connectedPreparationDevice?.type ===
        PreparationDeviceType.SANREMO_YOU,
  );
}

/**
 * The status a screen reader announces when a connection changes: none for
 * the first reading, which the screen shows when it opens, and none while it
 * stays the same.
 */
export function connectionAnnouncement(
  previous: boolean | undefined,
  next: boolean,
): 'CONNECTED' | 'DISCONNECTED' | undefined {
  if (previous === undefined || previous === next) {
    return undefined;
  }
  return next ? 'CONNECTED' : 'DISCONNECTED';
}

/** Where the app opens; the Sanremo YOU names the method of its machine. */
export type StartupTarget =
  | { readonly view: Exclude<STARTUP_VIEW_ENUM, STARTUP_VIEW_ENUM.SANREMO_YOU> }
  | {
      readonly view: STARTUP_VIEW_ENUM.SANREMO_YOU;
      readonly preparation: string;
    };

/** The chosen view; the Sanremo YOU opens Home while none has a connection. */
export function startupTarget(
  view: STARTUP_VIEW_ENUM,
  preparations: readonly DeepReadonly<IPreparation>[],
): StartupTarget {
  if (view !== STARTUP_VIEW_ENUM.SANREMO_YOU) {
    return { view };
  }
  const machine = firstSanremoMachine(preparations);
  return machine
    ? { view, preparation: machine.config.uuid }
    : { view: STARTUP_VIEW_ENUM.HOME_PAGE };
}

const VIEWS: readonly ChoiceOption<STARTUP_VIEW_ENUM>[] = [
  { value: STARTUP_VIEW_ENUM.HOME_PAGE, label: 'NAV_HOME' },
  { value: STARTUP_VIEW_ENUM.BREW_PAGE, label: 'NAV_BREWS' },
  { value: STARTUP_VIEW_ENUM.ADD_BREW, label: 'ADD_BREW' },
  { value: STARTUP_VIEW_ENUM.BEANS_PAGE, label: 'NAV_BEANS' },
];

/**
 * The views to choose from. The Sanremo YOU is offered while one has a
 * connection; once chosen it stays, saying that Home opens until then.
 */
export function startupViewOptions(
  preparations: readonly DeepReadonly<IPreparation>[],
  chosen: STARTUP_VIEW_ENUM,
): readonly ChoiceOption<STARTUP_VIEW_ENUM>[] {
  const connected = firstSanremoMachine(preparations) !== undefined;
  if (!connected && chosen !== STARTUP_VIEW_ENUM.SANREMO_YOU) {
    return VIEWS;
  }
  return [
    ...VIEWS,
    {
      value: STARTUP_VIEW_ENUM.SANREMO_YOU,
      label: 'PREPARATION_DEVICE.TYPE.SANREMO_YOU',
      hint: connected
        ? 'PROFILE_HUB.START_SANREMO_YOU_CONNECTED'
        : 'PROFILE_HUB.START_SANREMO_YOU_DISCONNECTED',
    },
  ];
}

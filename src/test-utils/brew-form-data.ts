import type { MachineStub } from '../brew-session/__tests__/machine-stubs';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationTool } from '../classes/preparation/preparationTool';
import { Settings } from '../classes/settings/settings';
import { Vessel } from '../classes/vessel/vessel';
import { Water } from '../classes/water/water';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import type { StoredForBrewing } from './brew-form-harness';
import { named, switchAll, withUuid } from './stored-entries';

function preparation(
  name: string,
  type: PREPARATION_TYPES,
  style_type: PREPARATION_STYLE_TYPE,
): Preparation {
  return named(new Preparation(), name, {
    type,
    style_type,
    tools: [
      named(new PreparationTool(), 'Paper filter'),
      named(new PreparationTool(), 'Kettle'),
    ],
  });
}

/**
 * What somebody has stored who brews a pour-over, an espresso and a cold brew:
 * every field but the photos is in the form, and nothing is taken over from
 * the last brew.
 */
export function kitchen(): StoredForBrewing {
  const settings = new Settings();
  switchAll(settings.manage_parameters, true);
  settings.manage_parameters.set_last_coffee_brew = false;
  settings.manage_parameters.attachments = false;
  return {
    settings,
    beans: [named(new Bean(), 'Brazil'), named(new Bean(), 'Kenya')],
    preparations: [
      preparation(
        'V60',
        PREPARATION_TYPES.V60,
        PREPARATION_STYLE_TYPE.POUR_OVER,
      ),
      preparation(
        'Lever',
        PREPARATION_TYPES.PORTAFILTER,
        PREPARATION_STYLE_TYPE.ESPRESSO,
      ),
      preparation(
        'Jar',
        PREPARATION_TYPES.COLD_BREW,
        PREPARATION_STYLE_TYPE.FULL_IMMERSION,
      ),
    ],
    mills: ['Conical grinder', 'Flat grinder'].map((name) =>
      named(new Mill(), name, { has_timer: true, has_adjustable_speed: true }),
    ),
    waters: [named(new Water(), 'Tap water')],
    vessels: [named(new Vessel(), 'Carafe')],
  };
}

/** The uuid of the brew that withBrew() stores. */
export const STORED_BREW = 'stored brew';

/** The same with one brew, which has these values. */
export function withBrew(
  stored: StoredForBrewing,
  values: object,
): StoredForBrewing {
  return { ...stored, brews: [withUuid(new Brew(), STORED_BREW, values)] };
}

/** Connects a machine to the preparation of this name, before both are stored. */
export function connectMachine(
  stored: StoredForBrewing,
  name: string,
  machine: MachineStub,
): void {
  const connected = stored.preparations.find((entry) => entry.name === name);
  connected.type = machine.type;
  Object.assign(connected.connectedPreparationDevice, machine.connection);
}

/** An espresso made with this machine; a new brew takes over what was chosen at it. */
export function madeWith(machine: MachineStub): Partial<Brew> {
  return {
    method_of_preparation: 'Lever',
    bean: 'Kenya',
    mill: 'Flat grinder',
    preparationDeviceBrew: {
      type: machine.connection.type,
      params: machine.brewParams,
    },
  };
}

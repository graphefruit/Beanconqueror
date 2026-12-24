import type { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import type { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import type { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import type { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { ChosenAtMachine, MachineConnection } from '../brew-session';
import type { ChosenMachine } from '../rules/machine-capabilities';
import type { BrewMachine, MachineListener } from './brew-machine';
import { MeticulousBrewMachine } from './meticulous';
import { Move2BrewMachine } from './move2';
import { SanremoBrewMachine } from './sanremo';
import { XeniaBrewMachine, type XeniaOptions } from './xenia';

/** What the parts of the machines ask the brew, each only some of it. */
export interface BrewAtMachine extends Pick<XeniaOptions, 'nameOfGeneral'> {
  /** Undefined while the brew has nothing of a machine. */
  readonly choice: () => ChosenAtMachine | undefined;
  /** Each program stops at a weight of its own then, and the paddle makes no shot. */
  readonly barista: boolean;
  /** Whether the scale of the brew can stop a shot, see ScaleLink. */
  readonly hasWeighed: () => boolean;
  /** Gets what becomes of a start or a stop as long as nobody has listened yet. */
  readonly notice: MachineListener['notice'];
}

/** What is chosen, under the kind of machine that it is chosen at. */
type ByKind = {
  readonly [C in ChosenAtMachine as C['type']]?: C['params'];
};

function byKind(chosen: ChosenAtMachine | undefined): ByKind {
  return chosen ? { [chosen.type]: chosen.params } : {};
}

/**
 * The machine of a brew as the rules ask for it, also while it is out of reach. Undefined
 * until it has answered, and for a brew that has nothing of a machine, as a stored one
 * that was made without it.
 */
export function chosenMachine(
  connection: MachineConnection | undefined,
  chosen: ChosenAtMachine | undefined,
): ChosenMachine | undefined {
  if (!connection?.driver || !chosen) {
    return undefined;
  }
  const { type } = connection;
  const params = chosen.type === type ? chosen.params : undefined;
  return { type, choice: params ?? {} };
}

/**
 * The part that uses the connected machine in a brew: the only place that knows which one
 * goes with which driver, and with what of the brew. What was chosen at another kind of
 * machine is none of its choice. Undefined for a machine whose shots are only imported.
 *
 * @param connection one with a driver, which is of the kind that `type` says; asked again
 *   for whether it is in reach
 */
export function machineFor(
  connection: () => MachineConnection | undefined,
  brew: BrewAtMachine,
): BrewMachine | undefined {
  const { type, driver, lag } = connection();
  const { barista, notice } = brew;
  switch (type) {
    case PreparationDeviceType.SANREMO_YOU:
      return new SanremoBrewMachine(driver as SanremoYOUDevice, {
        choice: () => byKind(brew.choice())[type],
        lag,
        scaleConnected: brew.hasWeighed,
        paddleCounts: !barista,
        weightPerProgram: barista,
        notice,
      });
    case PreparationDeviceType.METICULOUS:
      return new MeticulousBrewMachine(driver as MeticulousDevice, {
        choice: () => byKind(brew.choice())[type],
      });
    case PreparationDeviceType.XENIA:
      return new XeniaBrewMachine(driver as XeniaDevice, {
        choice: () => byKind(brew.choice())[type],
        nameOfGeneral: brew.nameOfGeneral,
      });
    case PreparationDeviceType.MOVE2:
      return new Move2BrewMachine(driver as Move2Device, {
        choice: () => byKind(brew.choice())[type],
        inReach: () => connection()?.connected === true,
        notice,
      });
    default:
      return undefined;
  }
}

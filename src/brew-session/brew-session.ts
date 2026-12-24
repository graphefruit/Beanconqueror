import type { Signal } from '@angular/core';

import type { Observable } from 'rxjs';

import type { Move2Params } from '../classes/preparationDevice/move2/move2Device';
import type { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { IMeticulousParams } from '../interfaces/preparationDevices/meticulous/iMeticulousParams';
import type { ISanremoYOUParams } from '../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import type { StopProgram } from '../stores/preparations/stop-weight-rules';
import type { XeniaChoice } from './machines/xenia';

// What a screen and whoever runs its brew give each other.

/**
 * All that is chosen at the machine, whole and with the kind of machine it is for: `type`
 * and `params` are those of Brew.preparationDeviceBrew. What is chosen for another kind
 * than the connected one counts as nothing chosen. MachineChoice is what the rules read
 * of it.
 */
export type ChosenAtMachine =
  | {
      readonly type: PreparationDeviceType.SANREMO_YOU;
      readonly params: Readonly<ISanremoYOUParams>;
    }
  | {
      readonly type: PreparationDeviceType.METICULOUS;
      readonly params: Readonly<IMeticulousParams>;
    }
  | {
      readonly type: PreparationDeviceType.XENIA;
      readonly params: Readonly<XeniaChoice>;
    }
  | {
      readonly type: PreparationDeviceType.MOVE2;
      readonly params: Readonly<Move2Params>;
    };

/** The machine of the method as it is connected now. */
export interface MachineConnection {
  readonly type: PreparationDeviceType;
  /**
   * Undefined until the first search is over, with all that a start depends on, as the
   * profiles of a Meticulous. False while it is out of reach, also while it is looked for
   * again.
   */
  readonly connected: boolean | undefined;
  /**
   * There from the first answer on, also while `connected` is false. A start then goes to
   * it and tells when it fails. Undefined during the first search and after one in vain.
   */
  readonly driver: PreparationDevice | undefined;
  /**
   * Seconds the coffee runs on after a stop of this program of a Sanremo YOU, as set or as
   * learned: to be asked only where there is a `driver`, which knows the learned ones. The
   * other machines have one lag, which their part asks the driver for.
   */
  readonly lag: (program: StopProgram) => number;
}

/** What happens to the machine. Whether one is there, and in reach, says `connection` alone. */
export type MachineMoment =
  /**
   * The first search has found it, and its driver is about to be there. After "Connect
   * again" the driver is there without this moment.
   */
  | { readonly kind: 'comes'; readonly type: PreparationDeviceType }
  /**
   * A series of shots can listen to it: told once it is set up for one, and when another mode
   * is chosen. A single brew never gets it for a machine that comes: it waits for `connected`.
   */
  | { readonly kind: 'ready' }
  /** Its driver is about to be given back, also one that has never answered. */
  | { readonly kind: 'goes' };

/** From whoever connects the machine of the method. */
export interface MachineAtHand {
  /** Undefined where the method has no machine. */
  readonly connection: Signal<MachineConnection | undefined>;
  /**
   * Told at once, 'comes' and 'goes' before the driver changes hands: what listens to the
   * machine has to end by then.
   */
  readonly moments$: Observable<MachineMoment>;
}

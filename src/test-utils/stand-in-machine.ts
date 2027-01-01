import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import type { MachineOfBrew } from '../app/brew/brew-form/form-machine';
import type { MachineTold } from '../app/brew/machines/machine-face';
import type {
  MachineConnection,
  MachineMoment,
} from '../brew-session/brew-session';
import type { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';

const NO_DRIVER = {} as PreparationDevice;

/** The machine of a method, which stands as a test says. */
export class StandInMachine implements MachineOfBrew {
  public readonly connection = signal<MachineConnection | undefined>(undefined);
  public readonly names = signal<MachineTold['names']>(undefined);
  /** False also of one that does not tell it, as the brew session gives it. */
  public readonly isOff = signal(false);
  /** Beyond the first search for it, which its connection tells. */
  public readonly isLookedFor = signal(false);
  public readonly moments$ = new Subject<MachineMoment>();

  /** The first search for it runs. */
  public searches(type: PreparationDeviceType): void {
    this.connection.set({
      type,
      connected: undefined,
      driver: undefined,
      lag: () => 0,
    });
  }

  /** It has answered, and told what it has where a test says so. */
  public answers(
    type: PreparationDeviceType,
    names?: MachineTold['names'],
  ): void {
    this.names.set(names);
    this.connection.set({
      type,
      connected: true,
      driver: NO_DRIVER,
      lag: () => 0,
    });
  }

  public goesOutOfReach(): void {
    this.connection.update((now) => now && { ...now, connected: false });
  }
}

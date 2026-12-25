import { HttpClient } from '@angular/common/http';
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  Service,
} from '@angular/core';

import { deviceOfMethod } from '../classes/preparationDevice';
import { UILog } from '../services/uiLog';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../stores/preparations/preparation.store';
import { SanremoMachines } from '../stores/sanremo/sanremo-machines.service';
import { BREW_FORM, type BrewMode } from './brew-modes';
import type { MachineAtHand } from './brew-session';
import { HeldMachine } from './held-machine';
import type { SharedMachines } from './machines/machine-access';
import { MethodMachine } from './method-machine';

/** Looks for the machine of a method, holds it while a brew is open, and gives it back. */
@Service()
export class MachineConnections {
  // Taken with the first Sanremo YOU: a brew with another machine needs none of its stores.
  private readonly injector = inject(Injector);
  private readonly shared: SharedMachines = {
    sanremo: () => this.injector.get(SanremoMachines),
  };

  /**
   * The machine of a method, for the screen of a brew: `inject(MachineConnections).of(…)` as a
   * field, so in an injection context. It is let go as the screen ends.
   *
   * @param method the uuid of the method that is chosen now, or nothing where none is or where
   *   its machine shall stay alone; read from signals
   */
  public of(
    method: () => string | undefined,
    { shots }: Pick<BrewMode, 'shots'> = BREW_FORM,
  ): MachineAtHand {
    const { entries } = inject(PreparationStore);
    const http = inject(HttpClient);
    const uiLog = inject(UILog);
    const machine = new MethodMachine({
      method: computed(() => {
        const uuid = method();
        return entries().find(({ config }) => config.uuid === uuid);
      }),
      isSeries: shots === 'series',
      driverOf: (preparation) => deviceOfMethod(http, preparation),
      toLegacy: toLegacyPreparation,
      shared: this.shared,
      log: (message, error) => uiLog.error(message, error),
    });
    effect(() => machine.follow());
    inject(DestroyRef).onDestroy(() => machine.dispose());
    return machine;
  }

  /**
   * For the form of before, which covers itself with a message while a machine is looked for and
   * so goes by each step of a search. Whoever asks for it gives the machine back in the end.
   */
  public open(): HeldMachine {
    return new HeldMachine(this.shared);
  }
}

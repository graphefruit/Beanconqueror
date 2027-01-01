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
import { BluetoothPreparationDevice } from '../classes/preparationDevice/bluetoothPreparationDevice';
import { LocalNetworkAccess } from '../services/local-network-access.service';
import { UILog } from '../services/uiLog';
import { sanremoPlaceNames } from '../stores/brews/sanremo-brew-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../stores/preparations/preparation.store';
import { SanremoLibraryStore } from '../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../stores/sanremo/sanremo-profile.store';
import { machineSlots } from '../stores/sanremo/slot-journal-rules';
import { BREW_FORM, type BrewMode } from './brew-modes';
import type { MachineOfMethod } from './brew-session';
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
    places: (method) =>
      sanremoPlaceNames(
        this.injector.get(SanremoLibraryStore).builtinNames(),
        machineSlots(this.injector.get(SanremoProfileStore).slots(), method),
      ),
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
  ): MachineOfMethod {
    const { entries } = inject(PreparationStore);
    const http = inject(HttpClient);
    const uiLog = inject(UILog);
    const network = inject(LocalNetworkAccess);
    const machine = new MethodMachine({
      method: computed(() => {
        const uuid = method();
        return entries().find(({ config }) => config.uuid === uuid);
      }),
      isSeries: shots === 'series',
      driverOf: (preparation) => deviceOfMethod(http, preparation),
      toLegacy: toLegacyPreparation,
      shared: this.shared,
      mayConnect: ({ method: wanted, driver }, ask, isWanted) =>
        driver instanceof BluetoothPreparationDevice
          ? Promise.resolve(true)
          : network.allowedOrTold(
              wanted.connectedPreparationDevice.url,
              ask,
              isWanted,
            ),
      log: (message, error) => uiLog.error(message, error),
    });
    // Not an effect of the page: Ionic stops those of one that is in the background.
    const following = effect(() => machine.follow(), {
      injector: this.injector,
      manualCleanup: true,
    });
    inject(DestroyRef).onDestroy(() => {
      following.destroy();
      machine.dispose();
    });
    return machine;
  }

  /**
   * For the form of before, which covers itself with a message while a machine is looked for and
   * so goes by each step of a search. Whoever asks for it disposes of it in the end.
   */
  public open(): HeldMachine {
    return new HeldMachine(this.shared);
  }
}

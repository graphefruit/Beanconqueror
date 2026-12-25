import { inject, Injector, Service } from '@angular/core';

import { SanremoMachines } from '../stores/sanremo/sanremo-machines.service';
import { HeldMachine } from './held-machine';

/** Looks for the machine of a method, holds it while a brew is open, and gives it back. */
@Service()
export class MachineConnections {
  // Taken with the first Sanremo YOU: a brew with another machine needs none of its stores.
  private readonly injector = inject(Injector);

  /**
   * For the form of before, which covers itself with a message while a machine is looked for and
   * so goes by each step of a search. Whoever asks for it gives the machine back in the end.
   */
  public open(): HeldMachine {
    return new HeldMachine({
      sanremo: () => this.injector.get(SanremoMachines),
    });
  }
}

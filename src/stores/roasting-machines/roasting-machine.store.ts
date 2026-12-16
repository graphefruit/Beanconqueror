import { inject, Service } from '@angular/core';

import { RoastingMachine } from '../../classes/roasting-machine/roasting-machine';
import { IRoastingMachine } from '../../interfaces/roasting-machine/iRoastingMachine';
import { UILog } from '../../services/uiLog';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored roasting machines for new code, as read-only plain data.
 * Created with its first use, not at app start.
 */
@Service()
export class RoastingMachineStore extends CollectionStore<IRoastingMachine> {
  public constructor() {
    super(
      inject(UIRoastingMachineStorage),
      ingestRoastingMachine,
      inject(UILog),
      toLegacyRoastingMachine,
      inject(StoreHub),
    );
  }
}

/**
 * The model fills in what an older entry does not have, exactly as
 * `UIRoastingMachineStorage.getAllEntries()` does for legacy code. The result
 * is plain data: a store entry is no `RoastingMachine`.
 */
export function ingestRoastingMachine(json: string): IRoastingMachine {
  const machine = new RoastingMachine();
  machine.initializeByObject(JSON.parse(json) as IRoastingMachine);
  return toPlainData<IRoastingMachine>(machine);
}

/**
 * A deep copy of a store entry as a `RoastingMachine`, for legacy code that
 * changes it, and the form in which the store saves a machine.
 */
export function toLegacyRoastingMachine(
  entry: DeepReadonly<IRoastingMachine>,
): RoastingMachine {
  const machine = new RoastingMachine();
  machine.initializeByObject(
    JSON.parse(JSON.stringify(entry)) as IRoastingMachine,
  );
  return machine;
}

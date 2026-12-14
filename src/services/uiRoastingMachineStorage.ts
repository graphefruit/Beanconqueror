import { Service } from '@angular/core';

import { RoastingMachine } from '../classes/roasting-machine/roasting-machine';
import { StorageClass } from '../classes/storageClass';

@Service()
export class UIRoastingMachineStorage extends StorageClass {
  /**
   * Singelton instance
   */
  private static instance: UIRoastingMachineStorage;

  private roastingMachines: Array<RoastingMachine> = [];

  public static getInstance(): UIRoastingMachineStorage {
    if (UIRoastingMachineStorage.instance) {
      return UIRoastingMachineStorage.instance;
    }

    return undefined;
  }

  constructor() {
    super('ROASTING_MACHINES');

    if (UIRoastingMachineStorage.instance === undefined) {
      UIRoastingMachineStorage.instance = this;
    }
    super.attachOnEvent().subscribe((data) => {
      this.roastingMachines = [];
    });
  }

  public async initializeStorage() {
    this.roastingMachines = [];
    await super.__initializeStorage();
  }

  public getAllEntries(): Array<RoastingMachine> {
    if (this.roastingMachines.length <= 0) {
      const machineEntry: Array<any> = super.getAllEntries();
      for (const machine of machineEntry) {
        const machineObj: RoastingMachine = new RoastingMachine();
        machineObj.initializeByObject(machine);
        this.roastingMachines.push(machineObj);
      }
    }
    return this.roastingMachines;
  }
}

import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { CHOSEN_ROLE } from '../../components/ui/choice-sheet/choice-sheet.component';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { ShotImport } from '../../stores/brews/shot-import-rules';
import { BrewSessionDriver } from './brew-session-driver';
import { MachineStub } from './machine-stubs';

/**
 * A machine whose shots the app only imports. It is told nothing and reports
 * nothing during a brew, so its driver only has to find it.
 */
export function importedMachineStub(
  type: 'GAGGIMATE' | 'GAGGIUINO',
): MachineStub {
  const driver = type === 'GAGGIMATE' ? GaggimateDevice : GaggiuinoDevice;
  return {
    type: PREPARATION_TYPES[type],
    connection: {
      type: PreparationDeviceType[type],
      url: 'http://machine.test',
      customParams: {},
    },
    brewParams: {},
    received: [],
    install: () => {
      spyOn(driver.prototype, 'deviceConnected').and.resolveTo(true);
    },
  };
}

/**
 * Taps "Import brew" and chooses a shot of that length and weight from the list of a GaggiMate.
 * The bar offers it before a brew, the row of the machine also after one.
 */
export async function importShot(
  driver: BrewSessionDriver,
  {
    ms,
    beverageQuantity,
    flow = new BrewFlow(),
    firstDripMs,
  }: Pick<ShotImport, 'ms' | 'beverageQuantity'> &
    Partial<Pick<ShotImport, 'flow' | 'firstDripMs'>>,
): Promise<void> {
  const shot: ShotImport = {
    source: 'GAGGIMATE',
    id: 7,
    timestamp: 0,
    profile: '',
    flow,
    ms,
    beverageQuantity,
    firstDripMs,
  };
  if (driver.buttons().main === 'import') {
    // Whatever covers the app by then: the list can have been open before that.
    await driver.tap('import');
  } else {
    document.querySelector<HTMLElement>('.import-row').click();
    await driver.wait(200);
  }
  await TestBed.inject(ModalController).dismiss({ shot }, CHOSEN_ROLE);
  await driver.wait(200);
}

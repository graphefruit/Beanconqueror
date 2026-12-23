import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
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

import { PreparationDeviceType } from '../../classes/preparationDevice';
import { GaggimateDevice } from '../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { Move2Device } from '../../classes/preparationDevice/move2/move2Device';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { Command, MachineStub } from './machine-stubs';

/**
 * A machine that reports no shot. Its driver runs, but the calls that need the
 * machine are answered here: a test of the start asks what the machine is told
 * to do, not in which words.
 */
function silentMachine(
  type: 'MOVE2' | 'GAGGIMATE' | 'GAGGIUINO',
  brewParams: MachineStub['brewParams'],
  answer: (take: (command: string) => Promise<void>) => void,
): MachineStub {
  const received: Command[] = [];
  return {
    type: PREPARATION_TYPES[type],
    connection: {
      type: PreparationDeviceType[type],
      url: 'http://machine.test',
      customParams: {},
    },
    brewParams,
    received,
    install: () =>
      answer((command) => {
        received.push({ at: Date.now(), command });
        return Promise.resolve();
      }),
  };
}

export function move2Stub({ outOfReach = false } = {}): MachineStub {
  return silentMachine('MOVE2', { stopAtWeight: 0 }, (take) => {
    const driver = Move2Device.prototype;
    spyOn(driver, 'getBluetoothId').and.returnValue('move2');
    spyOn(driver, 'connect').and.callFake((connected, failed) => {
      (outOfReach ? failed : connected)();
      return Promise.resolve();
    });
    spyOn(driver, 'destroy');
    spyOn(driver, 'startShot').and.callFake(() => take('start'));
    spyOn(driver, 'stopShot').and.callFake(() => take('stop'));
  });
}

/** A machine whose shots the app only imports. */
export function importedMachineStub(
  type: 'GAGGIMATE' | 'GAGGIUINO',
): MachineStub {
  const driver = type === 'GAGGIMATE' ? GaggimateDevice : GaggiuinoDevice;
  return silentMachine(type, {}, () => {
    spyOn(driver.prototype, 'deviceConnected').and.resolveTo(true);
  });
}

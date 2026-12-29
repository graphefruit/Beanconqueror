import type { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ChosenAtMachine } from '../../brew-session';
import {
  MACHINE_CAPABILITIES,
  type MachineChoice,
} from '../../rules/machine-capabilities';
import type { BrewMachine } from '../brew-machine';
import { machineFor } from '../machine-for';

/** The parts of the machines, as the brew form makes them, with what is chosen in it. */
function machinesWith(choice: MachineChoice): readonly BrewMachine[] {
  const driver = {
    getResidualLagTime: () => 1,
  } as unknown as PreparationDevice;
  return [
    PreparationDeviceType.SANREMO_YOU,
    PreparationDeviceType.METICULOUS,
    PreparationDeviceType.XENIA,
    PreparationDeviceType.MOVE2,
  ].map((type) =>
    machineFor(() => ({ type, connected: true, driver, lag: () => 1 }), {
      choice: () => ({ type, params: choice }) as ChosenAtMachine,
      barista: false,
      hasWeighed: () => true,
      nameOfGeneral: String,
      notice: () => undefined,
    }),
  );
}

/**
 * The webhook goes by the table, and the app stops a shot by the part of its machine.
 * Where the two differ, both stop it, or nobody does. Only a script that a Xenia runs at
 * its weight is no stop.
 */
describe('The weight a machine is stopped at', () => {
  const weights = [undefined, null, 0, 36, '', '0', '36', '36,5'];
  const choices = [
    ...[undefined, ...Object.values(SanremoYOUMode)].map((selectedMode) => ({
      selectedMode,
    })),
    ...[undefined, 0, 1, 5].map((scriptStartId) => ({ scriptStartId })),
  ];

  it('is set for its part whenever the table of the machines says so', () => {
    for (const choice of choices) {
      for (const weight of weights as number[]) {
        const chosen = {
          ...choice,
          stopAtWeight: weight,
          scriptAtWeightReachedId: 0,
          scriptAtWeightReachedNumber: weight,
        };
        for (const machine of machinesWith(chosen)) {
          expect(MACHINE_CAPABILITIES[machine.type].stoppedAtWeight(chosen))
            .withContext(`${machine.type} ${JSON.stringify(chosen)}`)
            .toBe(machine.weightStop() !== null);
        }
      }
    }
    expect(machinesWith({}).map(({ type }) => type)).toEqual([
      PreparationDeviceType.SANREMO_YOU,
      PreparationDeviceType.METICULOUS,
      PreparationDeviceType.XENIA,
      PreparationDeviceType.MOVE2,
    ]);
  });

  it('is set for the part of a Xenia alone where a script of its own runs there', () => {
    const chosen = {
      scriptStartId: 1,
      scriptAtWeightReachedId: 5,
      scriptAtWeightReachedNumber: 36,
    };
    const xenia = machinesWith(chosen).find(
      ({ type }) => type === PreparationDeviceType.XENIA,
    );
    expect(xenia.weightStop().grams).toBe(36);
    expect(
      MACHINE_CAPABILITIES[xenia.type].stoppedAtWeight(chosen),
    ).toBeFalse();
  });
});

import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { ChosenMachine } from '../machine-capabilities';
import { machineStopFor, type StopCause } from '../machine-stop-rules';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2 } = PreparationDeviceType;

const MACHINES: readonly ChosenMachine[] = [
  SANREMO_YOU,
  METICULOUS,
  XENIA,
  MOVE2,
].map((type) => ({ type, choice: {} }));

/** The machines that are told to stop once this has stopped their brew. */
const stoppedAfter = (cause: StopCause) =>
  MACHINES.filter((machine) => machineStopFor(cause, machine) !== null).map(
    ({ type }) => type,
  );

describe('machineStopFor', () => {
  for (const cause of ['button', 'saving', 'scaleButton'] as const) {
    it(`leaves it to each machine what a brew that somebody ends means for it (${cause})`, () => {
      for (const machine of [...MACHINES, undefined]) {
        expect(machineStopFor(cause, machine)).toBe('brewOver');
      }
    });
  }

  for (const cause of [
    'weightReached',
    'pressureEnded',
    'machineEnded',
    'machineCame',
  ] as const) {
    it(`tells no machine anything after "${cause}"`, () => {
      expect(stoppedAfter(cause)).toEqual([]);
    });
  }

  it('stops of all machines only a Xenia once its coffee has stopped flowing', () => {
    expect(stoppedAfter('flowEnded')).toEqual([XENIA]);
    expect(machineStopFor('flowEnded', undefined)).toBeNull();
  });
});

import type { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ChosenAtMachine, MachineConnection } from '../../brew-session';
import {
  ChosenMachine,
  chosenMachine,
  endsAtWeight,
  isStoppedWhenDry,
  isStoppedWhenPressureFalls,
  MACHINE_CAPABILITIES,
  MachineChoice,
} from '../machine-capabilities';

const { NONE, SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO, GAGGIMATE } =
  PreparationDeviceType;

/** The machines for which `can` holds. */
function machinesThat(
  can: (
    capabilities: NonNullable<
      (typeof MACHINE_CAPABILITIES)[PreparationDeviceType]
    >,
  ) => boolean,
): PreparationDeviceType[] {
  return Object.values(PreparationDeviceType).filter((type) => {
    const capabilities = MACHINE_CAPABILITIES[type];
    return capabilities !== null && can(capabilities);
  });
}

describe('machine capabilities', () => {
  it('knows every kind of machine, and none without a machine', () => {
    expect(MACHINE_CAPABILITIES[NONE]).toBeNull();
    expect(machinesThat(() => true)).toEqual([
      XENIA,
      METICULOUS,
      SANREMO_YOU,
      GAGGIUINO,
      MOVE2,
      GAGGIMATE,
    ]);
  });

  it('says what each machine sends while its shot runs', () => {
    expect(MACHINE_CAPABILITIES[SANREMO_YOU].live).toEqual([
      'pressure',
      'temperature',
      'water',
    ]);
    expect(MACHINE_CAPABILITIES[METICULOUS].live).toEqual([
      'weight',
      'flow',
      'pressure',
    ]);
    expect(MACHINE_CAPABILITIES[XENIA].live).toEqual([
      'pressure',
      'temperature',
    ]);
    expect(MACHINE_CAPABILITIES[MOVE2].live).toEqual(['pressure']);
  });

  it('knows of a Move 2 alone a value that it has only as its shot begins', () => {
    const told = machinesThat(({ atStart }) => atStart.length > 0);
    expect(told).toEqual([MOVE2]);
    expect(MACHINE_CAPABILITIES[MOVE2].atStart).toEqual(['temperature']);
  });

  it('follows no shot of the machines whose shots are imported', () => {
    expect(machinesThat(({ importOnly }) => importOnly)).toEqual([
      GAGGIUINO,
      GAGGIMATE,
    ]);
    for (const type of [GAGGIUINO, GAGGIMATE]) {
      const { live, reportsShot, stoppedByApp, startedByApp } =
        MACHINE_CAPABILITIES[type];
      expect(live).toEqual([]);
      expect(reportsShot).toBeFalse();
      expect(stoppedByApp).toBeFalse();
      expect(startedByApp({ chosenProfileId: '3' })).toBeFalse();
    }
  });

  it('hears of the shot from a Sanremo YOU and a Meticulous', () => {
    expect(machinesThat(({ reportsShot }) => reportsShot)).toEqual([
      METICULOUS,
      SANREMO_YOU,
    ]);
  });

  it('stops all machines it follows but the Meticulous, which stops itself', () => {
    expect(machinesThat(({ stoppedByApp }) => stoppedByApp)).toEqual([
      XENIA,
      SANREMO_YOU,
      MOVE2,
    ]);
  });

  it('ends a brew that runs by the time it is found only for a Xenia, whose scripts would run in it', () => {
    expect(machinesThat(({ endsRunningBrew }) => endsRunningBrew)).toEqual([
      XENIA,
    ]);
  });

  describe('at the weight of a shot', () => {
    const { LISTENING, PROFILE_P1_CONTROLLING, SLOT_CONTROLLING } =
      SanremoYOUMode;
    /** The machines that end their shot there with this choice. */
    const ended = (choice: MachineChoice) =>
      Object.values(PreparationDeviceType).filter((type) =>
        endsAtWeight({ type, choice }),
      );

    it('leaves the end open without a weight, but for a Meticulous, which ends its shots itself', () => {
      const started = {
        selectedMode: PROFILE_P1_CONTROLLING,
        scriptStartId: 1,
        chosenProfileId: 'evening',
      };
      expect(ended({})).toEqual([METICULOUS]);
      expect(ended(started)).toEqual([METICULOUS]);
      expect(
        ended({ ...started, stopAtWeight: 0, scriptAtWeightReachedNumber: 0 }),
      ).toEqual([METICULOUS]);
    });

    it('stops the machines that have a weight', () => {
      for (const selectedMode of [PROFILE_P1_CONTROLLING, SLOT_CONTROLLING]) {
        expect(ended({ selectedMode, stopAtWeight: 36 })).toEqual([
          METICULOUS,
          SANREMO_YOU,
          MOVE2,
        ]);
      }
      expect(
        ended({ scriptStartId: 1, scriptAtWeightReachedNumber: 36 }),
      ).toEqual([XENIA, METICULOUS]);
    });

    it('leaves the end open of a Xenia that runs a script of its own there, which need not stop it', () => {
      const weight = { scriptStartId: 1, scriptAtWeightReachedNumber: 36 };
      expect(ended({ ...weight, scriptAtWeightReachedId: 5 })).toEqual([
        METICULOUS,
      ]);
      expect(ended({ ...weight, scriptAtWeightReachedId: 0 })).toEqual([
        XENIA,
        METICULOUS,
      ]);
    });

    it('leaves the end open of a shot that the app only records, whatever weight stands there', () => {
      expect(
        endsAtWeight({
          type: SANREMO_YOU,
          choice: { selectedMode: LISTENING, stopAtWeight: 36 },
        }),
      ).toBeFalse();
      expect(
        endsAtWeight({
          type: XENIA,
          choice: { scriptStartId: 0, scriptAtWeightReachedNumber: 36 },
        }),
      ).toBeFalse();
    });

    it('takes a weight that is still being typed, which is text', () => {
      const typed = (stopAtWeight: string): ChosenMachine => ({
        type: MOVE2,
        choice: { stopAtWeight: stopAtWeight as unknown as number },
      });
      expect(endsAtWeight(typed('36,5'))).toBeTrue();
      expect(endsAtWeight(typed(''))).toBeFalse();
    });

    it('leaves the end open where no machine is connected', () => {
      expect(endsAtWeight(undefined)).toBeFalse();
    });
  });

  /** The machines for which that holds, each with a shot that the app starts. */
  const controlledThat = (isStopped: (machine: ChosenMachine) => boolean) =>
    Object.values(PreparationDeviceType).filter((type) =>
      isStopped({
        type,
        choice: {
          selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
          scriptStartId: 1,
          chosenProfileId: 'evening',
        },
      }),
    );

  describe('once the coffee has stopped flowing', () => {
    const { LISTENING, LISTENING_AND_CONTROLLING } = SanremoYOUMode;
    const stopped = (hasWeight: boolean) =>
      controlledThat((machine) => isStoppedWhenDry(machine, hasWeight));

    it('stops the machines whose shot the app has started', () => {
      expect(stopped(true)).toEqual([XENIA, SANREMO_YOU, MOVE2]);
    });

    it('leaves a Sanremo YOU and a Move 2 without a weight to run to their end', () => {
      expect(stopped(false)).toEqual([XENIA]);
    });

    it('leaves a shot to the user that the app only records', () => {
      for (const [type, choice] of [
        [SANREMO_YOU, { selectedMode: LISTENING }],
        [SANREMO_YOU, { selectedMode: LISTENING_AND_CONTROLLING }],
        [SANREMO_YOU, {}],
        [XENIA, { scriptStartId: 0 }],
      ] as const) {
        expect(isStoppedWhenDry({ type, choice }, true)).toBeFalse();
      }
      expect(isStoppedWhenDry(undefined, true)).toBeFalse();
    });
  });

  it('stops a Xenia alone once the pressure has fallen, and only where the app runs its script', () => {
    expect(controlledThat(isStoppedWhenPressureFalls)).toEqual([XENIA]);
    const itself = { type: XENIA, choice: { scriptStartId: 0 } };
    expect(isStoppedWhenPressureFalls(itself)).toBeFalse();
    expect(isStoppedWhenPressureFalls(undefined)).toBeFalse();
  });
});

describe('The machine of a brew, as its rules ask for it', () => {
  const chosenAt = (type: ChosenAtMachine['type'], params: object) =>
    ({ type, params }) as ChosenAtMachine;
  const connection = (
    different: Partial<MachineConnection> = {},
  ): MachineConnection => ({
    type: MOVE2,
    connected: true,
    driver: {} as PreparationDevice,
    lag: () => 1,
    ...different,
  });
  const chosen = chosenAt(MOVE2, { stopAtWeight: 36 });

  it('comes with what the brew has chosen at it, also while it is out of reach', () => {
    for (const connected of [true, false, undefined]) {
      expect(chosenMachine(connection({ connected }), chosen))
        .withContext(`connected: ${connected}`)
        .toEqual({ type: MOVE2, choice: { stopAtWeight: 36 } });
    }
  });

  it('is there with its first answer, and not for a method without one', () => {
    expect(
      chosenMachine(connection({ driver: undefined }), chosen),
    ).toBeUndefined();
    expect(chosenMachine(undefined, chosen)).toBeUndefined();
  });

  it('is none of a brew that has nothing of one, as a stored one that was made without it', () => {
    expect(chosenMachine(connection(), undefined)).toBeUndefined();
  });

  it('has nothing chosen where that belongs to another kind of machine, or is not there yet', () => {
    for (const other of [
      chosenAt(XENIA, { scriptStartId: 1 }),
      chosenAt(MOVE2, undefined),
    ]) {
      expect(chosenMachine(connection(), other)).toEqual({
        type: MOVE2,
        choice: {},
      });
    }
  });
});

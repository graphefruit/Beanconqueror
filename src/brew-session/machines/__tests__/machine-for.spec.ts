import type { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import type { SanremoShotData } from '../../../classes/preparationDevice/sanremo/sanremoShotData';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, useFakeClock } from '../../../test-utils/fake-clock';
import type { ChosenAtMachine, MachineConnection } from '../../brew-session';
import type { BrewMachine } from '../brew-machine';
import { chosenMachine, machineFor, type BrewAtMachine } from '../machine-for';
import type { Move2Driver } from '../move2';
import type { SanremoDriver } from '../sanremo';
import { NotedBrew } from './noted-brew';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2 } = PreparationDeviceType;
const PADDLE = 6;

/** What was chosen at a machine of this kind, as far as its part reads it here. */
const chosenAt = (type: ChosenAtMachine['type'], params: object) =>
  ({ type, params }) as ChosenAtMachine;

/** A Sanremo YOU in the middle of a shot. */
const sanremoWith = (groupStatus: number): Partial<SanremoDriver> => ({
  connectToSocket: () => Promise.resolve(true),
  hasStatus: () => true,
  holdWeightStop: () => () => undefined,
  getShotReference: () =>
    groupStatus === PADDLE
      ? { kind: 'unknown' }
      : { kind: 'program', program: groupStatus },
  getActualShotData: () => ({ groupStatus, statusPhase: 1 }) as SanremoShotData,
});

describe('The part for the machine of a brew', () => {
  let connected: boolean | undefined;

  useFakeClock();

  beforeEach(() => (connected = true));

  /** `different` says what is different from a brew of the form that has chosen nothing. */
  const partFor = (
    type: PreparationDeviceType,
    driver: object = {},
    different: Partial<BrewAtMachine> = {},
  ): BrewMachine | undefined =>
    machineFor(
      () => ({
        type,
        connected,
        driver: driver as PreparationDevice,
        lag: (program) => (program === 'P2' ? 0.7 : 1.1),
      }),
      {
        choice: () => undefined,
        barista: false,
        hasWeighed: () => true,
        nameOfGeneral: String,
        notice: () => undefined,
        ...different,
      },
    );

  it('is that of its kind, and there is none for a machine whose shots are only imported', () => {
    const kinds = Object.values(PreparationDeviceType);
    const parts = kinds.map((type) => [type, partFor(type)?.type]);
    expect(Object.fromEntries(parts)).toEqual({
      NONE: undefined,
      XENIA,
      METICULOUS,
      SANREMO_YOU,
      GAGGIUINO: undefined,
      MOVE2,
      GAGGIMATE: undefined,
    });
  });

  it('goes by what is chosen at the moment, but not by what was chosen at another kind of machine', () => {
    let chosen = chosenAt(MOVE2, { stopAtWeight: 36 });
    const driver: Partial<Move2Driver> = { getResidualLagTime: () => 0.9 };
    const machine = partFor(MOVE2, driver, { choice: () => chosen });
    expect(machine.weightStop().grams).toBe(36);

    chosen = chosenAt(MOVE2, { stopAtWeight: 40 });
    expect(machine.weightStop().grams).toBe(40);

    chosen = chosenAt(SANREMO_YOU, { stopAtWeight: 36 });
    expect(machine.weightStop()).toBeNull();

    chosen = undefined;
    expect(machine.weightStop()).toBeNull();
  });

  describe('of a Sanremo YOU', () => {
    const choice = () =>
      chosenAt(SANREMO_YOU, {
        selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
        stopAtWeight: 36,
        stopAtWeightP2: 40,
      });

    for (const [name, barista, grams, lag, shots] of [
      [
        'a brew of the form at its one weight, with the lag of the program it has chosen, also with the paddle',
        false,
        36,
        1.1,
        ['a shot started'],
      ],
      [
        'a shot of the barista mode at the weight and with the lag of the program that runs, never with the paddle',
        true,
        40,
        0.7,
        [],
      ],
    ] as const) {
      it(`stops ${name}`, async () => {
        const machine = partFor(SANREMO_YOU, sanremoWith(2), {
          choice,
          barista,
        });
        expect(machine.weightStop()).toEqual({ grams, lag, ahead: true });

        const brew = new NotedBrew();
        const end = partFor(SANREMO_YOU, sanremoWith(PADDLE), {
          choice,
          barista,
        }).listen(brew, false);
        await advance(300);
        end();
        expect(brew.heard()).toEqual([...shots]);
      });
    }
  });

  it('of a Move 2 asks with each look whether that is in reach', async () => {
    const brew = new NotedBrew();
    const driver: Partial<Move2Driver> = {
      getPressure: () => 9,
      getTemperature: () => 93,
    };
    const end = partFor(MOVE2, driver).listen(brew, false);
    await advance(200);
    for (const now of [false, undefined, true]) {
      connected = now;
      await advance(200);
    }
    end();

    expect(brew.told.map(([ms, what]) => [ms, what])).toEqual([
      [100, 'frame'],
      [200, 'frame'],
      [300, 'lost'],
      [700, 'frame'],
      [800, 'frame'],
    ]);
  });
});

describe('The machine of a brew, as its rules ask for it', () => {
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

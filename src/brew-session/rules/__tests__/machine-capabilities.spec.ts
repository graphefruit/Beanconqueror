import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import {
  endsByItself,
  endsShot,
  isStoppedWhenDry,
  MACHINE_CAPABILITIES,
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

  it('leaves the end of a shot open only without a machine and where it is imported', () => {
    const ended = Object.values(PreparationDeviceType).filter((type) =>
      endsShot(type, true),
    );
    expect(ended).toEqual([XENIA, METICULOUS, SANREMO_YOU, MOVE2]);
    expect(endsShot(undefined, true)).toBeFalse();
  });

  it('leaves the end of a brew to the report of a Meticulous alone', () => {
    const byThemselves = Object.values(PreparationDeviceType).filter((type) =>
      endsByItself(type),
    );
    expect(byThemselves).toEqual([METICULOUS]);
    expect(endsByItself(undefined)).toBeFalse();
  });

  it('stops of all machines only a Xenia once its coffee has stopped flowing', () => {
    const stopped = Object.values(PreparationDeviceType).filter((type) =>
      isStoppedWhenDry({ type, choice: {} }),
    );
    expect(stopped).toEqual([XENIA]);
    expect(isStoppedWhenDry(undefined)).toBeFalse();
  });

  it('counts only on a Move 2 out of reach, which connects again by itself', () => {
    expect(machinesThat(({ reconnects }) => reconnects)).toEqual([MOVE2]);
    const ended = Object.values(PreparationDeviceType).filter((type) =>
      endsShot(type, false),
    );
    expect(ended).toEqual([MOVE2]);
  });
});

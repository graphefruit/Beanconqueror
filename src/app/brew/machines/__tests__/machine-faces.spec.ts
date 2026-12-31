import { MACHINE_CAPABILITIES } from '../../../../brew-session/rules/machine-capabilities';
import { GaggimateParams } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoParams } from '../../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousParams } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Params } from '../../../../classes/preparationDevice/move2/move2Device';
import { SanremoYOUParams } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaParams } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { MachineParams, MachineTold } from '../machine-face';
import { MACHINE_FACES } from '../machine-faces';
import { pauseSeconds } from '../move2/move2-face';
import { withSanremoMode } from '../sanremo/sanremo-face';
import { withStartScript } from '../xenia/xenia-face';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO, GAGGIMATE } =
  PreparationDeviceType;

/** The settings that the form of a brew has always begun with. */
const NEW: MachineParams = {
  [SANREMO_YOU]: { ...new SanremoYOUParams() },
  [METICULOUS]: { ...new MeticulousParams() },
  [XENIA]: { ...new XeniaParams() },
  [MOVE2]: { ...new Move2Params() },
  [GAGGIUINO]: { ...new GaggiuinoParams() },
  [GAGGIMATE]: { ...new GaggimateParams() },
};
const KINDS = Object.keys(NEW) as (keyof MachineParams)[];

const ANSWERED: MachineTold = { connected: true };
const told = (...names: [string | number, string][]): MachineTold => ({
  connected: true,
  names: new Map(names),
});

describe('the machines in the form of a brew', () => {
  it('are all that a brew can be made at', () => {
    const known = Object.values(PreparationDeviceType).filter(
      (type) => type !== PreparationDeviceType.NONE,
    );

    expect(Object.keys(MACHINE_FACES).sort()).toEqual(known.sort());
  });

  for (const kind of KINDS) {
    it(`begin a brew that has chosen nothing yet as ever: ${kind}`, () => {
      expect(MACHINE_FACES[kind].first(undefined, ANSWERED)).toEqual(NEW[kind]);
    });

    it(`hand on what an earlier brew had: ${kind}`, () => {
      const had = { ...NEW[kind], ofAnotherVersion: 'kept' };

      const params = MACHINE_FACES[kind].first(had as never, ANSWERED);

      expect(params).toEqual(had);
    });
  }

  for (const connected of [undefined, false]) {
    const how = connected === false ? 'away' : 'looked for';

    it(`have their settings also while they are ${how}, but for a Xenia, whose scripts only it knows`, () => {
      const without = KINDS.filter(
        (kind) =>
          MACHINE_FACES[kind].first(NEW[kind] as never, { connected }) ===
          undefined,
      );

      expect(without).toEqual([XENIA]);
    });
  }
});

describe('what a machine does not have any more', () => {
  const { first: ofMeticulous } = MACHINE_FACES[METICULOUS];
  const { first: ofXenia } = MACHINE_FACES[XENIA];
  const chosen = {
    ...NEW[XENIA],
    scriptStartId: 3,
    scriptAtFirstDripId: 4,
    scriptAtWeightReachedId: 5,
    scriptAtWeightReachedNumber: 36,
    brew_by_weight_active: true,
  };

  it('is a profile that somebody has deleted: then none is chosen', () => {
    const names = told(['classic', 'Classic']);

    expect(ofMeticulous({ chosenProfileId: 'gone' }, names)).toEqual({
      chosenProfileId: '',
    });
    expect(ofMeticulous({ chosenProfileId: 'classic' }, names)).toEqual({
      chosenProfileId: 'classic',
    });
    expect(ofMeticulous({ chosenProfileId: '' }, names)).toEqual({
      chosenProfileId: '',
    });
  });

  for (const [script, others] of [
    ['scriptStartId', [4, 5]],
    ['scriptAtFirstDripId', [3, 5]],
    ['scriptAtWeightReachedId', [3, 4]],
  ] as const) {
    it(`is a script that somebody has deleted, and nothing but that one: ${script}`, () => {
      const [one, other] = others;
      const left = told([one, 'Long pull'], [other, 'Ramp down']);

      expect(ofXenia(chosen, left)).toEqual({ ...chosen, [script]: 0 });
    });
  }

  it('is none of the scripts that are on every Xenia, though its list does not name them', () => {
    const general = {
      ...chosen,
      scriptStartId: 1,
      scriptAtFirstDripId: 2,
      scriptAtWeightReachedId: 0,
    };

    expect(ofXenia(general, told())).toEqual(general);
  });

  it('is nothing as long as nobody knows what it has', () => {
    expect(ofXenia(chosen, ANSWERED)).toEqual(chosen);
    expect(ofMeticulous({ chosenProfileId: 'gone' }, ANSWERED)).toEqual({
      chosenProfileId: 'gone',
    });
  });
});

describe('the weight that the app stops a machine at', () => {
  const { stop: ofSanremo } = MACHINE_FACES[SANREMO_YOU];
  const { stop: ofXenia } = MACHINE_FACES[XENIA];
  const { stop: ofMove2 } = MACHINE_FACES[MOVE2];
  const sanremo = (mode: SanremoYOUMode, stopAtWeight: unknown = 36) => ({
    ...NEW[SANREMO_YOU],
    selectedMode: mode,
    stopAtWeight: stopAtWeight as number,
  });
  const xenia = {
    ...NEW[XENIA],
    scriptStartId: 1,
    scriptAtWeightReachedNumber: 36,
    brew_by_weight_active: true,
  };

  it('is there with each program of a Sanremo YOU and with a place, but not while it is only recorded', () => {
    const stopped = Object.values(SanremoYOUMode).filter(
      (mode) => ofSanremo(sanremo(mode)).now,
    );

    expect(stopped).toEqual([
      SanremoYOUMode.MANUAL_CONTROLLING,
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
      SanremoYOUMode.PROFILE_P2_CONTROLLING,
      SanremoYOUMode.PROFILE_P3_CONTROLLING,
      SanremoYOUMode.SLOT_CONTROLLING,
    ]);
    expect(ofSanremo(sanremo(stopped[0])).now).toEqual({ weight: 36 });
  });

  it('is there at a Xenia with a script for the start alone, together with "Brew by weight"', () => {
    expect(ofXenia(xenia).now).toEqual({ weight: 36, brewByWeight: true });
    expect(ofXenia({ ...xenia, brew_by_weight_active: undefined }).now).toEqual(
      { weight: 36, brewByWeight: false },
    );
    expect(ofXenia({ ...xenia, scriptStartId: 0 }).now).toBeUndefined();
  });

  it('is always there at a Move 2, as only the app starts and stops it', () => {
    expect(ofMove2({ ...NEW[MOVE2], stopAtWeight: 36 }).now).toEqual({
      weight: 36,
    });
    expect(ofMove2(NEW[MOVE2]).now).toEqual({ weight: 0 });
  });

  it('is nowhere else', () => {
    const without = KINDS.filter((kind) => !MACHINE_FACES[kind].stop);

    expect(without).toEqual([METICULOUS, GAGGIUINO, GAGGIMATE]);
    expect(
      without.some((kind) => MACHINE_CAPABILITIES[kind].stoppedByApp),
    ).toBeFalse();
  });

  // Saved while its field still had the focus.
  it('is read as the brew reads it where an older brew has stored it as a text', () => {
    const { PROFILE_P1_CONTROLLING: P1 } = SanremoYOUMode;

    expect(ofSanremo(sanremo(P1, '36,5')).now).toEqual({ weight: 36.5 });
    expect(ofSanremo(sanremo(P1, '')).now).toEqual({ weight: 0 });
    expect(
      ofXenia({ ...xenia, scriptAtWeightReachedNumber: '40' as never }).now,
    ).toEqual({ weight: 40, brewByWeight: true });
    expect(
      ofMove2({ ...NEW[MOVE2], stopAtWeight: '33.5' as never }).now,
    ).toEqual({ weight: 33.5 });
  });

  it('is written into the settings, which else stay as they are', () => {
    const p1 = sanremo(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    const move2 = { ...NEW[MOVE2], remotePreinfusionEnable: true };

    expect(ofSanremo(p1).write({ weight: 40 })).toEqual({
      ...p1,
      stopAtWeight: 40,
    });
    expect(ofMove2(move2).write({ weight: 33 })).toEqual({
      ...move2,
      stopAtWeight: 33,
    });
    expect(ofXenia(xenia).write({ weight: 40, brewByWeight: false })).toEqual({
      ...xenia,
      scriptAtWeightReachedNumber: 40,
      brew_by_weight_active: false,
    });
  });

  it('leaves a Xenia its tick "Brew by weight" where only the weight is another', () => {
    for (const ticked of [true, false, undefined]) {
      const params = { ...xenia, brew_by_weight_active: ticked };

      expect(ofXenia(params).write({ weight: 40 })).toEqual({
        ...params,
        scriptAtWeightReachedNumber: 40,
      });
    }
  });
});

describe('a choice in the sheet of a machine', () => {
  const { LISTENING, PROFILE_P1_CONTROLLING, SLOT_CONTROLLING } =
    SanremoYOUMode;

  it('leaves a brew that is only recorded no weight to stop at', () => {
    const p1 = {
      ...NEW[SANREMO_YOU],
      selectedMode: PROFILE_P1_CONTROLLING,
      stopAtWeight: 36,
      slot: 12,
    };

    expect(withSanremoMode(p1, LISTENING)).toEqual({
      ...p1,
      selectedMode: LISTENING,
      stopAtWeight: 0,
    });
    // A place keeps the weight that stood there, and the program its number.
    expect(withSanremoMode(p1, SLOT_CONTROLLING)).toEqual({
      ...p1,
      selectedMode: SLOT_CONTROLLING,
    });
  });

  it('leaves a Xenia no other script without one for the start', () => {
    const chosen = {
      ...NEW[XENIA],
      scriptStartId: 3,
      scriptAtFirstDripId: 4,
      scriptAtWeightReachedId: 5,
      scriptAtWeightReachedNumber: 36,
    };

    expect(withStartScript(chosen, 0)).toEqual({
      ...chosen,
      scriptStartId: 0,
      scriptAtFirstDripId: 0,
      scriptAtWeightReachedId: 0,
    });
    expect(withStartScript(chosen, 1)).toEqual({ ...chosen, scriptStartId: 1 });
  });

  for (const [typed, seconds] of [
    ['2,5', 2.5],
    ['2.98', 2.9],
    [12.34, 12.3],
    [0.1, 0.1],
    [30, 30],
    ['0', 0.1],
    [-3, 0.1],
    ['30,05', 30],
    [99, 30],
    ['', 0.1],
    ['2.9.8', 0.1],
  ] as const) {
    it(`lets the pause of a Move 2 begin and last 0.1 to 30 seconds: ${JSON.stringify(typed)} is ${seconds}`, () => {
      expect(pauseSeconds(typed)).toBe(seconds);
    });
  }
});

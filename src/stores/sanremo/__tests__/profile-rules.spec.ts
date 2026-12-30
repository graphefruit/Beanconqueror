import { SanremoProfile, SanremoProfileStage } from '../profile-codec';
import {
  hardenImportedSanremoProfile,
  loadProblems,
  lowerSanremoCeiling,
  SANREMO_MAX_PRESSURE,
  sanremoProfileProblemKey,
  validateSanremoProfile,
} from '../profile-rules';
import { sanremoTestProfile } from './sanremo-test-profiles';

function withStage(
  index: number,
  change: Partial<SanremoProfileStage>,
): SanremoProfile {
  const profile = sanremoTestProfile();
  return {
    ...profile,
    stages: profile.stages.map((stage, i) =>
      i === index ? { ...stage, ...change } : stage,
    ),
  };
}

describe('Sanremo profile rules', () => {
  it('accepts a valid profile up to 9.0 bar', () => {
    expect(SANREMO_MAX_PRESSURE).toBe(90);
    expect(validateSanremoProfile(sanremoTestProfile())).toEqual([]);
  });

  it('checks what the firmware checks (profile_ok)', () => {
    const profile = sanremoTestProfile();

    expect(validateSanremoProfile({ ...profile, magic: 0x55 })).toEqual([
      { code: 'NOT_A_PROFILE' },
    ]);
    expect(validateSanremoProfile({ ...profile, stages: [] })).toEqual([
      { code: 'STAGE_COUNT' },
    ]);
    expect(validateSanremoProfile({ ...profile, pmax: 0 })).toEqual([
      { code: 'CEILING_RANGE' },
    ]);
    expect(validateSanremoProfile(withStage(1, { mode: 4 }))).toEqual([
      { code: 'STAGE_MODE', stage: 2 },
    ]);
    expect(validateSanremoProfile(withStage(0, { shape: 2 }))).toEqual([
      { code: 'STAGE_SHAPE', stage: 1 },
    ]);
    expect(
      validateSanremoProfile(withStage(1, { exits: [{ kind: 11, raw: 5 }] })),
    ).toEqual([{ code: 'EXIT_KIND', stage: 2 }]);
  });

  it('takes the course of a pulse stage as a pause of up to 60 s', () => {
    expect(
      validateSanremoProfile(withStage(1, { mode: 3, shape: 120 })),
    ).toEqual([]);
    expect(
      validateSanremoProfile(withStage(1, { mode: 3, shape: 121 })),
    ).toEqual([{ code: 'STAGE_SHAPE', stage: 2 }]);
  });

  it('keeps a kind of stage or end condition from a firmware that does not know it', () => {
    const pulse = withStage(1, { mode: 3 });
    const steady = withStage(1, { exits: [{ kind: 10, raw: 12 }] });

    expect(loadProblems(sanremoTestProfile(), undefined)).toEqual([]);
    expect(loadProblems(pulse, undefined)).toEqual([
      { code: 'FIRMWARE', power: '12.53' },
    ]);
    expect(loadProblems(pulse, 172).length).toBe(1);
    expect(loadProblems(pulse, 173)).toEqual([]);
    expect(loadProblems(steady, 177)).toEqual([
      { code: 'FIRMWARE', power: '12.58' },
    ]);
    expect(loadProblems(steady, 178)).toEqual([]);
    expect(
      loadProblems({ ...pulse, pmax: 100 }, 181).map(({ code }) => code),
    ).toEqual(['CEILING_ABOVE_MAX']);
  });

  it('allows a stage temperature only off or from 80.0 to 100.0 °C, and not in stage 1', () => {
    expect(validateSanremoProfile(withStage(1, { opt16: 0 }))).toEqual([]);
    expect(validateSanremoProfile(withStage(1, { opt16: 800 }))).toEqual([]);
    expect(validateSanremoProfile(withStage(1, { opt16: 1000 }))).toEqual([]);
    expect(validateSanremoProfile(withStage(1, { opt16: 799 }))).toEqual([
      { code: 'STAGE_TEMPERATURE', stage: 2 },
    ]);
    expect(validateSanremoProfile(withStage(1, { opt16: 1001 }))).toEqual([
      { code: 'STAGE_TEMPERATURE', stage: 2 },
    ]);
    // In stage 1 the same field holds the final weight.
    expect(validateSanremoProfile(withStage(0, { opt16: 1200 }))).toEqual([]);
  });

  it('refuses pressure above 9.0 bar in ceiling, target, limit and end conditions', () => {
    expect(
      validateSanremoProfile({ ...sanremoTestProfile(), pmax: 91 }),
    ).toEqual([{ code: 'CEILING_ABOVE_MAX' }]);
    expect(validateSanremoProfile(withStage(0, { target: 91 }))).toEqual([
      { code: 'PRESSURE_ABOVE_MAX', stage: 1 },
    ]);
    // A flow stage limits pressure.
    expect(validateSanremoProfile(withStage(1, { limit: 95 }))).toEqual([
      { code: 'PRESSURE_ABOVE_MAX', stage: 2 },
    ]);
    expect(
      validateSanremoProfile(withStage(1, { exits: [{ kind: 3, raw: 100 }] })),
    ).toEqual([{ code: 'PRESSURE_ABOVE_MAX', stage: 2 }]);
    expect(
      validateSanremoProfile(withStage(1, { exits: [{ kind: 4, raw: 92 }] })),
    ).toEqual([{ code: 'PRESSURE_ABOVE_MAX', stage: 2 }]);
  });

  it('does not read flow values as pressure', () => {
    // In a pressure stage the limit is a flow; a flow stage target is a flow.
    expect(validateSanremoProfile(withStage(0, { limit: 120 }))).toEqual([]);
    expect(validateSanremoProfile(withStage(1, { target: 120 }))).toEqual([]);
    expect(
      validateSanremoProfile(withStage(1, { exits: [{ kind: 5, raw: 120 }] })),
    ).toEqual([]);
    // A duty stage target is per mille.
    expect(
      validateSanremoProfile(withStage(1, { mode: 2, target: 1000 })),
    ).toEqual([]);
  });

  it('does not use the editor limits as an import check', () => {
    // Factory profiles ramp up to 115 s and flow up to 12 ml/s.
    expect(
      validateSanremoProfile(withStage(0, { ramp: 1150, limit: 108 })),
    ).toEqual([]);
    expect(validateSanremoProfile(withStage(1, { target: 120 }))).toEqual([]);
  });

  it('names a translation for every problem', () => {
    expect(sanremoProfileProblemKey({ code: 'EXIT_KIND', stage: 2 })).toBe(
      'PREPARATION_DEVICE.SANREMO_YOU_PROFILE_PROBLEM.EXIT_KIND',
    );
  });

  it('lowers a ceiling above 9.0 bar and says so', () => {
    const profile = { ...sanremoTestProfile(), pmax: 100 };

    const lowered = lowerSanremoCeiling(profile);

    expect(lowered.profile.pmax).toBe(90);
    expect(lowered.ceilingLowered).toBeTrue();
    expect(lowered.originalCeiling).toBe(100);
    expect(profile.pmax).toBe(100);
    expect(validateSanremoProfile(lowered.profile)).toEqual([]);
  });

  it('leaves a ceiling of 9.0 bar or less alone', () => {
    const profile = sanremoTestProfile();

    const kept = lowerSanremoCeiling(profile);

    expect(kept.profile).toBe(profile);
    expect(kept.ceilingLowered).toBeFalse();
    expect(kept.originalCeiling).toBe(90);
  });

  it('puts the controller values of an imported profile back to the factory values and says so', () => {
    const foreign = {
      ...sanremoTestProfile(),
      armed: 0,
      kff: 200,
      compliance: 3,
      kpP: 1,
      kiP: 2,
      kpF: 3,
      kiF: 4,
    };

    const hardened = hardenImportedSanremoProfile(foreign);

    expect(hardened.profile).toEqual(sanremoTestProfile());
    expect(hardened.controllerReset).toBeTrue();
    expect(
      hardenImportedSanremoProfile(sanremoTestProfile()).controllerReset,
    ).toBeFalse();
  });
});

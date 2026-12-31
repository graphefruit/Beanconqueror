import {
  SANREMO_EXIT,
  SANREMO_STAGE_MODE,
  SanremoProfile,
} from '../profile-codec';
import {
  addStage,
  defaultExit,
  editBounds,
  exitBounds,
  exitValue,
  limitStart,
  PROFILE_FIELD_BOUNDS,
  profileFieldValue,
  removeStage,
  stageBounds,
  stageUnit,
  stageValue,
  usedExits,
  withExit,
  withoutExit,
  withProfileField,
  withStage,
  withStageMode,
  withStageTemperature,
  withStageValue,
} from '../profile-edit-rules';
import { validateSanremoProfile } from '../profile-rules';
import { sanremoTestProfile } from './sanremo-test-profiles';

describe('Sanremo profile editing', () => {
  let profile: SanremoProfile;

  beforeEach(() => {
    profile = sanremoTestProfile();
  });

  it('shows and sets the profile values in their units', () => {
    expect(profileFieldValue(profile, 'maxVolume')).toBe(36);
    expect(profileFieldValue(profile, 'maxTime')).toBe(120);
    expect(profileFieldValue(profile, 'pmax')).toBe(9);
    expect(profileFieldValue(profile, 'finalWeight')).toBe(36);

    const changed = withProfileField(
      withProfileField(withProfileField(profile, 'maxTime', 60), 'pmax', 8.5),
      'finalWeight',
      40.5,
    );
    expect(changed.maxTime).toBe(600);
    expect(changed.pmax).toBe(85);
    expect(changed.stages[0].opt16).toBe(405);
    expect(changed.stages[1].opt16).toBe(930);
  });

  it('keeps the pressure ceiling at 9 bar at most', () => {
    expect(PROFILE_FIELD_BOUNDS.pmax.max).toBe(9);
    expect(stageBounds(profile.stages[0], 'target').max).toBe(9);
    expect(stageBounds({ ...profile.stages[1], mode: 1 }, 'limit').max).toBe(9);
  });

  it('widens the bounds to a shipped value instead of cutting it', () => {
    expect(editBounds({ min: 0, max: 30, step: 0.5 }, 35)).toEqual({
      min: 0,
      max: 35,
      step: 0.5,
    });
    expect(editBounds({ min: 0, max: 30, step: 0.5 }, 10).max).toBe(30);
  });

  it('reads and sets stage values; duty is in per cent', () => {
    expect(stageValue(profile.stages[0], 'target')).toBe(9);
    expect(stageValue(profile.stages[0], 'ramp')).toBe(4);
    expect(stageValue(profile.stages[0], 'limit')).toBe(4);
    expect(stageValue(profile.stages[1], 'temperature')).toBe(93);

    const duty = withStageMode(profile.stages[0], 2);
    expect(stageBounds(duty, 'target')).toEqual({ min: 0, max: 100, step: 1 });
    expect(withStageValue(duty, 'target', 55).target).toBe(550);
    expect(withStageValue(profile.stages[0], 'ramp', 2.5).ramp).toBe(25);
  });

  it('caps the target and drops the limit when the mode changes', () => {
    const flow = withStageMode(
      { ...profile.stages[0], mode: 2, target: 1000, limit: 50 },
      1,
    );

    expect(flow.mode).toBe(1);
    expect(flow.target).toBe(100);
    expect(flow.limit).toBe(0);
    expect(withStageMode(profile.stages[0], 0)).toBe(profile.stages[0]);
  });

  it('starts a pulse stage with 3 s of water and 5 s of pause, and leaves it clean', () => {
    const pulse = withStageMode(
      { ...profile.stages[0], mode: 2, target: 1000 },
      3,
    );

    expect(pulse).toEqual(
      jasmine.objectContaining({ mode: 3, target: 100, ramp: 30, shape: 10 }),
    );
    expect(stageValue(pulse, 'pause')).toBe(5);
    expect(withStageValue(pulse, 'pause', 7.5).shape).toBe(15);
    expect(stageBounds(pulse, 'pause').max).toBe(60);
    expect(stageUnit(SANREMO_STAGE_MODE.pulse, 'target')).toBe('ml/s');
    // Without values of its own the firmware pours 3 s up to 0.3 bar.
    expect(stageValue({ ...pulse, ramp: 0 }, 'ramp')).toBe(3);
    expect(stageValue(pulse, 'limit')).toBe(0.3);
    expect(stageBounds(pulse, 'limit').min).toBe(0.1);
    expect(stageBounds(pulse, 'ramp').min).toBe(0.5);

    expect(withStageMode(pulse, 0)).toEqual(
      jasmine.objectContaining({ mode: 0, target: 90, ramp: 0, shape: 0 }),
    );
    expect(stageValue(profile.stages[0], 'pause')).toBe(0);
  });

  it('starts a steady pressure at 1.2 s', () => {
    expect(defaultExit(SANREMO_EXIT.equilibrium)).toEqual({
      kind: 10,
      raw: 12,
    });
    expect(exitBounds(SANREMO_EXIT.equilibrium)).toEqual({
      min: 0.4,
      max: 10,
      step: 0.2,
    });
  });

  it('switches the own temperature of a later stage on at 93 °C and off', () => {
    const off = withStageTemperature(profile.stages[1], false);
    expect(off.opt16).toBe(0);
    expect(withStageTemperature(off, true).opt16).toBe(930);
  });

  it('adds a copy of the last stage, never more than 12', () => {
    const one = { ...profile, stages: [profile.stages[0]] };
    const two = addStage(one);

    expect(two.stages.length).toBe(2);
    expect(two.stages[1].target).toBe(one.stages[0].target);
    // Final weight and lead belong to the first stage only.
    expect(two.stages[1].opt16).toBe(0);
    expect(two.stages[1].opt8).toBe(0);
    let full = profile;
    for (let i = 0; i < 12; i++) {
      full = addStage(full);
    }
    expect(full.stages.length).toBe(12);
  });

  it('removes a stage but keeps one, and moves weight and lead to the new first stage', () => {
    const rest = removeStage(profile, 0);

    expect(rest.stages.length).toBe(1);
    expect(rest.stages[0].mode).toBe(1);
    expect(rest.stages[0].opt16).toBe(360);
    expect(rest.stages[0].opt8).toBe(5);
    expect(removeStage(rest, 0)).toBe(rest);
    expect(removeStage(profile, 1).stages.length).toBe(1);
  });

  it('replaces a stage and keeps weight and lead on the first one', () => {
    const changed = withStage(profile, 0, {
      ...profile.stages[0],
      target: 60,
      opt8: 0,
      opt16: 0,
    });

    expect(changed.stages[0].target).toBe(60);
    expect(changed.stages[0].opt16).toBe(360);
    expect(changed.stages[0].opt8).toBe(5);
    expect(
      withStage(profile, 1, { ...profile.stages[1], opt16: 0 }).stages[1].opt16,
    ).toBe(0);
  });

  it('keeps end conditions packed from the front, at most three', () => {
    const stage = profile.stages[0];
    expect(usedExits(stage).map((used) => used.index)).toEqual([0, 1]);
    expect(exitValue(stage.exits[0])).toBe(30);

    const three = withExit(stage, null, defaultExit(SANREMO_EXIT.totalWeight));
    expect(three.exits.map((exit) => exit.kind)).toEqual([1, 7, 9]);
    expect(three.exits[2].raw).toBe(360);
    expect(withExit(three, null, defaultExit(SANREMO_EXIT.time))).toBe(three);

    const edited = withExit(three, 1, {
      kind: SANREMO_EXIT.flowBelow,
      raw: 15,
    });
    expect(edited.exits[1]).toEqual({ kind: 6, raw: 15 });

    const less = withoutExit(three, 0);
    expect(less.exits).toEqual([
      { kind: 7, raw: 360 },
      { kind: 9, raw: 360 },
      { kind: 0, raw: 0 },
    ]);
  });

  it('gives each end condition a start value the machine takes', () => {
    for (const kind of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const stage = withExit(
        { ...profile.stages[0], exits: [] },
        null,
        defaultExit(kind),
      );
      expect(validateSanremoProfile({ ...profile, stages: [stage] }))
        .withContext(String(kind))
        .toEqual([]);
    }
  });

  it('shows the target in the unit of what the stage regulates, pressure for an unknown mode', () => {
    expect(stageUnit(SANREMO_STAGE_MODE.pressure, 'target')).toBe('bar');
    expect(stageUnit(SANREMO_STAGE_MODE.flow, 'target')).toBe('ml/s');
    expect(stageUnit(SANREMO_STAGE_MODE.duty, 'target')).toBe('%');
    expect(stageUnit(7, 'target')).toBe('bar');
  });

  it('limits a pressure stage by flow and the others by pressure', () => {
    expect(stageUnit(SANREMO_STAGE_MODE.pressure, 'limit')).toBe('ml/s');
    expect(stageUnit(SANREMO_STAGE_MODE.flow, 'limit')).toBe('bar');
    expect(stageUnit(SANREMO_STAGE_MODE.duty, 'limit')).toBe('bar');
    expect(limitStart(SANREMO_STAGE_MODE.pressure)).toBe(3);
    expect(limitStart(SANREMO_STAGE_MODE.flow)).toBe(6);
    expect(limitStart(SANREMO_STAGE_MODE.duty)).toBe(6);
  });
});

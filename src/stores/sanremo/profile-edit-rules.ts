import {
  SANREMO_EXIT,
  SANREMO_EXITS_PER_STAGE,
  SANREMO_MAX_STAGES,
  SANREMO_STAGE_MODE,
  SanremoProfile,
  SanremoProfileExit,
  SanremoProfileStage,
} from './profile-codec';
import { SANREMO_MAX_PRESSURE } from './profile-rules';

/**
 * Editing a Sanremo YOU profile in the units shown. Every raw value of the
 * format is the shown value × 10 (bar, ml/s, s, ml, g, °C and per mille for
 * per cent), so the editor converts with one factor. The bounds are those of
 * the editor; a shipped profile can lie outside them (ramps up to 115 s) and
 * keeps its value, as `editBounds` widens them to it.
 */

export interface EditBounds {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

const BAR = SANREMO_MAX_PRESSURE / 10;
const RAW = 10;

export type SanremoProfileField =
  'maxVolume' | 'maxTime' | 'pmax' | 'finalWeight';

export const PROFILE_FIELD_BOUNDS: Readonly<
  Record<SanremoProfileField, EditBounds>
> = {
  maxVolume: { min: 0, max: 300, step: 1 },
  maxTime: { min: 0, max: 180, step: 1 },
  pmax: { min: 2, max: BAR, step: 0.1 },
  finalWeight: { min: 0, max: 120, step: 0.5 },
};

/** The bounds, widened to a value outside them, so stepping never cuts it. */
export function editBounds(bounds: EditBounds, value: number): EditBounds {
  return {
    ...bounds,
    min: Math.min(bounds.min, value),
    max: Math.max(bounds.max, value),
  };
}

/** In ml, s, bar and g; the stop volume is stored in whole ml. */
export function profileFieldValue(
  profile: SanremoProfile,
  field: SanremoProfileField,
): number {
  switch (field) {
    case 'maxVolume':
      return profile.maxVolume;
    case 'maxTime':
      return profile.maxTime / RAW;
    case 'pmax':
      return profile.pmax / RAW;
    case 'finalWeight':
      return (profile.stages[0]?.opt16 ?? 0) / RAW;
  }
}

export function withProfileField(
  profile: SanremoProfile,
  field: SanremoProfileField,
  value: number,
): SanremoProfile {
  switch (field) {
    case 'maxVolume':
      return { ...profile, maxVolume: Math.round(value) };
    case 'maxTime':
      return { ...profile, maxTime: raw(value) };
    case 'pmax':
      return { ...profile, pmax: raw(value) };
    case 'finalWeight':
      return {
        ...profile,
        stages: profile.stages.map((stage, index) =>
          index === 0 ? { ...stage, opt16: raw(value) } : stage,
        ),
      };
  }
}

export type SanremoStageField = 'target' | 'ramp' | 'limit' | 'temperature';

const TARGET_BOUNDS: readonly EditBounds[] = [
  { min: 0, max: BAR, step: 0.1 },
  { min: 0, max: 10, step: 0.1 },
  { min: 0, max: 100, step: 1 },
];

/** Bounds of a stage value; the limit is a flow in a pressure stage and a pressure otherwise. */
export function stageBounds(
  stage: SanremoProfileStage,
  field: SanremoStageField,
): EditBounds {
  switch (field) {
    case 'target':
      return TARGET_BOUNDS[stage.mode] ?? TARGET_BOUNDS[0];
    case 'ramp':
      return { min: 0, max: 30, step: 0.5 };
    case 'limit':
      return stage.mode === SANREMO_STAGE_MODE.pressure
        ? TARGET_BOUNDS[SANREMO_STAGE_MODE.flow]
        : TARGET_BOUNDS[SANREMO_STAGE_MODE.pressure];
    case 'temperature':
      return { min: 80, max: 100, step: 0.5 };
  }
}

export function stageValue(
  stage: SanremoProfileStage,
  field: SanremoStageField,
): number {
  return stageRaw(stage, field) / RAW;
}

function stageRaw(stage: SanremoProfileStage, field: SanremoStageField) {
  switch (field) {
    case 'target':
      return stage.target;
    case 'ramp':
      return stage.ramp;
    case 'limit':
      return stage.limit;
    case 'temperature':
      return stage.opt16;
  }
}

export function withStageValue(
  stage: SanremoProfileStage,
  field: SanremoStageField,
  value: number,
): SanremoProfileStage {
  const key = field === 'temperature' ? 'opt16' : field;
  return { ...stage, [key]: raw(value) };
}

/** Another mode: the target is kept within its range, the limit starts off. */
export function withStageMode(
  stage: SanremoProfileStage,
  mode: number,
): SanremoProfileStage {
  if (stage.mode === mode) {
    return stage;
  }
  const max = raw((TARGET_BOUNDS[mode] ?? TARGET_BOUNDS[0]).max);
  return { ...stage, mode, target: Math.min(stage.target, max), limit: 0 };
}

export type SanremoStageUnit = 'bar' | 'ml/s' | '%';

const TARGET_UNITS: Readonly<Record<number, SanremoStageUnit>> = {
  [SANREMO_STAGE_MODE.pressure]: 'bar',
  [SANREMO_STAGE_MODE.flow]: 'ml/s',
  [SANREMO_STAGE_MODE.duty]: '%',
};

/** The unit of the target or of the limit of a stage in `mode`; an unknown mode counts as pressure. */
export function stageUnit(
  mode: number,
  field: 'target' | 'limit',
): SanremoStageUnit {
  if (field === 'limit') {
    return mode === SANREMO_STAGE_MODE.pressure ? 'ml/s' : 'bar';
  }
  return TARGET_UNITS[mode] ?? 'bar';
}

/** Where the limit of a stage starts when it is switched on: 3 ml/s or 6 bar. */
export function limitStart(mode: number): number {
  return mode === SANREMO_STAGE_MODE.pressure ? 3 : 6;
}

/** The own temperature of a stage after the first; on starts at 93 °C. */
export function withStageTemperature(
  stage: SanremoProfileStage,
  on: boolean,
): SanremoProfileStage {
  return { ...stage, opt16: on ? 930 : 0 };
}

/** A copy of the last stage, up to 12; weight and lead stay with the first stage. */
export function addStage(profile: SanremoProfile): SanremoProfile {
  const last = profile.stages[profile.stages.length - 1];
  if (!last || profile.stages.length >= SANREMO_MAX_STAGES) {
    return profile;
  }
  const temperature = profile.stages.length > 1 ? last.opt16 : 0;
  return {
    ...profile,
    stages: [...profile.stages, { ...last, opt8: 0, opt16: temperature }],
  };
}

/** One stage always stays; a stage moving first takes weight and lead and drops its temperature. */
export function removeStage(
  profile: SanremoProfile,
  index: number,
): SanremoProfile {
  if (profile.stages.length <= 1) {
    return profile;
  }
  const [first] = profile.stages;
  const stages = profile.stages.filter((_, at) => at !== index);
  if (index === 0) {
    stages[0] = { ...stages[0], opt8: first.opt8, opt16: first.opt16 };
  }
  return { ...profile, stages };
}

/** The stage at `index` replaced; the first keeps weight and lead of the profile. */
export function withStage(
  profile: SanremoProfile,
  index: number,
  stage: SanremoProfileStage,
): SanremoProfile {
  return {
    ...profile,
    stages: profile.stages.map((old, at) => {
      if (at !== index) {
        return old;
      }
      return at === 0 ? { ...stage, opt8: old.opt8, opt16: old.opt16 } : stage;
    }),
  };
}

/** The end conditions in use, with their place in the stage. */
export function usedExits(
  stage: SanremoProfileStage,
): { readonly index: number; readonly exit: SanremoProfileExit }[] {
  return stage.exits
    .map((exit, index) => ({ index, exit }))
    .filter(({ exit }) => exit.kind !== SANREMO_EXIT.none);
}

/** In s, ml, bar, ml/s or g. */
export function exitValue(exit: SanremoProfileExit): number {
  return exit.raw / RAW;
}

export function exitBounds(kind: number): EditBounds {
  switch (kind) {
    case SANREMO_EXIT.time:
      return { min: 0, max: 120, step: 0.5 };
    case SANREMO_EXIT.stageVolume:
    case SANREMO_EXIT.totalVolume:
      return { min: 0, max: 250, step: 1 };
    case SANREMO_EXIT.pressureAbove:
    case SANREMO_EXIT.pressureBelow:
      return TARGET_BOUNDS[SANREMO_STAGE_MODE.pressure];
    case SANREMO_EXIT.flowAbove:
    case SANREMO_EXIT.flowBelow:
      return TARGET_BOUNDS[SANREMO_STAGE_MODE.flow];
    default:
      return { min: 0, max: 100, step: 0.5 };
  }
}

const EXIT_START: Readonly<Record<number, number>> = {
  [SANREMO_EXIT.time]: 10,
  [SANREMO_EXIT.stageVolume]: 36,
  [SANREMO_EXIT.totalVolume]: 36,
  [SANREMO_EXIT.pressureAbove]: 4,
  [SANREMO_EXIT.pressureBelow]: 4,
  [SANREMO_EXIT.flowAbove]: 2,
  [SANREMO_EXIT.flowBelow]: 2,
  [SANREMO_EXIT.stageWeight]: 36,
  [SANREMO_EXIT.totalWeight]: 36,
};

/** A new end condition of the kind with its usual start value. */
export function defaultExit(kind: number): SanremoProfileExit {
  return { kind, raw: raw(EXIT_START[kind] ?? 0) };
}

export function exitWithValue(
  exit: SanremoProfileExit,
  value: number,
): SanremoProfileExit {
  return { ...exit, raw: raw(value) };
}

/**
 * Sets the end condition at `index`, or adds it when `index` is null; a
 * fourth one is not added. The conditions stay packed from the front.
 */
export function withExit(
  stage: SanremoProfileStage,
  index: number | null,
  exit: SanremoProfileExit,
): SanremoProfileStage {
  const used = usedExits(stage).map((entry) => entry.exit);
  if (index === null && used.length >= SANREMO_EXITS_PER_STAGE) {
    return stage;
  }
  const exits =
    index === null
      ? [...used, exit]
      : stage.exits.map((old, at) => (at === index ? exit : old));
  return { ...stage, exits: packed(exits) };
}

export function withoutExit(
  stage: SanremoProfileStage,
  index: number,
): SanremoProfileStage {
  return {
    ...stage,
    exits: packed(stage.exits.filter((_, at) => at !== index)),
  };
}

function packed(exits: readonly SanremoProfileExit[]): SanremoProfileExit[] {
  const used = exits.filter((exit) => exit.kind !== SANREMO_EXIT.none);
  while (used.length < SANREMO_EXITS_PER_STAGE) {
    used.push({ kind: SANREMO_EXIT.none, raw: 0 });
  }
  return used;
}

function raw(value: number): number {
  return Math.round(value * RAW);
}

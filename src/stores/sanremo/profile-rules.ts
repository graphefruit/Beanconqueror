import {
  SANREMO_EXIT,
  SANREMO_MAX_STAGES,
  SANREMO_PROFILE_MAGIC,
  SANREMO_STAGE_MODE,
  SanremoProfile,
} from './profile-codec';

/**
 * What BeanConqueror loads onto a Sanremo YOU. The hard checks are those of
 * the firmware (`profile_ok`); on top of them no pressure may go above 9.0 bar
 * (Lars, 05.12.). The editor limits of the YOUmod app are no import check:
 * factory profiles ramp up to 115 s and flow up to 12 ml/s, so they would be
 * refused or silently cut.
 */

/** bar × 10. */
export const SANREMO_MAX_PRESSURE = 90;
/** bar × 10, the range of the firmware ceiling. */
const CEILING_MIN = 1;
const CEILING_MAX = 120;
/** °C × 10, a stage temperature of the firmware. */
const STAGE_TEMPERATURE_MIN = 800;
const STAGE_TEMPERATURE_MAX = 1000;
const LAST_EXIT_KIND = SANREMO_EXIT.equilibrium;
/** 60 s in 0.5 s. */
const PULSE_PAUSE_MAX = 120;
/**
 * YOUmod Power revisions (12.x is 120 + x) that know a kind of stage or end
 * condition. An older one refuses the profile without telling the app.
 */
const REV_PULSE = 173;
/** The oldest revision whose format is known to hold it. */
const REV_EQUILIBRIUM = 178;
const PRESSURE_EXITS: readonly number[] = [
  SANREMO_EXIT.pressureAbove,
  SANREMO_EXIT.pressureBelow,
];

/** The controller values of every factory profile; foreign values are not trusted. */
const FACTORY_CONTROLLER = {
  armed: 1,
  kff: 40,
  compliance: 8,
  kpP: 10,
  kiP: 64,
  kpF: 4,
  kiF: 12,
} as const;

export type SanremoProfileProblem =
  | {
      readonly code:
        'NOT_A_PROFILE' | 'STAGE_COUNT' | 'CEILING_RANGE' | 'CEILING_ABOVE_MAX';
    }
  | {
      readonly code: 'FIRMWARE';
      /** The YOUmod Power version it needs, "12.53". */
      readonly power: string;
    }
  | {
      readonly code:
        | 'STAGE_MODE'
        | 'STAGE_SHAPE'
        | 'EXIT_KIND'
        | 'STAGE_TEMPERATURE'
        | 'PRESSURE_ABOVE_MAX';
      /** Counted from 1, as shown. */
      readonly stage: number;
    };

/** Empty when the profile is sound; whether a machine knows it is `loadProblems`. */
export function validateSanremoProfile(
  profile: SanremoProfile,
): SanremoProfileProblem[] {
  const problems: SanremoProfileProblem[] = [];
  if (profile.magic !== SANREMO_PROFILE_MAGIC) {
    problems.push({ code: 'NOT_A_PROFILE' });
  }
  if (profile.stages.length < 1 || profile.stages.length > SANREMO_MAX_STAGES) {
    problems.push({ code: 'STAGE_COUNT' });
  }
  if (profile.pmax < CEILING_MIN || profile.pmax > CEILING_MAX) {
    problems.push({ code: 'CEILING_RANGE' });
  } else if (profile.pmax > SANREMO_MAX_PRESSURE) {
    problems.push({ code: 'CEILING_ABOVE_MAX' });
  }
  profile.stages.forEach((stage, index) => {
    const at = { stage: index + 1 };
    if (stage.mode > SANREMO_STAGE_MODE.pulse) {
      problems.push({ code: 'STAGE_MODE', ...at });
    }
    const pulse = stage.mode === SANREMO_STAGE_MODE.pulse;
    if (stage.shape > (pulse ? PULSE_PAUSE_MAX : 1)) {
      problems.push({ code: 'STAGE_SHAPE', ...at });
    }
    if (stage.exits.some((exit) => exit.kind > LAST_EXIT_KIND)) {
      problems.push({ code: 'EXIT_KIND', ...at });
    }
    if (
      index > 0 &&
      stage.opt16 !== 0 &&
      (stage.opt16 < STAGE_TEMPERATURE_MIN ||
        stage.opt16 > STAGE_TEMPERATURE_MAX)
    ) {
      problems.push({ code: 'STAGE_TEMPERATURE', ...at });
    }
    const pressures = [
      stage.mode === SANREMO_STAGE_MODE.pressure ? stage.target : 0,
      stage.mode === SANREMO_STAGE_MODE.pressure ? 0 : stage.limit,
      ...stage.exits
        .filter((exit) => PRESSURE_EXITS.includes(exit.kind))
        .map((exit) => exit.raw),
    ];
    if (pressures.some((pressure) => pressure > SANREMO_MAX_PRESSURE)) {
      problems.push({ code: 'PRESSURE_ABOVE_MAX', ...at });
    }
  });
  return problems;
}

/** Empty when the profile may go onto a machine with this Power revision; an unknown one counts as too old. */
export function loadProblems(
  profile: SanremoProfile,
  powerRev: number | undefined,
): SanremoProfileProblem[] {
  const needed = Math.max(
    0,
    ...profile.stages.flatMap((stage) => [
      stage.mode === SANREMO_STAGE_MODE.pulse ? REV_PULSE : 0,
      stage.exits.some((exit) => exit.kind === SANREMO_EXIT.equilibrium)
        ? REV_EQUILIBRIUM
        : 0,
    ]),
  );
  return [
    ...validateSanremoProfile(profile),
    ...((powerRev ?? 0) < needed
      ? [{ code: 'FIRMWARE', power: `12.${needed - 120}` } as const]
      : []),
  ];
}

export function sanremoProfileProblemKey(
  problem: SanremoProfileProblem,
): string {
  return 'PREPARATION_DEVICE.SANREMO_YOU_PROFILE_PROBLEM.' + problem.code;
}

export interface SanremoCeilingCheck {
  readonly profile: SanremoProfile;
  /** The ceiling was above 9.0 bar and is now 9.0 bar; shown with the profile. */
  readonly ceilingLowered: boolean;
  /** bar × 10 before lowering. */
  readonly originalCeiling: number;
}

/** For shipped profiles: a ceiling above 9.0 bar becomes 9.0 bar, visibly. */
export function lowerSanremoCeiling(
  profile: SanremoProfile,
): SanremoCeilingCheck {
  const lowered = profile.pmax > SANREMO_MAX_PRESSURE;
  return {
    profile: lowered ? { ...profile, pmax: SANREMO_MAX_PRESSURE } : profile,
    ceilingLowered: lowered,
    originalCeiling: profile.pmax,
  };
}

/** A shared profile gets the factory controller values; says whether any differed. */
export function hardenImportedSanremoProfile(profile: SanremoProfile): {
  readonly profile: SanremoProfile;
  readonly controllerReset: boolean;
} {
  const controllerReset = (
    Object.keys(FACTORY_CONTROLLER) as (keyof typeof FACTORY_CONTROLLER)[]
  ).some((key) => profile[key] !== FACTORY_CONTROLLER[key]);
  return {
    profile: { ...profile, ...FACTORY_CONTROLLER },
    controllerReset,
  };
}

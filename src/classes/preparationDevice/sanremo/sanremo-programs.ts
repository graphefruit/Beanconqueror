import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';
import type { SanremoButton } from './sanremo-api';

/**
 * The programs of the Sanremo YOU in one table: the brew mode that starts
 * one, the number the machine reports for it, its button and its lag. Kept
 * apart from the stores, as the device reads it too.
 */

/** One program of the Sanremo YOU: its brew mode, its number, its button and its lag. */
export interface SanremoProgram {
  readonly program: StopProgram;
  readonly mode: SanremoYOUMode;
  /** The number the machine reports in groupStatus while it runs. */
  readonly number: number;
  readonly button: SanremoButton;
  /** The field of `customParams` with the lag the barista mode learns. */
  readonly lagParam: string;
}

export const SANREMO_PROGRAMS: readonly SanremoProgram[] = [
  {
    program: 'P1',
    mode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
    number: 1,
    button: 'p1',
    lagParam: 'residualLagTimeP1',
  },
  {
    program: 'P2',
    mode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
    number: 2,
    button: 'p2',
    lagParam: 'residualLagTimeP2',
  },
  {
    program: 'P3',
    mode: SanremoYOUMode.PROFILE_P3_CONTROLLING,
    number: 3,
    button: 'p3',
    lagParam: 'residualLagTimeP3',
  },
  {
    program: 'M',
    mode: SanremoYOUMode.MANUAL_CONTROLLING,
    number: 4,
    button: 'man',
    lagParam: 'residualLagTimeM',
  },
];

/** The lag of a Sanremo YOU program that has none of its own. */
export const SANREMO_LAG = 0.9;

/** The program a brew mode starts and stops; undefined for the others. */
export function sanremoProgramOfMode(
  mode: unknown,
): SanremoProgram | undefined {
  return SANREMO_PROGRAMS.find((entry) => entry.mode === mode);
}

/** The entry of a program; undefined for a place, which is none of them. */
export function sanremoProgramNamed(
  program: StopProgram | undefined,
): SanremoProgram | undefined {
  return SANREMO_PROGRAMS.find((entry) => entry.program === program);
}

/**
 * The lag the machine uses for the program it reports by number: the stored
 * value, whatever it holds, or the fallback when there is none.
 */
export function sanremoProgramLag(
  params: Readonly<Record<string, unknown>> | undefined,
  number: number,
): number {
  const entry = SANREMO_PROGRAMS.find((program) => program.number === number);
  const value = entry && params?.[entry.lagParam];
  return value !== undefined && value !== null
    ? (value as number)
    : SANREMO_LAG;
}

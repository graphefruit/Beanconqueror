/**
 * The buttons of the bar "Brewing" at the foot of the brew form (V5 T5/T6):
 * always one line, the main button last. Pure, so the live view and the
 * import of a shot show the same buttons for the same state.
 */

import type {
  BrewBarButtons,
  BrewBarLabel,
  BrewBarPhase,
  BrewBarSide,
} from '../../interfaces/brew/brew-bar';
import { clockText } from '../core/clock-text';

/** What the bar shows its buttons from. */
export interface BrewBarInput {
  readonly started: boolean;
  readonly running: boolean;
  /** The timer holds a time, e.g. of a brew that is edited. */
  readonly hasTime: boolean;
  /** The timer waits for the weight on the scale to start. */
  readonly listening: boolean;
  readonly scale: boolean;
  readonly canTare: boolean;
  /** "Start timer automatically?" is on for the connected scale. */
  readonly autoStart: boolean;
  /** A connected machine starts the brew, so "Start" starts it. */
  readonly machine: boolean;
  /** Names what "Start" starts at the machine. */
  readonly startLabel?: BrewBarLabel;
  /** The setting that offers to ignore the weight of the scale. */
  readonly ignoreOffered: boolean;
  /** The field is shown and its time not taken in this brew yet. */
  readonly bloom: boolean;
  readonly drip: boolean;
  /** The field "Rating" is shown. */
  readonly rating: boolean;
  /**
   * The connected machine is neither started nor read live by the app: its
   * shots are imported (GaggiMate, Gaggiuino).
   */
  readonly importOffered: boolean;
  /** A shot of the machine was imported into this brew. */
  readonly imported: boolean;
}

export function brewBarPhase(
  _input: Pick<BrewBarInput, 'started' | 'running' | 'listening'>,
): BrewBarPhase {
  if (_input.running) {
    return 'running';
  }
  if (_input.started) {
    return 'done';
  }
  return _input.listening ? 'waiting' : 'before';
}

/**
 * Before the start "Tare" · "Start" (without a scale only "Start"); with
 * "Start timer automatically?" the main button waits for the scale, then
 * "Start now". While the timer runs "Done"; beside it what can be taken
 * now: tare, ignoring the weight, bloom and first drip time while their
 * field is still open. After "Done" "Save", beside it reset, resume and the
 * rating. No button disappears that the timer offered before: reset and
 * resume stay reachable. A machine whose shots are imported offers "Import
 * brew" before the start and "Start timer" beside it; an imported shot is
 * saved with only the rating beside "Save".
 */
export function brewBarButtons(_input: BrewBarInput): BrewBarButtons {
  const phase = brewBarPhase(_input);
  // Tare stays in every phase: the head has no tare button any more.
  const tare: BrewBarSide[] = _input.scale && _input.canTare ? ['tare'] : [];
  const shotImport = shotImportButtons(_input, phase, tare);
  if (shotImport) {
    return shotImport;
  }
  switch (phase) {
    case 'running':
      return { phase, side: [...tare, ...takeNow(_input)], main: 'finish' };
    case 'done':
      return {
        phase,
        side: [
          ...tare,
          'reset',
          'resume',
          ...(_input.rating ? ['rate' as const] : []),
        ],
        main: 'save',
      };
    case 'waiting':
      return { phase, side: tare, main: 'startNow' };
    default:
      return {
        phase,
        side: [...tare, ...(_input.hasTime ? ['reset' as const] : [])],
        ...mainBefore(_input),
      };
  }
}

/** The main button before the start. */
function mainBefore(
  _input: BrewBarInput,
): Pick<BrewBarButtons, 'main' | 'mainLabel'> {
  if (_input.autoStart && _input.scale && !_input.machine) {
    return { main: 'waitForScale' };
  }
  return _input.startLabel
    ? { main: 'start', mainLabel: _input.startLabel }
    : { main: 'start' };
}

/**
 * A machine whose shots are imported: "Import brew" before the start with
 * "Start timer" beside it, so the time by hand stays possible (V5 T8 point
 * 1); an imported shot is only saved, as "Start" would start it again.
 */
function shotImportButtons(
  _input: BrewBarInput,
  _phase: BrewBarPhase,
  _tare: BrewBarSide[],
): BrewBarButtons | undefined {
  if (_input.imported && _phase !== 'running') {
    return {
      phase: 'done',
      side: _input.rating ? ['rate'] : [],
      main: 'save',
    };
  }
  if (_input.importOffered && _phase === 'before') {
    return {
      phase: _phase,
      side: [..._tare, 'timer', ...(_input.hasTime ? ['reset' as const] : [])],
      main: 'import',
    };
  }
  return undefined;
}

/** What the running brew can take beside tare. */
function takeNow(_input: BrewBarInput): BrewBarSide[] {
  return [
    ...(_input.scale && _input.ignoreOffered ? ['ignore' as const] : []),
    ...(_input.bloom ? ['bloom' as const] : []),
    ...(_input.drip ? ['drip' as const] : []),
  ];
}

/** "0:24", "12:05", "1:02:03": the clock of the main button, whole seconds. */
export function brewBarClock(_seconds: number): string {
  return clockText(_seconds, { hours: true });
}

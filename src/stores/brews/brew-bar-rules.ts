/**
 * The buttons of the bar "Brewing" at the foot of the brew form (V5 T5/T6):
 * always one line, the main button last. Pure, so the live view and the
 * import of a shot show the same buttons for the same state.
 */

import type {
  BrewAction,
  BrewBusy,
  BrewState,
} from '../../brew-session/brew-session';
import type { MeasureSources } from '../../brew-session/rules/measure-sources';
import type {
  BrewBarAction,
  BrewBarButtons,
  BrewBarLabel,
  BrewBarMark,
  BrewBarPhase,
  BrewBarSide,
} from '../../interfaces/brew/brew-bar';
import { clockText } from '../core/clock-text';

/** What the bar shows its buttons from. */
export interface BrewBarInput {
  /** The brew runs or is over. */
  readonly started: boolean;
  /** One that is over goes on from there: not one that is back beside a scale that was tared since. */
  readonly canResume: boolean;
  readonly running: boolean;
  /** The timer holds a time, e.g. of a brew that is edited. */
  readonly hasTime: boolean;
  /** The timer waits for the weight on the scale to start. */
  readonly listening: boolean;
  /** The app waits for the machine to report the shot started at it. */
  readonly awaitsShot: boolean;
  readonly scale: boolean;
  readonly canTare: boolean;
  /** The first weight on the scale starts the brew, not the tap (startTriggers). */
  readonly waitsForScale: boolean;
  /** The name of the machine the shot is started at, which reports it (shotStart). */
  readonly waitsForMachine?: string;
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
  _input: Pick<
    BrewBarInput,
    'started' | 'running' | 'listening' | 'awaitsShot'
  >,
): BrewBarPhase {
  // The timer runs from the tap on, in case the machine never reports.
  if (_input.awaitsShot) {
    return 'waiting';
  }
  if (_input.running) {
    return 'running';
  }
  if (_input.started) {
    return 'done';
  }
  return _input.listening ? 'waiting' : 'before';
}

/**
 * Before the start "Tare" · "Start" (without a scale only "Start"); where the
 * first weight starts the brew the main button waits for the scale, then
 * "Start now" with "Stop waiting" beside it. Where the shot is started at the
 * machine it waits for the machine, then "Stop waiting", and the timer can
 * still be started by hand.
 * While the timer runs "Done"; beside it what can be taken
 * now: tare, ignoring the weight, bloom and first drip time while their
 * field is still open. After "Done" "Save", beside it reset, resume and the
 * rating. No button disappears that the timer offered before: reset and
 * resume stay reachable. A machine whose shots are imported offers "Import
 * brew" before the start and the start of the timer beside it; an imported
 * shot is saved with only the rating beside "Save".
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
          ...(_input.canResume ? ['resume' as const] : []),
          ...(_input.rating ? ['rate' as const] : []),
        ],
        main: 'save',
      };
    case 'waiting':
      return _input.awaitsShot
        ? { phase, side: [...tare, 'timer'], main: 'stopWaiting' }
        : { phase, side: [...tare, 'stopWaiting'], main: 'startNow' };
    default:
      return {
        phase,
        side: [...tare, ...(_input.hasTime ? ['reset' as const] : [])],
        ...mainBefore(_input),
      };
  }
}

/**
 * Whether "Save" stands in the head of the form: before the brew and while the
 * first weight is waited for. Once the timer ran, the bar saves. In the wait
 * for the machine it runs already, so a save would take the wait and the cup
 * for the brew.
 */
export function savesInHead(
  _buttons: Pick<BrewBarButtons, 'phase' | 'main'> | undefined,
): boolean {
  if (!_buttons) {
    return true;
  }
  const { phase, main } = _buttons;
  return phase === 'before' || (phase === 'waiting' && main !== 'stopWaiting');
}

/** The main button before the start. */
function mainBefore(
  _input: BrewBarInput,
): Pick<BrewBarButtons, 'main' | 'mainLabel'> {
  if (_input.waitsForScale) {
    return { main: 'waitForScale' };
  }
  if (_input.waitsForMachine) {
    return {
      main: 'waitForMachine',
      mainLabel: { params: { machine: _input.waitsForMachine } },
    };
  }
  return _input.startLabel
    ? { main: 'start', mainLabel: _input.startLabel }
    : { main: 'start' };
}

/**
 * A machine whose shots are imported: "Import brew" before the start, and
 * beside it the timer, by hand or from the first weight on; an imported shot
 * is only saved, as "Start" would start it again.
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
      side: [
        ..._tare,
        _input.waitsForScale ? 'waitForScale' : 'timer',
        ...(_input.hasTime ? ['reset' as const] : []),
      ],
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

/** What the bar of a brew goes by besides the state and the offers of its session. */
export interface BrewBarFacts extends Pick<
  BrewBarInput,
  'importOffered' | 'startLabel'
> {
  /** These two as the session tells them. */
  readonly sources: Pick<MeasureSources, 'weight' | 'kind'>;
  readonly busy: BrewBusy | null;
  /**
   * There is a scale for the brew that can be tared, connected or not: before the start
   * the session does not know one that is away.
   */
  readonly canTare: boolean;
  /**
   * The seconds of each mark that was set in this brew, as its field shows them. A time
   * that was only taken over from an earlier brew is none.
   */
  readonly marks: Readonly<Partial<Record<BrewBarMark, number>>>;
  /** The name of the machine at which the shot is started. */
  readonly machine?: string;
  /** It counts down to a brew that saves itself. */
  readonly savesItself?: boolean;
}

/** In the order in which they come in a brew. */
const MARKS: readonly BrewBarMark[] = ['bloom', 'drip'];

/** What a button asks of the session. "Save" and "Import brew" ask something of the form. */
const ASKS: Readonly<Partial<Record<BrewBarAction, BrewAction>>> = {
  tare: 'tare',
  timer: 'start',
  waitForScale: 'waitForScale',
  stopWaiting: 'stopWaiting',
  bloom: 'bloom',
  drip: 'firstDrip',
  resume: 'resume',
  start: 'start',
  waitForMachine: 'waitForMachine',
  startNow: 'startNow',
  finish: 'finish',
};

/** What to press in the session for a button of barOf(), undefined where the form acts. */
export function sessionActionOf(button: BrewBarAction): BrewAction | undefined {
  return ASKS[button];
}

/**
 * The bar of the new brew form and its live view: of what the session offers, always the
 * same few buttons in the same places. All else, as a reset, is in the menu of the form.
 * "Start now" and "Done" need no look at `offers`: every wait and every running brew has
 * them.
 */
export function barOf(
  state: BrewState,
  offers: ReadonlySet<BrewAction>,
  facts: BrewBarFacts,
): BrewBarButtons {
  const { phase } = state;
  const offered = <B extends BrewBarSide>(...buttons: B[]): B[] =>
    buttons.filter((button) => offers.has(ASKS[button]));
  switch (phase) {
    case 'before':
      return withTare({ phase, ...startOf(offers, facts) }, offers, facts);
    case 'waiting':
      return withTare(
        { phase, side: offered('stopWaiting'), main: 'startNow' },
        offers,
        facts,
      );
    case 'starting':
      return {
        phase,
        side: offered('stopWaiting'),
        main: 'start',
        held: facts.busy ?? { why: 'start' },
      };
    case 'running':
      return withMarks(
        withTare({ phase, side: [], main: 'finish' }, offers, facts),
        offered(...MARKS),
        facts,
      );
    case 'done':
      // A stored or an imported shot. It can be recorded anew, but not by a tap here.
      if (state.shot.stoppedBy === null) {
        return { phase, side: [], main: 'save' };
      }
      return withTare(
        {
          phase,
          side: offered('resume'),
          main: 'save',
          ...(facts.savesItself && { mainLabel: { key: 'SAVE_NOW' } }),
        },
        offers,
        facts,
      );
  }
}

/** Which button starts the brew, or why none does yet. */
function startOf(
  offers: ReadonlySet<BrewAction>,
  { importOffered, startLabel, machine, busy }: BrewBarFacts,
): Omit<BrewBarButtons, 'phase'> {
  // Offered beside the others where the first weight is set to start a brew.
  const byWeight = offers.has('waitForScale');
  if (importOffered) {
    const byHand = offers.has('start') ? (['timer'] as const) : [];
    return { side: byWeight ? ['waitForScale'] : byHand, main: 'import' };
  }
  if (byWeight) {
    return { side: [], main: 'waitForScale' };
  }
  if (offers.has('waitForMachine')) {
    return {
      side: [],
      main: 'waitForMachine',
      ...(machine && { mainLabel: { params: { machine } } }),
    };
  }
  if (offers.has('start')) {
    return {
      side: [],
      main: 'start',
      ...(startLabel && { mainLabel: startLabel }),
    };
  }
  return { side: [], main: 'start', held: busy ?? { why: 'machine' } };
}

/**
 * "Tare" first. While the scale is away it keeps its place, or the others would move. A
 * machine that weighs the brew itself leaves nothing to tare.
 */
function withTare(
  bar: BrewBarButtons,
  offers: ReadonlySet<BrewAction>,
  { canTare, sources }: BrewBarFacts,
): BrewBarButtons {
  const side: BrewBarSide[] = ['tare', ...bar.side];
  if (offers.has('tare')) {
    return { ...bar, side };
  }
  const keepsItsPlace = canTare && sources.weight !== 'machine';
  return keepsItsPlace ? { ...bar, side, blocked: ['tare'] } : bar;
}

/**
 * The marks that can be set, `open`, or are set. Beside "Tare" is room for one: the bloom
 * as long as it is open, then the first drip.
 */
function withMarks(
  bar: BrewBarButtons,
  open: readonly BrewBarMark[],
  { marks, sources }: BrewBarFacts,
): BrewBarButtons {
  const all = MARKS.filter(
    (mark) => open.includes(mark) || marks[mark] !== undefined,
  );
  const one = open.includes('bloom') ? 'bloom' : all.at(-1);
  const shown = bar.side.includes('tare')
    ? all.filter((mark) => mark === one)
    : all;
  const set = shown.filter((mark) => !open.includes(mark));
  const times = set.map((mark) => [mark, brewBarClock(marks[mark])] as const);
  return {
    ...bar,
    side: [...bar.side, ...shown],
    ...(set.length > 0 && { times: Object.fromEntries(times) }),
    ...(shown.includes('bloom') &&
      sources.kind.espresso && { preinfusion: true }),
  };
}

/** "0:24", "12:05", "1:02:03": the clock of the main button, whole seconds. */
export function brewBarClock(_seconds: number): string {
  return clockText(_seconds, { hours: true });
}

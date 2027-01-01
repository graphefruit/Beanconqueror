/**
 * Where a brew stands for the bar. It waits for the scale or the machine to start it, and
 * is starting from the tap to its first second.
 */
export type BrewBarPhase =
  'before' | 'waiting' | 'starting' | 'running' | 'done';

/** A button beside the main button. */
export type BrewBarSide =
  | 'tare'
  | 'ignore'
  | 'bloom'
  | 'drip'
  | 'reset'
  | 'resume'
  | 'rate'
  | 'timer'
  | 'waitForScale'
  | 'stopWaiting';

/** The main button, which fills the rest of the line. */
export type BrewBarMain =
  | 'start'
  | 'waitForMachine'
  | 'waitForScale'
  | 'startNow'
  | 'stopWaiting'
  | 'finish'
  | 'save'
  | 'import';

export type BrewBarAction = BrewBarSide | BrewBarMain;

/** The times that the bar takes of a running brew. */
export type BrewBarMark = Extract<BrewBarSide, 'bloom' | 'drip'>;

export interface BrewBarButtons {
  readonly phase: BrewBarPhase;
  readonly side: readonly BrewBarSide[];
  readonly main: BrewBarMain;
  /** What the main button says instead of its plain word, or what it names. */
  readonly mainLabel?: Partial<BrewBarLabel>;
  /** They keep their place, but cannot be pressed: "Tare" while the scale is away. */
  readonly blocked?: readonly BrewBarSide[];
  /** The main button cannot be pressed and says what has to be waited for. */
  readonly held?: BrewBarHold;
  /** Marks that are set, as text: their button shows it and leads to its correction. */
  readonly times?: Readonly<Partial<Record<BrewBarMark, string>>>;
  /** The bloom is that of an espresso, its pre-infusion. */
  readonly preinfusion?: boolean;
}

/** A brew that its form has been told to save: it is being stored, or it is stored. */
export type SaveProgress = 'runs' | 'done';

/** What a brew waits for before it can start, or before it does. */
export interface BrewBarHold {
  /** 'start' where nobody says more than that the brew is starting. */
  readonly why: 'machine' | 'scale' | 'delay' | 'start';
  /** The text for it, where there is one of its own. */
  readonly key?: string;
  readonly secondsLeft?: number;
}

/** The start of a machine that names what it starts ("Start P1"). */
export interface BrewBarLabel {
  readonly key: string;
  readonly spokenKey: string;
  readonly params: Readonly<Record<string, unknown>>;
}

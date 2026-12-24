/** Where a brew stands for the bar; it waits for the scale or the machine to start it. */
export type BrewBarPhase = 'before' | 'waiting' | 'running' | 'done';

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

export interface BrewBarButtons {
  readonly phase: BrewBarPhase;
  readonly side: readonly BrewBarSide[];
  readonly main: BrewBarMain;
  /** What the main button says instead of its plain word, or what it names. */
  readonly mainLabel?: Partial<BrewBarLabel>;
}

/** The start of a machine that names what it starts ("Start P1"). */
export interface BrewBarLabel {
  readonly key: string;
  readonly spokenKey: string;
  readonly params: Readonly<Record<string, unknown>>;
}

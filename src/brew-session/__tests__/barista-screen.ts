import type { StopProgram } from '../../stores/preparations/stop-weight-rules';

/** The programs of a Sanremo YOU; M is the one by hand. */
export type Program = Exclude<StopProgram, 'single'>;

/** What the page says of the last shot. */
export interface LastShot {
  /** Undefined where the page says that it is not known. */
  readonly program: Program | undefined;
  readonly grams: number;
  readonly gramsPerSecond: number;
  readonly seconds: number;
  readonly millilitres: number;
}

/** What the page tells of the machine to whoever looks for a fault, as it is written there. */
export interface Diagnosis {
  /** The time of day the machine reported last. */
  readonly lastContact: string;
  readonly temperature: string;
  readonly pressure: string;
  readonly wifi: string;
  /** Seconds each program runs on after its stop. */
  readonly lags: Readonly<Record<Program, string>>;
}

/**
 * The page of the barista mode as its user sees and uses it, in its words and
 * without how it looks: a page that is built anew answers the same questions.
 */
export interface BaristaScreen {
  /** Whether it says that the machine and the scale are connected. */
  connections(): { readonly machine: boolean; readonly scale: boolean };
  /** Taps the button that connects the machine again. */
  connectMachineAgain(): Promise<void>;
  /** Whether it offers to look for a scale. */
  offersScale(): boolean;
  /** Taps the button that looks for a scale. */
  lookForScale(): Promise<void>;
  /** Opens the menu to connect and disconnect Bluetooth devices. */
  openDeviceMenu(): Promise<void>;
  /** Tells that only one of the two cups of a shot is on the scale. */
  weighOneOfTwoCups(): Promise<void>;

  /** The grams each program is stopped at. */
  weights(): Readonly<Record<Program, number | undefined>>;
  typeWeight(program: Program, grams: number): Promise<void>;
  /** The millilitres each program is set to at the machine. */
  volumes(): Readonly<Record<Program, number | undefined>>;
  /** The program that is marked as the one that runs. */
  runningProgram(): Program | undefined;

  /** Undefined before the first shot. */
  lastShot(): LastShot | undefined;

  /** Shows the graph with its values, or hides it again. */
  toggleGraph(): Promise<void>;
  /** The grams beside the graph, as they stand there; undefined while it is hidden. */
  liveWeight(): string | undefined;

  /** Shows the diagnosis with a long press on the machine, or hides it again. */
  toggleDiagnosis(): Promise<void>;
  /** Undefined while it is hidden. */
  diagnosis(): Diagnosis | undefined;
}

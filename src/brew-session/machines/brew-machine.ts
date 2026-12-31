import type { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import type { MachineStopCause } from '../rules/machine-stop-rules';
import type { ScaleReading } from '../rules/scale-reading';
import type { WeightStopTarget } from '../rules/weight-stop';

/** What a machine measures at one moment. A value it does not send is left out. */
export interface MachineFrame {
  /** Bar. */
  readonly pressure?: number;
  /** Degrees Celsius. */
  readonly temperature?: number;
  /** Degrees Celsius it is set to brew with; told once. */
  readonly targetTemperature?: number;
  /** Grams, as a scale reports them. */
  readonly weight?: ScaleReading;
  /** Grams per second. */
  readonly flow?: number;
  /** What went through it: millilitres, and millilitres per second. */
  readonly water?: { readonly volume: number; readonly flow: number };
}

/** The shot a machine reports, as far as it says which one. */
export interface ReportedShot {
  readonly program?: StopProgram;
  /** Name of the profile it brews. */
  readonly profile?: string;
}

/** Gets what a machine does while a brew listens to it. */
export interface MachineListener {
  frame(frame: MachineFrame): void;
  /**
   * A shot began, started by the app or at the machine; the key of what to say
   * where the brew begins with it.
   */
  shotStarted(shot: ReportedShot, key: string): void;
  shotEnded(): void;
  /**
   * It could not be reached when the brew began to listen, so no report is to
   * be waited for. It is looked for on, and all is told as ever once it answers.
   */
  unreachable(): void;
  /**
   * It was away when the brew began to listen, see isAway(), and answers: all is told
   * as ever from now on, also the shot that runs by then. Not to a brew that goes on.
   */
  reachable?(): void;
  /** It answers no more, and there are no frames until it does again. */
  lost(): void;
  /** Something the user has to know; the key of its text. It is nothing the brew has to act on. */
  notice(key: string): void;
  /**
   * It is there, and the shot is still to come, by the app or by somebody at the
   * machine, so the brew begins with shotStarted(); the key of what to say
   * meanwhile, if there is something.
   */
  awaitsShot?(key?: string): void;
  /**
   * The start that was asked for had to wait and can go out only now, so nothing that was
   * timed and measured since belongs to the shot. The brew gets ready as for any other
   * start and begins anew. Resolves then, and says whether the start may go out: not where
   * the brew was stopped, reset or left meanwhile.
   */
  startsLate?(): Promise<boolean>;
  /**
   * A line for the note of the brew, which puts its time before it: what the machine was
   * told. `taken` rejects where the machine did not take that, and the line then says so.
   */
  note?(line: string, taken: Promise<unknown>): void;
}

/** What became of a stop. Only some machines confirm one, the others leave it at `sent`. */
export type MachineStopResult =
  | 'confirmed'
  | 'sent'
  | 'failed'
  | 'notConnected'
  | 'connectionLost'
  /**
   * Nothing was sent: the app cannot stop this machine, or it saw no shot,
   * and the same command would start one.
   */
  | 'notRunning'
  /** The brew was left before the stop could go out. */
  | 'aborted';

/**
 * A machine as a brew uses it. It wraps the driver, which is connected and
 * released by who opened it, owns the polling and reports through a listener.
 * It knows no brew and no text. What a machine can do at all stands in
 * MACHINE_CAPABILITIES.
 */
export interface BrewMachine {
  readonly type: PreparationDeviceType;
  /**
   * Its connection has broken since the form opened, and nobody looks for it until
   * a brew listens. Only of a machine whose driver tells that before.
   */
  isAway?(): boolean;
  /**
   * Starts the shot the user chose at it. Only for a machine the app starts.
   * Who listens by then hears what becomes of it, so a brew listens first.
   * Rejects when the machine did not take the start; the listener has the
   * notice for the user by then. One that has to wait for the stop of the shot
   * before goes out late, see startsLate(), and never once a stop or the end of
   * the brew comes meanwhile.
   */
  start(): Promise<void>;
  /** The start was asked for and has to wait: what shows or is weighed by then is none of its shot. */
  startWaits?(): boolean;
  /**
   * Listens until the returned function is called; a connection that opens
   * after that starts nothing. What becomes of a start or a stop is told also
   * after the end, by notice() and note().
   *
   * A brew that is `resumed` reads on. It is told neither the begin of the shot
   * it belongs to nor an end that came before; the next shot is reported as
   * ever.
   */
  listen(listener: MachineListener, resumed: boolean): () => void;
  /**
   * Only for a machine the app stops. A brew may ask at any time, and again: a
   * machine that stands is never started by it, and the stop of a shot goes out
   * once. Only when the machine may brew on after it, the next call sends it
   * again. So does a call from before that showed, where a stop too many does no
   * harm. A brew therefore asks once at the weight and not with each reading.
   */
  stop(cause: MachineStopCause): Promise<MachineStopResult>;
  /** That of the shot that runs; null while the app stops nothing by weight. */
  weightStop(): WeightStopTarget | null;
  /**
   * What a machine that reports its shots shows at this moment, also a rinse,
   * which has no program; undefined while it stands. Who listens hears of a
   * change only with the next look at it.
   */
  runningShot?(): ReportedShot | undefined;
  /**
   * What it measures at this moment, also where no brew listens and no shot runs: as its driver
   * holds it, without a word to the machine. Undefined while nothing is known, as its connection
   * is away. Only of a machine that reports all the time. A Xenia has to be asked for each value,
   * and its driver holds those of the last shot.
   */
  standing?(): MachineFrame | undefined;
  /**
   * Its shot was told to stop, and its connection is away. Nobody hears of the end
   * then, so only the coffee shows it. Of a machine that reports its shots.
   */
  endsUnseen?(): boolean;
  /**
   * Whether its shot goes on although nothing presses, as in the pause of a script.
   * Only of a machine that reports no shots but can be asked; false without an answer.
   */
  brewsOn?(): Promise<boolean>;
  /** The first drip fell, seconds into the brew. Only the first call of a shot counts. */
  firstDrip?(seconds: number): Promise<void>;
  /** The coffee in the cup after a shot the app stopped. */
  finalWeight?(grams: number): void;
}

/** What a machine asks the brew each time it needs it, as it changes while the form is open. */
export interface MachineOptions<Choice> {
  /** What the user chose at the machine; undefined while the brew has nothing of it. */
  readonly choice: () => Readonly<Choice> | undefined;
}

/** The same for a machine on which a brew can end that was begun with another method. */
export interface LateMachineOptions<Choice> extends MachineOptions<Choice> {
  /** Gets what becomes of a start or a stop as long as nobody has listened yet. */
  readonly notice: MachineListener['notice'];
}

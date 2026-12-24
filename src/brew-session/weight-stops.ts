import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import { roundedNumber } from '../stores/core/rounded-number';
import type { StopProgram } from '../stores/preparations/stop-weight-rules';
import type { FlowRecorder } from './flow-recorder';
import type { BrewMachine } from './machines/brew-machine';
import { predictStop, type WeightStopTarget } from './rules/weight-stop';

/** The weight that stops a shot, and the machine it stops. */
interface ShotTarget extends WeightStopTarget {
  readonly machine: PreparationDeviceType;
}

/** What the part of a machine says of it now; null where no weight stops it. */
function targetOf(machine: BrewMachine): ShotTarget | null {
  const stop = machine.weightStop();
  return stop ? { ...stop, machine: machine.type } : null;
}

/** What the stops ask the brew each time they need it, so that none of it is kept twice. */
export interface WeightStopsOptions {
  /** What uses its machine, undefined without one, see MachineLink. */
  readonly machine: () => BrewMachine | undefined;
  /** Each program of its machine stops at a weight of its own. */
  readonly barista: () => boolean;
  /** See MachineLink. */
  readonly shotIsToCome: () => boolean;
  readonly mayStopAt: (grams: number) => boolean;
  /** See scaleHasSettled(). */
  readonly settled: () => boolean;
  /** The user has the brew ignore the scale, so its last weight counts on. */
  readonly ignored: () => boolean;
  /** It has read a scale, which can be away by now. */
  readonly hasScale: () => boolean;
  readonly scaleType: () => string;
  /** It gets what was worked out with each weight, from which the lag is learned. */
  readonly recorder: Pick<
    FlowRecorder,
    'accepted' | 'now' | 'readingsPerSecond' | 'prediction'
  >;
}

/** Whoever runs the brew. */
export interface WeightStopsListener {
  /** The shot has to end now, at the `grams` that are held for it; it weighs `weight`. Told once. */
  due(by: 'machine', grams: number, weight: number): void;
  /** The program of a barista shot, as soon as the machine names it. */
  named(program: StopProgram): void;
}

/**
 * The weight at which the shot of a brew ends. It is held for the whole shot: what is typed
 * while the coffee flows may be there only in part, and a scale that breaks off changes
 * nothing. With each weight it works out whether the shot has to end.
 */
export class WeightStops {
  /**
   * What the weights are compared with: null where none stops the shot, undefined until its
   * machine is there and, in the barista mode, has named its program.
   */
  private held: ShotTarget | null | undefined;
  private shotProgram: StopProgram | undefined;

  constructor(
    private readonly options: WeightStopsOptions,
    private readonly brew: WeightStopsListener,
  ) {}

  /**
   * The one a shot of the barista mode is stored with: the first that the machine names, as
   * its weight and its lag stop the shot. For a place it names none.
   */
  public get program(): StopProgram | undefined {
    return this.shotProgram;
  }

  /**
   * Grams at which the program of a barista shot is stopped, 0 for one without a weight;
   * undefined until the machine names it, for a shot that has no scale, and in the form.
   */
  public get programWeight(): number | undefined {
    const { barista, hasScale } = this.options;
    return barista() && this.held !== undefined && hasScale()
      ? (this.held?.grams ?? 0)
      : undefined;
  }

  /** The app holds a weight for the machine of the shot, for its stop or for a script. */
  public get machineHasWeight(): boolean {
    return !!this.held;
  }

  /**
   * The brew begins or goes on: its shot is stopped at the weight that is set now. One of
   * the barista mode gets its weight with its program.
   */
  public hold(): void {
    if (!this.options.barista()) {
      this.held = this.asSet();
    }
  }

  /** The same for a machine that was not there yet by then. */
  public holdIfNone(): void {
    if (this.held === undefined) {
      this.hold();
    }
  }

  /**
   * With each report of the machine. A barista shot is the first program that it names, and
   * with that it has the weight and the lag that stop it. Another one that somebody begins
   * in the same recording changes nothing of it.
   */
  public nameShot(machine: BrewMachine): void {
    if (!this.options.barista() || this.shotProgram) {
      return;
    }
    const program = machine.runningShot?.()?.program;
    if (program) {
      this.shotProgram = program;
      this.held = targetOf(machine);
      this.brew.named(program);
    }
  }

  /** The recording is thrown away, and its shot with it. */
  public forget(): void {
    this.shotProgram = undefined;
    this.held = undefined;
  }

  /** With each weight of a brew that runs, before it is recorded. */
  public follow(weight: number): void {
    const { held } = this;
    const { mayStopAt, shotIsToCome } = this.options;
    if (!held || shotIsToCome() || !this.stillStops(held)) {
      return;
    }
    if (this.isReached(weight, held) && mayStopAt(held.grams)) {
      this.brew.due('machine', held.grams, weight);
    }
  }

  /**
   * The app stops the shot that runs, or has just run, at a weight. The script that a
   * Xenia can run there instead counts as well.
   */
  public isStoppedAtWeight(): boolean {
    return !!this.held && this.stillStops(this.held);
  }

  /** Whether the shot has to end at this weight; what that follows from is kept with the brew. */
  public isReached(weight: number, target: WeightStopTarget): boolean {
    const { ignored, recorder, scaleType, settled } = this.options;
    const { accepted, now, readingsPerSecond } = recorder;
    if (!settled() || accepted.length === 0) {
      return false;
    }
    const grams = ignored() ? accepted.at(-1).weight : weight;
    const { hit, sample } = predictStop(
      { weight: roundedNumber(grams, 1), unixTime: now },
      accepted,
      readingsPerSecond,
      target,
    );
    recorder.prediction(sample, scaleType());
    return hit;
  }

  /** The weight that is set for the shot now; undefined while the brew has no machine. */
  private asSet(): ShotTarget | null | undefined {
    const machine = this.options.machine();
    return machine && targetOf(machine);
  }

  /**
   * In the form the stop can be taken back while the shot runs, or a method with another
   * machine chosen. Another weight, which may be typed only in part by now, counts for the
   * next shot.
   */
  private stillStops({ machine }: ShotTarget): boolean {
    return this.options.barista()
      ? this.options.machine() !== undefined
      : this.asSet()?.machine === machine;
  }
}

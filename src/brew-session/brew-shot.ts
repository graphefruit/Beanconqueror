import type { BrewFlow } from '../classes/brew/brewFlow';
import { wholeSecondPauseStart } from '../stores/brews/timer-pause-rules';
import type { BrewParts } from './brew-parts';
import type { LoadedShot, Shot } from './brew-session';
import type { MachineLink } from './machine-link';
import type { ReadingPath } from './reading-path';
import type { StopCause } from './rules/machine-stop-rules';
import type { ClockTime } from './rules/timer-status';

/** What the shot asks the brew each time it needs it. */
export interface BrewShotOptions {
  /** The clock of the brew counts them. */
  readonly withMilliseconds: () => boolean;
  /** The seconds of bloom and first drip, 0 for one that was not taken. */
  readonly marks: () => readonly number[];
}

/** Those that have a piece of the shot. With none of them a device can be told anything. */
type PartsOfShot = Pick<
  BrewParts,
  | 'brewEnd'
  | 'clock'
  | 'measuredValues'
  | 'recorder'
  | 'replaceRecording'
  | 'sources'
  | 'weightStops'
> & {
  readonly machineLink: Pick<MachineLink, 'forget' | 'notes' | 'takeNotes'>;
  readonly readingPath: Pick<
    ReadingPath,
    'resumed' | 'takeLastAmount' | 'takeWaited'
  >;
};

const NO_TIME: ClockTime = { seconds: 0, milliseconds: 0 };

/**
 * The shot of a brew as a whole. Several parts have a piece of what is recorded of it. As it ends,
 * or another one takes its place, each of them has to do its share. What the devices are told of
 * that is said by whoever runs the brew.
 */
export class BrewShot {
  constructor(
    private readonly parts: PartsOfShot,
    private readonly options: BrewShotOptions,
  ) {}

  /**
   * As it is by now. Only reads, so whoever throws the brew away tells the measured values before,
   * see MeasuredValues.
   */
  public soFar(
    stoppedBy: StopCause | null = this.parts.brewEnd.stoppedBy(),
  ): Shot {
    const {
      clock,
      machineLink,
      measuredValues,
      recorder,
      sources,
      weightStops,
    } = this.parts;
    return {
      measured: { ...measuredValues.measured(), time: clock.now() },
      flow: recorder.flow,
      averageFlow: recorder.averageFlow(),
      stoppedBy,
      beganAt: clock.beganAt(),
      endedAt: Date.now(),
      suppliers: sources(),
      program: weightStops.program,
      target: weightStops.stopNow() ?? undefined,
      machineNotes: machineLink.notes,
    };
  }

  /** The one of its stop, which is asked for once, as it brings what the brew teaches. */
  public atItsEnd(): Shot {
    const lesson = this.parts.weightStops.takeLesson();
    return { ...this.soFar(), ...(lesson && { lesson }) };
  }

  /**
   * Nothing more is measured of it, but for a weight that has ended it and is recorded only after
   * this. Its clock stands by then.
   *
   * @param hasWaited no shot had shown in the wait for its machine
   */
  public ends(cause: StopCause, hasWaited: boolean): void {
    const { brewEnd, clock, measuredValues } = this.parts;
    const { readingPath, recorder, weightStops } = this.parts;
    brewEnd.stopped(cause);
    weightStops.stop();
    if (hasWaited) {
      readingPath.takeWaited();
    }
    recorder.openPause(this.pauseStart());
    readingPath.takeLastAmount();
    measuredValues.stopped(clock.now());
  }

  /** It is recorded further, and what ends it next counts, as does the weight that is set by now. */
  public goesOn(): void {
    const { brewEnd, measuredValues, readingPath } = this.parts;
    const { recorder, weightStops } = this.parts;
    brewEnd.forget();
    recorder.closePause();
    readingPath.resumed();
    measuredValues.resumed();
    weightStops.resume();
  }

  /**
   * Another one takes its place, or none: a stored or an imported one, or one that was thrown
   * away. One that `canGoOn` does so from where it was.
   */
  public show(
    shot: LoadedShot | undefined,
    canGoOn: boolean,
  ): Shot | undefined {
    this.clear(shot?.flow);
    if (!shot) {
      return undefined;
    }
    const { brewEnd, clock, machineLink } = this.parts;
    const { measuredValues, recorder, weightStops } = this.parts;
    const { measured, stoppedBy = null, machineNotes = [] } = shot;
    const { time = NO_TIME } = measured;
    measuredValues.take(measured);
    machineLink.takeNotes(machineNotes);
    weightStops.noteAsTaught(recorder.flow);
    clock.load(time, { beganAt: shot.beganAt, canGoOn });
    if (stoppedBy !== null) {
      brewEnd.stopped(stoppedBy);
      weightStops.show(shot);
    }
    if (canGoOn) {
      recorder.openPause(this.pauseStart(), shot.endedAt);
    }
    return {
      ...shot,
      flow: recorder.flow,
      averageFlow: shot.averageFlow ?? recorder.averageFlow(),
      stoppedBy,
      machineNotes,
    };
  }

  /** Nothing of it is left, and only that graph lies there, if there is one. */
  public clear(flow?: BrewFlow): void {
    const { brewEnd, clock, machineLink, weightStops } = this.parts;
    weightStops.forget();
    this.parts.replaceRecording(flow);
    brewEnd.forget();
    machineLink.forget();
    clock.reset();
  }

  private pauseStart(): number {
    const { marks, withMilliseconds } = this.options;
    const { seconds, milliseconds } = this.parts.clock.now();
    return withMilliseconds()
      ? seconds + milliseconds / 1000
      : wholeSecondPauseStart(seconds, marks());
  }
}

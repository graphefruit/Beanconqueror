import type { ISettings } from '../interfaces/settings/iSettings';
import {
  followPressure,
  hasShotEndedByPressure,
  hasShotEndedByWeight,
  heaviestCup,
  isOverWithMachine,
  isPressed,
  NEVER_WENT_ON,
  NO_WEIGHT,
  shotEndMinimumWeight,
  type PressureCourse,
} from '../stores/brews/shot-end-rules';
import type { BrewMode } from './brew-modes';
import type { FlowRecorder } from './flow-recorder';
import type { BrewMachine } from './machines/brew-machine';
import type { StopCause } from './rules/machine-stop-rules';
import type { MeasureSources } from './rules/measure-sources';

/** What the user has set about the end of a shot. */
export type EndSettings = Pick<
  ISettings,
  | 'bluetooth_scale_espresso_stop_on_no_weight_change'
  | 'bluetooth_scale_espresso_stop_on_no_weight_change_min_flow'
  | 'pressure_threshold_stop_shot_active'
  | 'pressure_threshold_stop_shot_bar'
>;

/** What a machine can tell of the end of its shot besides reporting it. */
export type EndingMachine = Pick<
  BrewMachine,
  'brewsOn' | 'endsUnseen' | 'runningShot'
>;

/** What the end asks the brew each time it needs it, so that none of it is kept twice. */
export interface MeasuredEndOptions {
  /** Whole seconds of the clock of the brew. */
  readonly seconds: () => number;
  /** That clock runs. */
  readonly runs: () => boolean;
  /** It waits for a shot that somebody starts at its machine; the clock runs already. */
  readonly awaitsShot: () => boolean;
  readonly mode: Pick<BrewMode, 'shots' | 'endsAbove'>;
  /** Who measures each value, and which of them can end the shot, see BrewSources. */
  readonly sources: () => MeasureSources;
  /** The user has the brew ignore the scale, so its last weight counts on. */
  readonly ignored: () => boolean;
  /** Grams of coffee in the filter. */
  readonly dose: () => number;
  /** Grams at which the program of a barista shot is stopped, see WeightStops. */
  readonly programWeight: () => number | undefined;
  readonly settings: () => EndSettings;
  /** What uses its machine, undefined without one, see MachineLink. */
  readonly machine: () => EndingMachine | undefined;
  /** Stands for one listening to that, see MachineLink. */
  readonly listening: () => object | undefined;
  /** It has reported the end of the shot, see BrewEnd. */
  readonly machineHasEnded: () => boolean;
  readonly recorder: Pick<FlowRecorder, 'flow' | 'quietMs'>;
}

/** Whoever runs the brew. */
export interface MeasuredEndListener {
  /** The brew is over. */
  ends(cause: StopCause): void;
  /** Something that the user has to know, as nothing else shows it; the key of its text. */
  notice(key: string): void;
}

/**
 * Whether a brew is over by what is measured of it: nothing flows onto its scale any more, its
 * pressure is gone, or its machine is done and nothing drips. Each reading that can say so is
 * told here once it is recorded.
 */
export class MeasuredEnd {
  /** So that the fall of the pressure ends the brew, and nothing else does. */
  private course: PressureCourse = 'toRise';
  /** Of this recording, see heaviestCup(). */
  private heaviest = NO_WEIGHT;
  private wentOn = NEVER_WENT_ON;
  /** The listening in which the machine was asked whether it brews on, until it answers. */
  private askedIn: object | undefined;

  constructor(
    private readonly options: MeasuredEndOptions,
    private readonly brew: MeasuredEndListener,
  ) {}

  public weighed(): void {
    const { weight } = this.options.recorder.flow;
    this.heaviest = heaviestCup(
      this.heaviest,
      weight.at(-1).actual_weight,
      weight.length - 1,
    );
    if (this.machineIsDone()) {
      this.withMachine();
    } else if (this.options.sources().endBy.weight && this.isFlowGone()) {
      this.brew.ends('flowEnded');
    }
  }

  public pressed(bar: number): void {
    this.follow(bar);
    if (this.isPressureGone()) {
      void this.withPressure(bar);
    }
  }

  /**
   * The brew is over once its machine is done and nothing drips any more. To call with the end
   * that the machine reports and with each tick after that: nobody may read it any more by then,
   * and the scale may say nothing.
   */
  public withMachine(): void {
    const { machineHasEnded, mode, recorder, runs, seconds } = this.options;
    const { flow, quietMs } = recorder;
    const weighed = this.isWeighed();
    const isOver = isOverWithMachine(flow.weight, flow.realtimeFlow, {
      machineIsDone: this.machineIsDone(),
      running: runs(),
      weighed,
      quietMs,
      minFlow: this.leastFlow(),
      brewTime: seconds(),
      wentOn: this.wentOn,
    });
    if (!isOver) {
      return;
    }
    this.brew.ends(machineHasEnded() ? 'machineEnded' : 'flowEnded');
    if (mode.shots === 'series' && !weighed) {
      this.brew.notice('PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED');
    }
  }

  /** The brew goes on after a pause, at first without pressure, and with a coffee that stands still. */
  public resumed(): void {
    const { recorder, seconds } = this.options;
    this.course = 'toRise';
    this.wentOn = {
      // The files of the first graphs lack the series.
      weights: recorder.flow.weight?.length ?? 0,
      seconds: seconds(),
    };
  }

  /** Another recording begins. A stored one that the brew goes on in counts as well. */
  public recordingChanged(): void {
    const { weight, pressureFlow } = this.options.recorder.flow;
    this.course = 'toRise';
    this.wentOn = NEVER_WENT_ON;
    // The files of the first graphs lack some of the series, a damaged one some of the samples.
    for (const sample of pressureFlow ?? []) {
      this.follow(sample?.actual_pressure);
    }
    this.heaviest = (weight ?? []).reduce(
      (before, sample, i) => heaviestCup(before, sample?.actual_weight, i),
      NO_WEIGHT,
    );
  }

  private follow(bar: number): void {
    this.course = followPressure(
      this.course,
      bar,
      this.options.settings().pressure_threshold_stop_shot_bar,
    );
  }

  /** The machine has told so, or it was told to stop and nobody hears of its end. */
  private machineIsDone(): boolean {
    const { machine, machineHasEnded } = this.options;
    return machineHasEnded() || machine()?.endsUnseen?.() === true;
  }

  /** The scale of the brew is there, and what it says goes into the brew. */
  private isWeighed(): boolean {
    const { ignored, sources } = this.options;
    const { weight, away } = sources();
    return weight === 'scale' && !away.includes('scale') && !ignored();
  }

  /** With no more g/s than that the settings call a coffee dry. */
  private leastFlow(): number {
    return this.options.settings()
      .bluetooth_scale_espresso_stop_on_no_weight_change_min_flow;
  }

  /** Whether nothing flows onto the scale any more, so that an espresso is over. */
  private isFlowGone(): boolean {
    const {
      awaitsShot,
      dose,
      ignored,
      mode,
      programWeight,
      recorder,
      seconds,
      settings,
    } = this.options;
    // Ignored, the weight stands still although the coffee flows on.
    if (awaitsShot() || ignored()) {
      return false;
    }
    // The machine of a series says whether it still brews: no coffee is dry as long as it does.
    const machine =
      mode.shots === 'series' ? this.options.machine() : undefined;
    if (machine?.runningShot?.()) {
      return false;
    }
    const { weight, realtimeFlow } = recorder.flow;
    return hasShotEndedByWeight(weight, realtimeFlow, {
      stopOnSteadyWeight:
        settings().bluetooth_scale_espresso_stop_on_no_weight_change,
      minFlow: this.leastFlow(),
      brewTime: seconds(),
      wentOn: this.wentOn,
      heaviest: this.heaviest,
      minimumWeight: shotEndMinimumWeight(
        dose(),
        mode.endsAbove === 'target',
        programWeight(),
      ),
      // A machine that stopped ends the shot below the minimum weight.
      endsBelowMinimumWeight: () => machine !== undefined,
    });
  }

  private isPressureGone(): boolean {
    const { awaitsShot, recorder, seconds, settings, sources } = this.options;
    if (awaitsShot() || !sources().endBy.pressure) {
      return false;
    }
    const {
      pressure_threshold_stop_shot_active: active,
      pressure_threshold_stop_shot_bar: thresholdBar,
    } = settings();
    return hasShotEndedByPressure(recorder.flow.pressureFlow, {
      active,
      thresholdBar,
      brewTime: seconds(),
      course: this.course,
    });
  }

  /**
   * At a high threshold the machine still presses with its last value. Without any
   * pressure the brew ends only once a machine that can tell does not brew on.
   */
  private async withPressure(bar: number): Promise<void> {
    if (isPressed(bar)) {
      this.brew.ends('pressureEnded');
      return;
    }
    const listening = this.options.listening();
    const machine = listening && this.options.machine();
    if (machine?.brewsOn) {
      if (this.askedIn === listening) {
        return;
      }
      this.askedIn = listening;
      const brewsOn = await machine.brewsOn();
      // That can take seconds: the brew may be over by then, or the pressure back.
      if (this.options.listening() !== listening) {
        return;
      }
      this.askedIn = undefined;
      if (brewsOn || !this.isPressureGone()) {
        return;
      }
    }
    this.brew.ends('pressureEnded');
  }
}

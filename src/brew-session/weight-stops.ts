import { computed, signal, untracked } from '@angular/core';

import type { BrewFlow } from '../classes/brew/brewFlow';
import type { PreparationDeviceType } from '../enums/preparationDevice/preparationDeviceType';
import type { BrewByWeightWebhookConfig } from '../interfaces/settings/iSettings';
import { roundedNumber } from '../stores/core/rounded-number';
import type { StopProgram } from '../stores/preparations/stop-weight-rules';
import {
  webhookLag,
  webhookLearns,
  webhookTarget,
} from '../stores/settings/settings-rules';
import type { BrewMode } from './brew-modes';
import type { LoadedShot, Shot, WeightStop } from './brew-session';
import type { FlowRecorder } from './flow-recorder';
import type { BrewMachine } from './machines/brew-machine';
import { lagLesson, stoppedByWeight, type LagLesson } from './rules/lag-lesson';
import {
  endsAtWeight,
  endsItself,
  type ChosenMachine,
} from './rules/machine-capabilities';
import { scaleHasSettled } from './rules/weight-filter';
import {
  predictStop,
  staysBelow,
  type WeightStopTarget,
} from './rules/weight-stop';

/** The weight that stops a shot, and the machine it stops. */
interface ShotTarget extends WeightStopTarget {
  readonly machine: PreparationDeviceType;
}

/**
 * What a view gets to see of the weight: until the start the one that is set, then the one that is
 * held, and once the shot is over that of its stop.
 */
type ShownStop = 'asSet' | 'asHeld' | { readonly atItsEnd: WeightStop | null };

/** What the part of a machine says of it now; null where no weight stops it. */
function targetOf(machine: BrewMachine): ShotTarget | null {
  const stop = machine.weightStop();
  return stop ? { ...stop, machine: machine.type } : null;
}

function taughtTo(
  of: 'machine' | 'webhook',
  lesson: LagLesson | undefined,
): Shot['lesson'] {
  return lesson && { ...lesson, of };
}

/** What the stops ask the brew each time they need it, so that none of it is kept twice. */
export interface WeightStopsOptions {
  /** What uses its machine, undefined without one, see MachineLink. */
  readonly machine: () => BrewMachine | undefined;
  readonly chosen: () => ChosenMachine | undefined;
  readonly shotIsToCome: () => boolean;
  readonly mayStopAt: (grams: number) => boolean;
  readonly mode: Pick<BrewMode, 'stopWeight' | 'webhook' | 'cup'>;
  /** Its clock runs. */
  readonly runs: () => boolean;
  /** From its start to its stop: the clock runs, or is about to. */
  readonly records: () => boolean;
  /** The settings of the webhook without how it is called. */
  readonly webhook: () =>
    | Pick<
        BrewByWeightWebhookConfig,
        | 'active'
        | 'url'
        | 'defaultTargetWeight'
        | 'predictiveMode'
        | 'learnedLagTime'
      >
    | undefined;
  /** Grams of the beverage: before the start those that are typed, which the webhook stops at. */
  readonly beverage: () => number;
  /** Whole seconds of its clock. */
  readonly seconds: () => number;
  /** The user has the brew ignore the scale, so its last weight counts on. */
  readonly ignored: () => boolean;
  /** It has read a scale, which can be away by now. */
  readonly hasScale: () => boolean;
  /** One weighs it now, so it is known what has dripped since the stop. */
  readonly weighs: () => boolean;
  readonly scaleType: () => string;
  /** It gets what was worked out with each weight, from which the lag is learned. */
  readonly recorder: Pick<
    FlowRecorder,
    'accepted' | 'flow' | 'now' | 'readingsPerSecond' | 'prediction'
  >;
}

/** Whoever runs the brew. */
export interface WeightStopsListener {
  /**
   * The shot has to end now, at the `grams` that are held for the machine or the webhook; it
   * weighs `weight` by then. The webhook is due once in a brew, the machine only while
   * mayStopAt() says so.
   */
  due(by: 'machine' | 'webhook', grams: number, weight: number): void;
  /** The program of a barista shot, as soon as the machine names it. */
  named(program: StopProgram): void;
}

/**
 * The weights at which the shot of a brew ends. The app stops its machine at one, and where
 * neither the app nor the machine ends the shot, the webhook, e.g. of a smart plug, does at
 * the other. With each weight of the brew it is worked out whether one of them has to.
 *
 * Both are held from the start on. What is typed while the coffee flows may be there only in
 * part, the amount of the brew takes the place of what was typed before it, and a scale that
 * breaks off changes nothing.
 */
export class WeightStops {
  /**
   * What the weights are compared with: null where none stops the shot, undefined until its
   * machine is there and, in the barista mode, has named its program.
   */
  private readonly held = signal<ShotTarget | null | undefined>(undefined);
  private readonly webhookGrams = signal(0);
  private readonly shown = signal<ShownStop>('asSet');
  private shotProgram: StopProgram | undefined;
  /** In the brew that began last. */
  private isWebhookCalled = false;
  /** The recording that gave its lesson on the lag. */
  private taughtBy: BrewFlow | undefined;
  /** The shot is still to come, or the cup that was put on the scale by then is not tared yet. */
  private cupWeighsIn = false;

  /**
   * Where the app ends the shot: before its start as that is set, then as it is held, and once it
   * is over as it was at the stop. Null where nothing does.
   */
  public readonly stopsAt = computed(() => this.stopNow(), {
    equal: (a, b) => a?.grams === b?.grams && a?.by === b?.by,
  });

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
    return this.isOfProgram() &&
      this.held() !== undefined &&
      this.options.hasScale()
      ? (this.held()?.grams ?? 0)
      : undefined;
  }

  /**
   * Grams that are held for the webhook, 0 where it takes no part. They stay until the next
   * start, also after a reset.
   */
  public get webhookWeight(): number {
    return this.webhookGrams();
  }

  /** The brew begins, and its shot ends at what is set now. */
  public start(): void {
    this.shown.set('asHeld');
    this.hold();
    this.isWebhookCalled = false;
    this.webhookGrams.set(this.webhookAsSet());
    this.cupWeighsIn = this.options.shotIsToCome();
  }

  /** The brew goes on: another weight counts for its machine by now, but the webhook is called once. */
  public resume(): void {
    this.shown.set('asHeld');
    this.hold();
  }

  /**
   * The brew stops. Where its shot was to end stays as it is by now, whatever is set for the next
   * one, until the brew goes on or is thrown away.
   */
  public stop(): void {
    this.shown.set({ atItsEnd: untracked(() => this.stopNow()) });
  }

  /**
   * What stopsAt() tells a view, but worked out anew, for the shot of the brew: the old form
   * changes a weight without a signal, so a view can have the one of before.
   */
  public stopNow(): WeightStop | null {
    const shown = this.shown();
    if (typeof shown === 'object') {
      return shown.atItsEnd;
    }
    const isHeld = shown === 'asHeld';
    const forMachine = isHeld ? this.stillHeld() : this.asSet();
    if (forMachine) {
      return { grams: forMachine.grams, by: 'machine' };
    }
    const forWebhook = isHeld ? this.heldForWebhook() : this.webhookAsSet();
    return forWebhook > 0 ? { grams: forWebhook, by: 'webhook' } : null;
  }

  /** The scale is read, perhaps anew: the machine may not have been there yet as the brew began. */
  public holdIfNone(): void {
    if (this.held() === undefined) {
      this.hold();
    }
  }

  /**
   * With each report of the machine. A barista shot is the first program that it names, and
   * with that it has the weight and the lag that stop it. Another one that somebody begins
   * in the same recording changes nothing of it.
   */
  public nameShot(machine: BrewMachine): void {
    if (!this.isOfProgram() || this.shotProgram) {
      return;
    }
    const program = machine.runningShot?.()?.program;
    if (program) {
      this.shotProgram = program;
      this.held.set(targetOf(machine));
      this.brew.named(program);
    }
  }

  /** One that was thrown away is shown again: where it was to end, and its program. */
  public show({
    program,
    target,
  }: Pick<LoadedShot, 'program' | 'target'>): void {
    this.shotProgram = program;
    this.shown.set({ atItsEnd: target ?? null });
  }

  /** The recording is thrown away, and its shot with it. */
  public forget(): void {
    this.shotProgram = undefined;
    this.held.set(undefined);
    this.shown.set('asSet');
  }

  /**
   * What the brew that has stopped teaches about the lag. It does so once: after "Resume" it goes
   * on as the same recording, also where its scale was away the first time.
   */
  public takeLesson(): Shot['lesson'] {
    const { recorder, weighs } = this.options;
    const { flow } = recorder;
    const lesson = this.lessonOf(flow);
    if (lesson === undefined || flow === this.taughtBy) {
      return undefined;
    }
    this.noteAsTaught(flow);
    return weighs() ? lesson() : undefined;
  }

  /**
   * This recording teaches nothing about the lag any more, as one that is stored has done so when it
   * was brewed. One that its weight has not stopped still can: it may go on.
   */
  public noteAsTaught(recording: BrewFlow): void {
    if (stoppedByWeight(recording)) {
      this.taughtBy = recording;
    }
  }

  /**
   * With each weight, before it is recorded. The machine comes first: where its stop ends
   * the brew, the webhook has nothing to end any more.
   */
  public follow(weight: number): void {
    this.followForMachine(weight);
    const { recorder, shotIsToCome } = this.options;
    this.cupWeighsIn =
      shotIsToCome() ||
      (this.cupWeighsIn && !staysBelow(this.webhookGrams(), recorder.accepted));
    this.followForWebhook(weight);
  }

  /**
   * The app stops the shot that runs, or has just run, at a weight. The script that a
   * Xenia can run there instead counts as well.
   */
  public isStoppedAtWeight(): boolean {
    return this.stillHeld() !== undefined;
  }

  /**
   * The webhook has nothing to stop then, with what is chosen now. While the brew runs, only
   * the weight counts that the app holds for its shot: one that is set meanwhile stops the
   * next one.
   */
  public machineEndsShot(): boolean {
    const { chosen, records } = this.options;
    const machine = chosen();
    return (
      endsAtWeight(machine) &&
      (!records() || this.isStoppedAtWeight() || endsItself(machine))
    );
  }

  /** Grams at which the webhook stops the brew as it is set now, 0 where it does not. */
  public webhookAsSet(): number {
    const { beverage, mode, webhook } = this.options;
    return webhookTarget({
      webhook: webhook(),
      baristaMode: !mode.webhook,
      machineEnds: this.machineEndsShot(),
      quantity: beverage(),
    });
  }

  /**
   * Undefined where nobody learns from such a brew. The frames of a machine go on after its stop,
   * those of the webhook end with its call, so what the scale has weighed last is the cup then.
   */
  private lessonOf(flow: BrewFlow): (() => Shot['lesson']) | undefined {
    if (this.shotProgram) {
      return () => taughtTo('machine', lagLesson(flow));
    }
    const { mode, webhook } = this.options;
    const isLearning = webhookLearns({
      webhook: webhook(),
      baristaMode: !mode.webhook,
      called: this.isWebhookCalled,
      machineHadWeight: !!this.held(),
      frames: flow.brewbyweight?.length ?? 0,
    });
    const cup = flow.weight?.at(-1)?.actual_weight;
    return isLearning && typeof cup === 'number'
      ? () => taughtTo('webhook', lagLesson(flow, cup))
      : undefined;
  }

  /** Each program of the machine has a weight of its own, as in the barista mode. */
  private isOfProgram(): boolean {
    return this.options.mode.stopWeight === 'ofProgram';
  }

  /** Such a shot gets its weight with its program. */
  private hold(): void {
    if (!this.isOfProgram()) {
      this.held.set(this.asSet());
    }
  }

  /** The weight that is set for the shot now; undefined while the brew has no machine. */
  private asSet(): ShotTarget | null | undefined {
    const machine = this.options.machine();
    return machine && targetOf(machine);
  }

  /** The weight of the machine, unless it stops the shot no more. */
  private stillHeld(): ShotTarget | undefined {
    const held = this.held();
    return held && this.stillStops(held) ? held : undefined;
  }

  /** Not asked of machineEndsShot(): as the brew stops that goes by what is set for the next one. */
  private heldForWebhook(): number {
    return endsItself(this.options.chosen()) ? 0 : this.webhookGrams();
  }

  /**
   * In the form the stop can be taken back while the shot runs, or a method with another
   * machine chosen. Another weight, which may be typed only in part by now, counts for the
   * next shot.
   */
  private stillStops({ machine }: ShotTarget): boolean {
    return this.isOfProgram()
      ? this.options.machine() !== undefined
      : this.asSet()?.machine === machine;
  }

  private followForMachine(weight: number): void {
    const held = this.held();
    const { mayStopAt, runs, shotIsToCome } = this.options;
    if (!held || !runs() || shotIsToCome() || !this.stillStops(held)) {
      return;
    }
    // Before mayStopAt(), as the lag is learned from what is worked out after the stop, too.
    const isReached = this.workOut(weight, held);
    if (isReached && mayStopAt(held.grams)) {
      this.brew.due('machine', held.grams, weight);
    }
  }

  /**
   * A machine that ends the shot may come only now, so it is asked for with each weight. Only
   * a webhook that looks ahead writes into the recording what its lag is learned from.
   */
  private followForWebhook(weight: number): void {
    const { runs, webhook } = this.options;
    const grams = this.webhookGrams();
    if (
      !(grams > 0) ||
      this.isWebhookCalled ||
      this.cupWeighsIn ||
      !runs() ||
      this.machineEndsShot()
    ) {
      return;
    }
    const settings = webhook();
    const isReached = settings.predictiveMode
      ? this.workOut(weight, { grams, lag: webhookLag(settings), ahead: true })
      : weight >= grams;
    if (isReached) {
      this.isWebhookCalled = true;
      this.brew.due('webhook', grams, weight);
    }
  }

  /**
   * Works out whether the shot has to end at this weight. What that follows from goes into
   * the recording, as the lag is learned from it.
   */
  private workOut(weight: number, target: WeightStopTarget): boolean {
    const { ignored, mode, recorder, scaleType, seconds } = this.options;
    const { accepted, now, readingsPerSecond } = recorder;
    if (
      !scaleHasSettled(mode.cup.settleSeconds, seconds()) ||
      accepted.length === 0
    ) {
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
}

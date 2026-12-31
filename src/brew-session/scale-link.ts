import { computed, signal, untracked, type Signal } from '@angular/core';

import {
  timer as after,
  BehaviorSubject,
  EMPTY,
  filter,
  firstValueFrom,
  lastValueFrom,
  map,
  merge,
  scan,
  share,
  skip,
  Subject,
  Subscription,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  timeout,
  type Observable,
} from 'rxjs';

import {
  SCALE_TIMER_COMMAND,
  type BluetoothScale,
} from '../classes/devices/bluetoothDevice';
import { ScaleType } from '../classes/devices/types';
import { roundedNumber } from '../stores/core/rounded-number';
import { scaleJoinsRecording } from '../stores/settings/scale-role-rules';
import { DEVICE_SILENCE_MS } from './rules/deviceSilenceHint';
import type { ScaleReading } from './rules/scale-reading';
import type { ScaleEffect } from './rules/weight-filter';

/** Readings of 0 g or less that say a tare has worked. */
const ZERO_READINGS = 3;
/** With that many readings a brew starts even if the scale still shows the cup. */
const MOST_READINGS = 21;
/** So it does when the scale falls silent: some report only what changes. */
const LONGEST_SILENCE_MS = 3000;
/** One that also sends at rest does so more often than that, also a slow one. */
const MOST_BETWEEN_MS = 1500;
/** So many whole seconds of a brew without a weight, and one that also sends at rest is away. */
const QUIET_SECONDS = DEVICE_SILENCE_MS / 1000;
const NOTHING_REPEATED = { grams: Number.NaN, since: 0, at: 0 };
/** A Varia AKU still shows the cup once it has taken the commands after a tare. */
const VARIA_TARE_MS = 500;

/** What a link asks the app; never while it is made, as the settings can come later. */
export interface ScaleLinkOptions {
  /** The connected scale, null for none. */
  readonly scale: Signal<BluetoothScale | null>;
  /** The id of the scale the app looks for while none is connected, '' for none. */
  readonly awaitedScale: () => string;
  /**
   * Two scales are set up, so the other one can connect in the middle of a brew:
   * in place of this one, not beside it.
   */
  readonly twoScales: () => boolean;
  /** Milliseconds a scale needs for a command; '' stands for one that is gone. */
  readonly commandDelay: (scaleId: string) => number;
  /**
   * Whether the brew takes its weight from the scale. Beside a machine that
   * weighs itself it does not: the scale is read then, as beans are weighed on
   * it, but told nothing.
   */
  readonly isSource: () => boolean;
}

/** What is told of a scale that sends nothing: how it is called, and that some wait for a change. */
export type SilentScale = Pick<BluetoothScale, 'device_name' | 'getScaleType'>;

/** What someone wants to hear of the scale. */
export interface ScaleListener {
  readonly weight?: (reading: ScaleReading) => void;
  /** Of the second cell, which few scales have. */
  readonly secondWeight?: (reading: ScaleReading) => void;
  /** A button of its timer; null where one button starts and stops. */
  readonly button?: (command: SCALE_TIMER_COMMAND | null) => void;
  /** Someone tared it with its own button. */
  readonly tared?: () => void;
  /**
   * It is there, as far as the link was told, but has sent no weight within
   * DEVICE_SILENCE_MS since this listener began or, if that was later, since it
   * connected. The same where it has fallen silent in a recording, see secondPassed().
   */
  readonly silent?: (scale: SilentScale) => void;
}

/** Which of its commands setBack() sends. */
export interface SetBackSteps {
  readonly tare: boolean;
  readonly stopTimer: boolean;
  readonly resetTimer: boolean;
}

const ALL_STEPS: SetBackSteps = {
  tare: true,
  stopTimer: true,
  resetTimer: true,
};

/**
 * One scale of a brew: while the brew is open nothing else reads it or tells
 * it something. The link outlasts a lost connection, so whoever listens hears
 * the scale again once it is back.
 *
 * A second scale in use at the same time gets a link of its own, because tare,
 * hold, silence and the wait for a weight are about one scale.
 *
 * What can be awaited here resolves to false once the link is disposed of:
 * there is no brew left to go on with.
 */
export class ScaleLink {
  private readonly joinedSilent = signal(false);
  /** When the first weight of this connection came; undefined before that. */
  private readonly firstWeightAt = signal<number | undefined>(undefined);

  // All of the connected scale, also while the recording keeps another.
  public readonly connected = computed(() => !!this.options.scale());
  /** It is read and told something, which one that the recording does not keep is not. */
  public readonly readsConnected = computed(() => {
    const scale = this.options.scale();
    return !!scale && this.joins(scale);
  });
  /**
   * It connected in the middle of a recording, perhaps again, and has sent no
   * weight since, or has fallen silent in one: its own program can hang although
   * it is connected. What it weighed before is no weight of now. That holds until
   * its next one, however many recordings end and begin meanwhile.
   */
  public readonly unheard = this.joinedSilent.asReadonly();
  /** The brew lacks its weight then. Not beside a machine that weighs the brew itself. */
  public readonly leavesGap = computed(
    () => this.unheard() && this.options.isSource(),
  );
  /**
   * The brew has its weight from it. What is shown, said or decided by a weight
   * asks this: until its first one, a scale that came back is as good as away.
   */
  public readonly weighs = computed(
    () => this.readsConnected() && !this.unheard(),
  );
  /**
   * It has also sent a weight since it connected, whether something is recorded or
   * not. Some send only what changes, so a brew reckons with a silent one from the
   * start. What a machine is told asks this: it gives up its own limit for the
   * weight of the app, and with a silent scale nobody would stop its shot.
   */
  public readonly hasWeighed = computed(
    () => this.weighs() && this.firstWeightAt() !== undefined,
  );
  /** Not of one that is unheard: its driver says 0 g to a tare, whatever the scale does. */
  public readonly canTare = computed(
    () =>
      this.weighs() &&
      this.options.isSource() &&
      this.options.scale()?.supportsTaring === true,
  );
  /** While none is there, of the one that takes part in the recording. */
  public readonly twoWeights = computed(
    () =>
      (this.options.scale() ?? this.lastOfRecording())?.supportsTwoWeights ===
      true,
  );
  public readonly type = computed(() => this.options.scale()?.getScaleType());
  /** A recording keeps the scale it began with, until its release. */
  public readonly isHeld = computed(() => this.recordingScale() !== undefined);
  /** The recording has read a scale, which can be away by now. */
  public readonly inRecording = computed(() => !!this.lastOfRecording());

  /** The scale it reads: the connected one, but none while a recording keeps another. */
  private readonly source = new BehaviorSubject<BluetoothScale | null>(null);
  private readonly weight$ = this.fromSource((scale) =>
    scale.flowChange.pipe(filter(({ actual }) => this.passes(actual))),
  );
  private readonly secondWeight$ = this.fromSource(
    (scale) => scale.flowSecondChange,
  );
  private readonly button$ = this.fromSource((scale) =>
    scale.timerEvent.pipe(map((event) => event?.command ?? null)),
  );
  private readonly tared$ = this.fromSource((scale) => scale.tareEvent);
  /** Not shared like the others, so that each listener gets its own time. */
  private readonly silent$ = this.source.pipe(
    switchMap((scale) =>
      scale
        ? after(DEVICE_SILENCE_MS).pipe(
            takeUntil(this.weight$),
            map((): SilentScale => scale),
          )
        : EMPTY,
    ),
  );
  /** As in scaleJoinsRecording(): undefined without a recording, null for one without a scale. */
  private readonly recordingScale = signal<string | null | undefined>(
    undefined,
  );
  /** The connection it read last since the recording began. */
  private readonly lastOfRecording = signal<BluetoothScale | null>(null);
  private readonly fellSilent = new Subject<SilentScale>();
  /** The scales, by their id, that were heard to send also what has not changed. */
  private readonly sendAtRest = new Set<string>();
  /** The weight that the scale repeats, since when, and when it did so last. */
  private repeated = NOTHING_REPEATED;
  /** Seconds of the recording that have passed since the last weight. */
  private quietFor = 0;
  private waiting = Subscription.EMPTY;
  private firstWeight = Subscription.EMPTY;
  /** Tares that the driver has not answered yet; counted until the first weight of the scale. */
  private unanswered = 0;
  /** What this connection was not set back with, as a machine weighs the brew. */
  private leftOut: SetBackSteps | undefined;
  private lastTared: BluetoothScale | undefined;
  private loadTared = false;
  /** Whoever connects from then on has not been weighed yet, or not by this link. */
  private looked = false;
  private doubled = false;
  private readonly disposed = new BehaviorSubject(false);

  constructor(private readonly options: ScaleLinkOptions) {}

  /** The app tared the scale with something on it, so a vessel there no longer weighs in. */
  public get taredWithLoad(): boolean {
    return this.loadTared;
  }

  /**
   * Reads the scale that is connected now, where readsConnected() says so. To
   * call whenever one connected or went; it also happens when someone begins to
   * listen.
   *
   * One that connects later, or again, is smoothed from its first weight on: a
   * new connection knows nothing of the weights before, and from 0 g the coffee
   * in the cup would seem to flow back.
   */
  public followScale(): void {
    const source = this.readsConnected() ? this.options.scale() : null;
    if (source !== this.source.value) {
      if (this.doubled) {
        source?.setDoubleWeight(true);
      }
      if (this.looked) {
        source?.smoothFromNextWeight();
      }
      this.leftOut = undefined;
      this.repeated = NOTHING_REPEATED;
      this.source.next(source);
      this.awaitFirstWeight(!!source && this.recordingScale() !== undefined);
    }
    if (source && this.recordingScale() !== undefined) {
      this.lastOfRecording.set(source);
    }
    this.looked = true;
  }

  /**
   * To call when a recording starts and each time it goes on. Where two scales
   * are set up, only that of the recording is read until its release; one that
   * began without a scale takes the one that is there when it goes on. What the
   * scale was not set back with until then comes with the reset at the earliest.
   */
  public holdForRecording(): void {
    this.waiting.unsubscribe();
    this.leftOut = undefined;
    this.quietFor = 0;
    this.recordingScale.update(
      (kept) =>
        kept ??
        this.options.scale()?.device_id ??
        (this.options.awaitedScale() || null),
    );
    this.followScale();
    const scale = this.source.value;
    // The smoothed weight of an empty scale can still be that of what lay on it.
    if (scale && scale.getWeight() <= 0) {
      scale.resetSmoothedValue();
    }
  }

  /**
   * The recording is gone: whichever scale is connected is read. The double
   * weight of one of two cups does not pass to another scale; that of the
   * recording keeps it until doubleWeight() ends it.
   */
  public releaseRecording(): void {
    this.waiting.unsubscribe();
    this.recordingScale.set(undefined);
    this.lastOfRecording.set(null);
    this.doubled = false;
    this.followScale();
  }

  /**
   * Tells the listener what it asks for, until the returned function is called.
   *
   * A reading goes from one listener to the next in the order they were added,
   * waitFor() and settleAtZero() among them. Whoever is added by a reading hears
   * the next one; whoever is ended by it does not hear it any more. The brew
   * relies on this order:
   * - The watch over the cup of a barista shot (CupWatch) is the first, so that all
   *   others hear the 0 g of its tare before the reading it answers with that tare.
   * - The brew follows, which records the reading and shows it with its flow.
   * - Last is who waits for a weight to start it.
   */
  public read(listener: ScaleListener): () => void {
    this.followScale();
    const listening = new Subscription();
    const pass = <T>(stream: Observable<T>, on?: (told: T) => void) => {
      if (on) {
        listening.add(stream.subscribe(on));
      }
    };
    pass(this.weight$, listener.weight);
    pass(this.secondWeight$, listener.secondWeight);
    pass(this.button$, listener.button);
    pass(this.tared$, listener.tared);
    pass(merge(this.silent$, this.fellSilent), listener.silent);
    return () => listening.unsubscribe();
  }

  /** What the connected scale shows now, 0 g without one; no signal. */
  public weight(): number {
    return this.options.scale()?.getWeight() ?? 0;
  }

  /**
   * Milliseconds since the first weight of this connection, 0 before one; no signal. For
   * so long the scale has told all that has happened on it.
   */
  public heardFor(): number {
    const since = untracked(this.firstWeightAt);
    return since === undefined ? 0 : Date.now() - since;
  }

  /**
   * To call with each second of a recording that runs. A scale that also sends what has not
   * changed is as good as away once it is silent for five of them. Of the others nobody knows.
   * By seconds of the clock, not by the time that has passed: after a while in the background,
   * when nothing was heard, there is only one more.
   */
  public secondPassed(): void {
    const scale = this.source.value;
    this.quietFor++;
    if (
      this.quietFor > QUIET_SECONDS &&
      scale &&
      this.sendAtRest.has(scale.device_id) &&
      this.isHeld() &&
      !this.unheard() &&
      this.options.isSource()
    ) {
      // What flows until it is heard again has not come at once, as with a new connection.
      scale.smoothFromNextWeight();
      this.awaitFirstWeight(true);
      this.fellSilent.next(scale);
    }
  }

  public tare(): Promise<boolean> {
    return this.tellSource('TARE');
  }

  public timer(command: SCALE_TIMER_COMMAND): Promise<boolean> {
    return this.tellSource(command);
  }

  /**
   * What the scale is told when a brew opens and when it is reset, one after
   * the other. One that connects in the middle of it is left as it is, and a
   * recording that begins meanwhile, or runs already, is not disturbed. Beside a
   * machine that weighs the brew itself all of it waits for sourcesChanged().
   */
  public async setBack(steps = ALL_STEPS): Promise<boolean> {
    if (!this.options.isSource()) {
      this.leftOut = steps;
      return !this.disposed.value;
    }
    this.leftOut = undefined;
    return this.tellInTurn(steps);
  }

  /** All of it, after a brew that the scale has weighed, whoever weighs the next one. */
  public setBackAfterBrew(): Promise<boolean> {
    return this.tellInTurn(ALL_STEPS);
  }

  /**
   * To call when isSource() may answer otherwise, as after another method was
   * chosen. A scale that weighs the brew from now on is set back where that was
   * left out, unless it has connected anew since. What lies on it is not tared so
   * late: beans may be weighed there by now, and the start tares a cup.
   */
  public sourcesChanged(): Promise<boolean> {
    if (!this.needsSetBack()) {
      return Promise.resolve(!this.disposed.value);
    }
    const { leftOut } = this;
    return this.setBack({
      ...leftOut,
      tare: leftOut.tare && this.weight() <= 0,
    });
  }

  /** Whether sourcesChanged() has something to make up for; no signal. */
  public needsSetBack(): boolean {
    return !!this.leftOut && this.options.isSource();
  }

  /**
   * Tares the scale and waits until that shows, so that a brew begins at 0 g.
   * Whoever calls it asks before whether the scale can tare and shows anything
   * but 0 g. The wait always ends, but only after three seconds where no reading
   * comes: without a scale, or while the recording keeps another.
   */
  public async settleAtZero(): Promise<boolean> {
    this.followScale();
    const scale = this.options.scale();
    await this.tell(scale, 'TARE');
    await lastValueFrom(
      this.weight$.pipe(
        // One that connects meanwhile was not told to tare.
        filter(() => this.source.value === scale),
        scan(
          ({ readings, zeros }, { actual }) => ({
            readings: readings + 1,
            zeros: roundedNumber(actual, 1) <= 0 ? zeros + 1 : zeros,
          }),
          { readings: 0, zeros: 0 },
        ),
        takeWhile(
          ({ readings, zeros }) =>
            zeros < ZERO_READINGS && readings < MOST_READINGS,
        ),
        timeout({ each: LONGEST_SILENCE_MS, with: () => EMPTY }),
      ),
      { defaultValue: undefined },
    );
    return !this.disposed.value;
  }

  /**
   * To call before waitFor(), so that what was tared does not start the brew.
   * Only a Varia AKU gets more time until its readings show the last tare. All
   * others are taken to show it after their time for the command, also one whose
   * tare takes longer.
   */
  public async untilTareShows(): Promise<boolean> {
    if (this.lastTared?.getScaleType() === ScaleType.VARIA_AKU) {
      await this.pause(this.commandDelay() + VARIA_TARE_MS);
    }
    return !this.disposed.value;
  }

  /**
   * Calls `then` once with the first reading of at least `grams`, to a tenth of
   * a gram. `grams` is asked with each reading; while it gives none, no weight
   * counts.
   *
   * There is one wait at a time. It ends with the next one, with whatever starts
   * the brew or resets it, with the connection to the scale, or with the returned
   * function. Whoever calls it asks before whether the brew runs already.
   */
  public waitFor(grams: () => number, then: () => void): () => void {
    this.followScale();
    this.waiting.unsubscribe();
    const waiting = this.weight$
      .pipe(
        filter(({ actual }) => {
          const least = grams();
          return !!least && roundedNumber(actual, 1) >= least;
        }),
        take(1),
        takeUntil(this.source.pipe(skip(1))),
      )
      .subscribe(() => then());
    this.waiting = waiting;
    return () => waiting.unsubscribe();
  }

  /** Whether waitFor() still waits; no signal. */
  public waits(): boolean {
    return !this.waiting.closed;
  }

  /**
   * For one of two cups on the scale of the recording: from the next reading on
   * everyone hears twice the weight, also once the scale has come back.
   */
  public doubleWeight(doubled: boolean): void {
    this.doubled = doubled;
    this.source.value?.setDoubleWeight(doubled);
  }

  /** Does at the scale what the filter wants done there before the next reading. */
  public apply({ resetSmoothing }: ScaleEffect): void {
    if (resetSmoothing) {
      this.source.value?.resetSmoothedValue();
    }
  }

  /**
   * Ends the link for good, by whoever made it: nobody hears the scale any
   * more, it is told nothing, and whoever waits goes on at once.
   */
  public dispose(): void {
    this.doubleWeight(false);
    this.disposed.next(true);
    // Lets go of the scale first, which the end of the stream alone would not.
    this.source.next(null);
    this.source.complete();
  }

  private joins(scale: BluetoothScale): boolean {
    const recording = this.recordingScale();
    // The form asks canTare() before there are settings to ask for two scales.
    return (
      recording === undefined ||
      scaleJoinsRecording(recording, scale.device_id, this.options.twoScales())
    );
  }

  private awaitFirstWeight(joinsRecording: boolean): void {
    this.firstWeight.unsubscribe();
    this.unanswered = 0;
    this.firstWeightAt.set(undefined);
    this.joinedSilent.set(joinsRecording);
    if (joinsRecording) {
      // passes() notes it, which it only does while someone listens.
      this.firstWeight = this.weight$.pipe(take(1)).subscribe();
    }
  }

  /**
   * Whether anyone hears that weight. Most drivers answer a tare with 0 g
   * themselves, whatever the scale does, some only once the command is through:
   * that is no weight of the scale, and of an unheard one nobody hears it. To be
   * asked once for each weight, as it counts the answers.
   */
  private passes(grams: number): boolean {
    if (this.firstWeightAt() !== undefined) {
      this.noteSign(grams);
      return true;
    }
    if (grams === 0 && this.unanswered > 0) {
      this.unanswered--;
      return !this.unheard();
    }
    this.noteSign(grams);
    this.firstWeightAt.set(Date.now());
    this.joinedSilent.set(false);
    return true;
  }

  /** The scale has sent something. Once it has repeated that for long enough, it sends at rest. */
  private noteSign(grams: number): void {
    const now = Date.now();
    const { repeated } = this;
    this.quietFor = 0;
    if (grams !== repeated.grams || now - repeated.at > MOST_BETWEEN_MS) {
      this.repeated = { grams, since: now, at: now };
      return;
    }
    this.repeated = { ...repeated, at: now };
    if (now - repeated.since >= DEVICE_SILENCE_MS) {
      this.sendAtRest.add(this.source.value.device_id);
    }
  }

  /** What the scale reports: one subscription there, however many listen here. */
  private fromSource<T>(
    from: (scale: BluetoothScale) => Observable<T>,
  ): Observable<T> {
    return this.source.pipe(
      switchMap((scale) => (scale ? from(scale) : EMPTY)),
      share(),
    );
  }

  private async tellInTurn(steps: SetBackSteps): Promise<boolean> {
    const scale = this.options.scale();
    for (const [wanted, command] of [
      [steps.tare, 'TARE'],
      [steps.stopTimer, SCALE_TIMER_COMMAND.STOP],
      [steps.resetTimer, SCALE_TIMER_COMMAND.RESET],
    ] as const) {
      if (wanted && this.recordingScale() === undefined) {
        await this.tell(scale, command);
      }
    }
    return !this.disposed.value;
  }

  /** One beside a machine that weighs the brew itself is told nothing, and nobody waits for it. */
  private tellSource(command: SCALE_TIMER_COMMAND | 'TARE'): Promise<boolean> {
    return this.options.isSource()
      ? this.tell(this.options.scale(), command)
      : Promise.resolve(!this.disposed.value);
  }

  /**
   * Sends a command at once, and then gives the scale its time for it. Another
   * scale than that of the recording is told nothing.
   */
  private async tell(
    scale: BluetoothScale | null,
    command: SCALE_TIMER_COMMAND | 'TARE',
  ): Promise<boolean> {
    if (scale && this.joins(scale) && !this.disposed.value) {
      if (command === 'TARE') {
        this.lastTared = scale;
        this.loadTared ||= scale.supportsTaring && scale.getWeight() > 0;
        this.unanswered++;
        void scale.tare();
      } else {
        void scale.setTimer(command);
      }
    }
    await this.pause(this.commandDelay());
    return !this.disposed.value;
  }

  private commandDelay(): number {
    return this.options.commandDelay(this.options.scale()?.device_id ?? '');
  }

  private async pause(ms: number): Promise<void> {
    await firstValueFrom(
      merge(this.disposed.pipe(filter((over) => over)), after(ms)),
    );
  }
}

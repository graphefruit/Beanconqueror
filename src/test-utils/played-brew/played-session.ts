import { linkedSignal, untracked } from '@angular/core';

import {
  RecordedPressure,
  RecordedScale,
} from '../../brew-session/__tests__/recorded-devices';
import espresso from '../../brew-session/__tests__/recordings/espresso.json';
import filter from '../../brew-session/__tests__/recordings/filter.json';
import type {
  BrewAction,
  BrewSessionOptions,
  LoadedShot,
  Measured,
  Shot,
  WeightStop,
} from '../../brew-session/brew-session';
import {
  FlowRecorder,
  type ChartSink,
  type WeightSource,
} from '../../brew-session/flow-recorder';
import { firstDripReached } from '../../brew-session/rules/first-drip';
import type { ScaleReading } from '../../brew-session/rules/scale-reading';
import type { SensorReading } from '../../brew-session/rules/sensor-reading';
import { filterWeight } from '../../brew-session/rules/weight-filter';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { sourcesWith } from '../sources-with';
import { sameOffers, StandInSession, usualOffers } from '../stand-in-session';

/** What a device sent, `[ms, value]` from the start of its brew on. */
type Readings = readonly (readonly number[])[];

/** The recorded brews; a share of their grams leads to an amount that many brews have. */
const ESPRESSO = {
  grams: espresso.readings as Readings,
  bar: espresso.pressure as Readings,
  share: 36.4 / 34,
};
const POUR_OVER = {
  grams: filter.readings as Readings,
  bar: [[0, 0]] as Readings,
  share: 250 / 702,
};

/** About as often as real devices do. */
const SENDS_EVERY_MS = 100;
/** Grams, as the settings of a new installation have it. */
const FIRST_DRIP = 0.1;

const NOT_DRAWN: ChartSink = {
  appendSample: () => undefined,
  replaceLast: () => undefined,
  addPause: () => undefined,
  load: () => undefined,
};

function valueAt(readings: Readings, ms: number): number {
  const [, value] = readings.filter(([at]) => at <= ms).at(-1) ?? readings[0];
  return value;
}

/**
 * Plays a recorded brew to a screen as long as no session runs a real one: an
 * espresso with a scale and a pressure sensor, or a pour over on the scale. The
 * recorder of the app makes its curve and the filter of the app its weights, so
 * a view has as much to do as with real devices. It knows no machine and no
 * series of shots.
 */
export class PlayedSession extends StandInSession {
  public override readonly sources = linkedSignal(() =>
    sourcesWith({
      scale: true,
      pressureSensor: true,
      espresso: this.isEspresso(),
    }),
  );
  public override readonly stopsAt = linkedSignal<WeightStop | null>(() => {
    const { beverage } = this.options.plan();
    return this.isEspresso() && beverage > 0
      ? { grams: beverage, by: 'webhook' }
      : null;
  });
  public override readonly offers = linkedSignal<ReadonlySet<BrewAction>>(
    () => {
      const offers = usualOffers(this.state(), this.sources(), this.isLoaded());
      const marks = this.state().phase === 'running' ? this.openMarks() : [];
      return new Set([...offers, ...marks]);
    },
    { equal: sameOffers },
  );

  private readonly recorder: FlowRecorder;
  /** The devices that it hears. */
  public readonly scale = new RecordedScale();
  public readonly sensor = new RecordedPressure();
  private readonly reports: ReturnType<typeof setInterval>;
  private beganAt: number | undefined;
  /** What is still to be done, one after the other. */
  private readonly due: (() => void)[] = [];
  private isBusy = false;
  /** What the devices have sent last. */
  private weight: ScaleReading;
  private pressure: SensorReading;

  private readonly answers: Partial<Record<BrewAction, () => void>> = {
    start: () => this.begin(),
    finish: () => this.stop(),
    resume: () => this.goOn(),
    reset: () => this.reset(),
    tare: () => {
      void this.scale.tare();
      this.tell({ kind: 'tared', by: 'app' });
    },
    ignoreWeight: () => this.ignoreWeight(true),
    countWeight: () => this.ignoreWeight(false),
    bloom: () => this.mark('bloom'),
    firstDrip: () => this.mark('firstDrip'),
  };

  constructor(options: BrewSessionOptions) {
    super();
    this.options = options;
    this.recorder = new FlowRecorder(
      { seconds: () => this.clock.seconds(), now: () => Date.now() },
      options.chart ?? NOT_DRAWN,
    );
    this.scale.weightChange.subscribe((weight) => (this.weight = weight));
    this.sensor.pressureChange.subscribe((bar) => (this.pressure = bar));
    this.reports = setInterval(
      () => this.inTurn(() => this.hear()),
      SENDS_EVERY_MS,
    );
  }

  public override press(action: BrewAction): void {
    super.press(action);
    this.inTurn(() => {
      if (this.offers().has(action)) {
        this.answers[action]?.();
      }
    });
  }

  public override load(shot: LoadedShot | undefined): boolean {
    const isLoaded = super.load(shot);
    if (isLoaded) {
      this.recorder.load(shot?.flow ?? new BrewFlow());
      this.recorder.redraw();
    }
    return isLoaded;
  }

  public override reset(): void {
    super.reset();
    this.recorder.load(new BrewFlow());
    this.recorder.redraw();
    this.scale.put({ brew: 0 });
    void this.scale.tare();
    this.sensor.put(0);
  }

  public override dispose(): void {
    clearInterval(this.reports);
    super.dispose();
  }

  protected override recorded(): Partial<Shot> {
    return untracked(() => ({
      flow: this.recorder.flow,
      averageFlow: this.recorder.averageFlow(),
      suppliers: this.sources(),
      target: this.stopsAt() ?? undefined,
      beganAt: this.beganAt,
    }));
  }

  /** Has the weights of the second that is not over yet as well; "Resume" goes on from here. */
  protected override wholeShot(shot?: Partial<Shot>): Shot {
    const amount = this.recorder.lastAmount();
    const whole = super.wholeShot({
      measured: amount === undefined ? {} : this.amountOf(amount),
      endedAt: Date.now(),
      ...shot,
    });
    this.recorder.openPause(whole.measured.time.seconds);
    return whole;
  }

  private isEspresso(): boolean {
    return this.options.plan().style === PREPARATION_STYLE_TYPE.ESPRESSO;
  }

  /** The times that can still be taken; the scale finds the first drip of an espresso. */
  private openMarks(): BrewAction[] {
    const { wants } = this.options.plan();
    const { bloom, firstDrip } = this.measured();
    return [
      ...(wants.bloom && !bloom ? (['bloom'] as const) : []),
      ...(wants.firstDrip && !firstDrip && !this.isEspresso()
        ? (['firstDrip'] as const)
        : []),
    ];
  }

  /** Whoever hears of an event can press something: it waits until all of them are told. */
  private inTurn(work: () => void): void {
    this.due.push(work);
    if (this.isBusy) {
      return;
    }
    this.isBusy = true;
    untracked(() => {
      while (this.due.length > 0) {
        this.due.shift()();
      }
    });
    this.isBusy = false;
  }

  private begin(): void {
    if (this.clock.seconds() > 0) {
      this.tell({ kind: 'startRefused', why: 'lockedByDevice' });
      return;
    }
    this.recorder.load(new BrewFlow());
    this.recorder.redraw();
    this.beganAt = Date.now();
    this.start();
  }

  private goOn(): void {
    this.recorder.closePause();
    this.resume();
  }

  /** The devices send what is on them now. */
  private hear(): void {
    const runs = this.state().phase === 'running';
    if (runs) {
      this.moveOn();
    }
    this.scale.report();
    this.sensor.report();
    if (runs) {
      this.record();
    }
    const counted = this.recorder.accepted.at(-1)?.weight;
    this.send({
      weight: this.weight.actual,
      onScale: this.weight.actual,
      ...(this.isEspresso() && { pressure: this.pressure.actual }),
      ...(runs && {
        counted,
        flow: this.recorder.flow.realtimeFlow.at(-1)?.flow_value,
        averageFlow: this.recorder.averageFlow(),
      }),
    });
    if (runs) {
      this.follow(counted);
    }
  }

  /** Puts on the devices what they had at this moment of the recorded brew. */
  private moveOn(): void {
    const { grams, bar, share } = this.isEspresso() ? ESPRESSO : POUR_OVER;
    const at = this.clock.elapsed();
    this.scale.put({ brew: valueAt(grams, at) * share });
    this.sensor.put(valueAt(bar, at));
  }

  private record(): void {
    const source = { style: this.options.plan().style, scaleType: undefined };
    const taken = this.takenOf(this.weight, source);
    if (taken) {
      const { weight, isAmount } = this.recorder.weight(
        taken,
        source,
        this.weight.actual,
      );
      if (isAmount) {
        const amount = this.amountOf(weight);
        this.measured.update((measured) => ({ ...measured, ...amount }));
      }
    }
    if (this.isEspresso()) {
      this.recorder.pressure(this.pressure, false);
    }
  }

  /** What the brew takes of a weight: the one before again while the scale is ignored. */
  private takenOf(
    weight: ScaleReading,
    source: WeightSource,
  ): Partial<ScaleReading> | undefined {
    const state = this.state();
    if (state.phase === 'running' && state.weightIgnored) {
      return this.recorder.heldWeight(weight);
    }
    const { reading, effect } = filterWeight(weight, this.recorder.accepted, {
      ...source,
      maxRise: this.options.mode.cup.maxRise,
      settled: true,
      now: this.recorder.now,
    });
    if (effect.resetSmoothing) {
      this.scale.resetSmoothedValue();
    }
    return reading;
  }

  /** A weight tells the first drip, and the end where the plan has one to stop at. */
  private follow(weight: number | undefined): void {
    const { style, wants } = this.options.plan();
    if (
      firstDripReached({
        style,
        weight,
        threshold: FIRST_DRIP,
        seconds: this.clock.seconds(),
        wanted: () => wants.firstDrip && !this.measured().firstDrip,
        baristamode: false,
      })
    ) {
      this.mark('firstDrip', 'scale');
    }
    if (weight >= this.stopsAt()?.grams) {
      this.stop({ stoppedBy: 'weightReached' });
    }
  }

  private amountOf(grams: number): Measured {
    return this.isEspresso() ? { beverage: grams } : { water: grams };
  }
}

import { computed } from '@angular/core';

import { firstDripDetected } from '../stores/brews/brew-visibility-rules';
import type { AppOfBrew, BrewParts } from './brew-parts';
import type { BrewAction, BrewSessionOptions } from './brew-session';
import type { FormerFormSession } from './former-form';
import { brewOffers, sameOffers, type OfferFacts } from './rules/brew-offers';
import { holdsUpStart } from './rules/machine-capabilities';
import { shotStart, type StartCause } from './rules/start-rules';
import type { TakenTimes } from './taken-times';

/** The brew that somebody works in the app. */
export type WorkedBrew = Pick<
  FormerFormSession,
  | 'ignoreWeight'
  | 'progress'
  | 'reset'
  | 'resume'
  | 'start'
  | 'state'
  | 'stop'
  | 'stopWaiting'
  | 'waitForScale'
>;

export interface BrewActionsOptions extends Pick<
  BrewSessionOptions,
  'machine' | 'mode' | 'plan'
> {
  readonly times: TakenTimes;
  readonly logError: AppOfBrew['logError'];
  readonly ignored: () => boolean;
}

/** The one way in for all that somebody asks of a brew in the app, whatever view he uses. */
export class BrewActions {
  /** Nothing was brewed here yet: also beside a stored or an imported shot. */
  public readonly canBegin = computed(() => {
    const state = this.brew.state();
    return (
      state.phase === 'before' ||
      (state.phase === 'done' && state.shot.stoppedBy === null)
    );
  });

  public readonly offers = computed(() => brewOffers(this.facts()), {
    equal: sameOffers,
  });

  private readonly does: Readonly<Record<BrewAction, () => void>> = {
    start: () => this.start('button'),
    waitForMachine: () => this.start('button'),
    waitForScale: () =>
      this.noteFailure(this.brew.waitForScale(), 'Wait for the scale'),
    startNow: () => this.start('startNow'),
    stopWaiting: () => this.brew.stopWaiting(),
    finish: () => this.brew.stop('button'),
    resume: () => this.brew.resume('button'),
    reset: () => this.noteFailure(this.brew.reset(), 'Reset'),
    tare: () => this.tare(),
    ignoreWeight: () => this.brew.ignoreWeight(true),
    countWeight: () => this.brew.ignoreWeight(false),
    bloom: () => this.options.times.take('bloom', 'user'),
    firstDrip: () => this.options.times.take('firstDrip', 'user'),
    zeroPressure: () => this.parts.sensorLinks.zeroPressure(),
  };

  constructor(
    private readonly parts: BrewParts,
    private readonly brew: WorkedBrew,
    private readonly options: BrewActionsOptions,
  ) {}

  /** What is not offered by the time that all else is through does nothing. */
  public press(action: BrewAction): void {
    this.brew.progress.next(() => {
      if (this.offers().has(action)) {
        this.does[action]();
      }
    });
  }

  private facts(): OfferFacts {
    const { brew, options, parts } = this;
    const { machine, mode, plan } = options;
    const { phase } = brew.state();
    const { style, wants } = plan();
    const { bloom, firstDrip } = parts.measuredValues.measured();
    const { clock } = parts.sources();
    return {
      phase,
      canBegin: this.canBegin(),
      canGoOn: parts.clock.status().started,
      isSeries: mode.shots === 'series',
      looksForMachine: holdsUpStart(machine?.connection()),
      shotStart: shotStart(parts.machineLink.chosen()),
      startsByWeight: parts.triggers().scaleWeight,
      canTare: parts.scaleLink.canTare(),
      isWeighedByScale: parts.inReach().weight === 'scale',
      weightIsIgnored: options.ignored(),
      wantsBloom: wants.bloom && bloom === undefined,
      wantsFirstDrip: wants.firstDrip && firstDrip === undefined,
      findsFirstDrip: firstDripDetected(style, clock === 'weight'),
      canZeroPressure: parts.sensorLinks.canZeroPressure(),
    };
  }

  private start(by: StartCause): void {
    this.noteFailure(this.brew.start(by), 'Start');
  }

  private tare(): void {
    void this.parts.scaleLink.tare();
    this.brew.progress.tell({ kind: 'tared', by: 'app' });
  }

  /** Whoever presses goes by the state, which is that of before then. */
  private noteFailure(work: Promise<void>, what: string): void {
    work.catch((error: unknown) =>
      this.options.logError(`Brew - ${what} failed`, error),
    );
  }
}

import type { BrewAction, BrewState } from '../brew-session';
import type { ShotStart } from './start-rules';

/** What can be asked of a brew hangs on this. */
export interface OfferFacts {
  readonly phase: BrewState['phase'];
  /** Nothing was brewed here yet: also beside a stored or an imported shot. */
  readonly canBegin: boolean;
  /** It has stopped, and goes on from there. */
  readonly canGoOn: boolean;
  /** The machine of a series begins each shot. */
  readonly isSeries: boolean;
  readonly looksForMachine: boolean;
  /** Who starts the shot with what is chosen at the machine. */
  readonly shotStart: ShotStart;
  /** The first weight on the scale starts it. */
  readonly startsByWeight: boolean;
  readonly canTare: boolean;
  /** Its weight comes from a scale. */
  readonly isWeighedByScale: boolean;
  readonly weightIsIgnored: boolean;
  /** Its time is not taken yet, and wanted. */
  readonly wantsBloom: boolean;
  readonly wantsFirstDrip: boolean;
  /** The first drip needs no tap. */
  readonly findsFirstDrip: boolean;
  readonly canZeroPressure: boolean;
}

/** All that can be asked of a brew now. A bar shows a part of it; what is missing here does nothing. */
export function brewOffers(facts: OfferFacts): ReadonlySet<BrewAction> {
  const { phase } = facts;
  const runs = phase === 'running';
  const offered: Record<BrewAction, boolean> = {
    ...startOffers(facts),
    startNow: phase === 'waiting',
    stopWaiting: phase === 'waiting' || phase === 'starting',
    finish: runs,
    resume: phase === 'done' && facts.canGoOn && !facts.isSeries,
    // Also before the start: the scale asks for it at any time.
    reset: true,
    tare: phase !== 'starting' && facts.canTare,
    ignoreWeight: runs && facts.isWeighedByScale && !facts.weightIsIgnored,
    countWeight: runs && facts.weightIsIgnored,
    bloom: runs && facts.wantsBloom,
    firstDrip: runs && facts.wantsFirstDrip && !facts.findsFirstDrip,
    zeroPressure: facts.canZeroPressure,
  };
  return new Set(
    (Object.keys(offered) as BrewAction[]).filter((action) => offered[action]),
  );
}

function startOffers(
  facts: OfferFacts,
): Record<'start' | 'waitForMachine' | 'waitForScale', boolean> {
  const begins = facts.canBegin && !facts.isSeries && !facts.looksForMachine;
  return {
    start: begins && facts.shotStart !== 'machine',
    waitForMachine: begins && facts.shotStart === 'machine',
    waitForScale: begins && facts.startsByWeight,
  };
}

/** What a button for the start asks for that is always the same one, whatever starts the brew. */
export function startOffered(offers: ReadonlySet<BrewAction>): BrewAction {
  return (
    (['startNow', 'waitForMachine'] as const).find((start) =>
      offers.has(start),
    ) ?? 'start'
  );
}

/** So a view renders only once something else is offered. */
export function sameOffers(
  a: ReadonlySet<BrewAction>,
  b: ReadonlySet<BrewAction>,
): boolean {
  return a.size === b.size && [...a].every((action) => b.has(action));
}

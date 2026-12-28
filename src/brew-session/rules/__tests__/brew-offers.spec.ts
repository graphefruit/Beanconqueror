import type { BrewAction } from '../../brew-session';
import {
  brewOffers,
  sameOffers,
  startOffered,
  type OfferFacts,
} from '../brew-offers';

/** A new brew without a machine on a scale that can be tared. */
const NEW_BREW: OfferFacts = {
  phase: 'before',
  canBegin: true,
  canGoOn: false,
  isSeries: false,
  looksForMachine: false,
  shotStart: 'unseen',
  startsByWeight: false,
  canTare: true,
  isWeighedByScale: true,
  weightIsIgnored: false,
  wantsBloom: true,
  wantsFirstDrip: true,
  findsFirstDrip: false,
  canZeroPressure: false,
};
const RUNS: OfferFacts = { ...NEW_BREW, phase: 'running', canBegin: false };
const DONE: OfferFacts = { ...NEW_BREW, phase: 'done', canBegin: false };

/** The one table of what can be asked of a brew. */
describe('brewOffers', () => {
  const cases: readonly [
    what: string,
    facts: OfferFacts,
    offered: readonly BrewAction[],
  ][] = [
    ['before the brew', NEW_BREW, ['start', 'reset', 'tare']],
    [
      'where the app starts its machine',
      { ...NEW_BREW, shotStart: 'app' },
      ['start', 'reset', 'tare'],
    ],
    [
      'where the shot is started at the machine',
      { ...NEW_BREW, shotStart: 'machine' },
      ['waitForMachine', 'reset', 'tare'],
    ],
    [
      'where the first weight starts it',
      { ...NEW_BREW, startsByWeight: true },
      ['start', 'waitForScale', 'reset', 'tare'],
    ],
    [
      'while its machine is looked for',
      { ...NEW_BREW, looksForMachine: true, startsByWeight: true },
      ['reset', 'tare'],
    ],
    [
      'before a shot of a series, which its machine begins',
      { ...NEW_BREW, isSeries: true },
      ['reset', 'tare'],
    ],
    [
      'while it waits',
      { ...NEW_BREW, phase: 'waiting', canBegin: false },
      ['startNow', 'stopWaiting', 'reset', 'tare'],
    ],
    [
      'while its start gets ready',
      { ...NEW_BREW, phase: 'starting', canBegin: false },
      ['stopWaiting', 'reset'],
    ],
    [
      'while it runs',
      RUNS,
      ['finish', 'reset', 'tare', 'ignoreWeight', 'bloom', 'firstDrip'],
    ],
    [
      'while it runs and its times are taken, or found without a tap',
      { ...RUNS, wantsBloom: false, findsFirstDrip: true },
      ['finish', 'reset', 'tare', 'ignoreWeight'],
    ],
    [
      'while its weight is ignored',
      { ...RUNS, weightIsIgnored: true, wantsBloom: false },
      ['finish', 'reset', 'tare', 'countWeight', 'firstDrip'],
    ],
    [
      'while nothing weighs it, and its pressure can be set to zero',
      {
        ...RUNS,
        canTare: false,
        isWeighedByScale: false,
        canZeroPressure: true,
      },
      ['finish', 'reset', 'bloom', 'firstDrip', 'zeroPressure'],
    ],
    [
      'once it is over',
      { ...DONE, canGoOn: true },
      ['resume', 'reset', 'tare'],
    ],
    ['beside a shot that cannot go on', DONE, ['reset', 'tare']],
    [
      'beside a stored or an imported shot',
      { ...DONE, canBegin: true },
      ['start', 'reset', 'tare'],
    ],
    [
      'once a shot of a series is over',
      { ...DONE, canGoOn: true, isSeries: true },
      ['reset', 'tare'],
    ],
  ];
  for (const [what, facts, offered] of cases) {
    it(`says what can be asked ${what}`, () => {
      expect([...brewOffers(facts)].sort()).toEqual([...offered].sort());
    });
  }

  it('has one start for a button that is always there', () => {
    const start = (facts: Partial<OfferFacts>) =>
      startOffered(brewOffers({ ...NEW_BREW, ...facts }));
    expect(start({ startsByWeight: true })).toBe('start');
    expect(start({ shotStart: 'machine' })).toBe('waitForMachine');
    expect(start({ phase: 'waiting', canBegin: false })).toBe('startNow');
  });

  it('is the same as long as the same is offered', () => {
    const offers = brewOffers(NEW_BREW);
    expect(sameOffers(offers, brewOffers({ ...NEW_BREW }))).toBeTrue();
    expect(sameOffers(offers, brewOffers(DONE))).toBeFalse();
    expect(
      sameOffers(offers, brewOffers({ ...NEW_BREW, shotStart: 'machine' })),
    ).toBeFalse();
  });
});

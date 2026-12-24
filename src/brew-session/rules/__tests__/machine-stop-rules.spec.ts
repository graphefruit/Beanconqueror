import cupRemoved from '../../__tests__/recordings/cup-removed.json';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ChosenMachine } from '../machine-capabilities';
import {
  hasRunDry,
  machineStopFor,
  type BrewAtItsEnd,
  type StopCause,
} from '../machine-stop-rules';
import type { SeenWeight } from '../weight-filter';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2 } = PreparationDeviceType;

/** Each with a shot that the app starts. */
const MACHINES: readonly ChosenMachine[] = [
  SANREMO_YOU,
  METICULOUS,
  XENIA,
  MOVE2,
].map((type) => ({
  type,
  choice: {
    selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
    chosenProfileId: 'evening',
    scriptStartId: 1,
  },
}));

const asSeen = ([unixTime, weight]: readonly number[]): SeenWeight => ({
  unixTime,
  weight,
  reported: weight,
});
/** Weights with so many milliseconds between them, as the brew took them over from the scale. */
const weighed = (grams: readonly number[], every = 100): SeenWeight[] =>
  grams.map((weight, i) => asSeen([i * every, weight]));
const same = (grams: number, count: number) => Array<number>(count).fill(grams);
/** 0.15 g with each of `count` weights up to 36 g. */
const rising = (count: number) =>
  Array.from({ length: count }, (_, i) => 36 - (count - i) * 0.15);
const DRY = weighed([...rising(30), ...same(36, 12)]);
const isDry = (
  weights: readonly SeenWeight[],
  different: Partial<Pick<BrewAtItsEnd, 'heardFor' | 'minFlow'>> = {},
) => hasRunDry({ weights, heardFor: 30_000, minFlow: 0.1, ...different });

describe('hasRunDry', () => {
  it('says so once nothing has come into the cup for a second', () => {
    expect(isDry(DRY)).toBeTrue();
    // A drop falls now and then, and no scale is quite steady.
    const drops = [36, 36.1, 36.1, 36, 36.2, 36.2, 36.1, 36.2, 36.2, 36.2];
    expect(isDry(weighed([...rising(30), 36, ...drops]))).toBeTrue();
  });

  it('says so of a scale that sends once a second as well', () => {
    expect(isDry(weighed([30, 34, 36, 36, 36], 1000))).toBeTrue();
    const sixAtOnce = [30, 34, 36, 36, 36, 36].flatMap((grams, second) =>
      same(grams, 6).map((weight, i) =>
        asSeen([second * 1000 + i * 5, weight]),
      ),
    );
    expect(isDry(sixAtOnce)).withContext('six at once').toBeTrue();
  });

  it('does not while the weight still rises, unless that is what the settings call dry', () => {
    const slow = weighed(rising(40).map((grams) => grams / 2));
    expect(isDry(slow)).toBeFalse();
    expect(isDry(slow, { minFlow: 0.5 })).toBeTrue();
  });

  it('does not where the weight has fallen in the last three seconds, as when something was taken off', () => {
    const lay = (from: number, to: number) =>
      DRY.map((seen, i) =>
        i >= from && i < to ? { ...seen, weight: 44, reported: 44 } : seen,
      );
    expect(isDry(lay(20, 25))).toBeFalse();
    expect(isDry(lay(0, 11))).toBeTrue();
  });

  it('does not where the brew has not taken over what the scale said', () => {
    const refused = (from: number, to: number) =>
      DRY.map((seen, i) =>
        i >= from && i < to ? { ...seen, reported: 66 } : seen,
      );
    expect(isDry(refused(38, 42))).toBeFalse();
    expect(isDry(refused(12, 13))).toBeFalse();
    expect(isDry(refused(10, 11))).toBeTrue();
  });

  it('does not where the scale has come back only in the last three seconds', () => {
    expect(isDry(DRY, { heardFor: 2999 })).toBeFalse();
    expect(isDry(DRY, { heardFor: 3000 })).toBeTrue();
  });

  describe('where the scale has said nothing in between', () => {
    /** More weights, each so many milliseconds after the one before. */
    const andThen = (
      before: readonly SeenWeight[],
      ...later: readonly (readonly [after: number, grams: number])[]
    ) =>
      later.reduce<SeenWeight[]>(
        (weights, [after, grams]) => [
          ...weights,
          asSeen([weights.at(-1).unixTime + after, grams]),
        ],
        [...before],
      );
    /** So many milliseconds later than `before` come `count` weights of 36 g. */
    const paused = (count: number, before = DRY, ms = 2000) =>
      andThen(
        before,
        [ms, 36],
        ...same(36, count - 1).map((grams) => [100, grams] as const),
      );
    const all = DRY.map(({ weight }) => weight);

    it('says so of one that reports only what changes, and so falls silent', () => {
      const fading = andThen(
        weighed(rising(30)),
        [290, 36],
        [400, 36.1],
        [600, 36.2],
        [800, 36.3],
      );
      expect(isDry(paused(1, fading))).toBeTrue();
      const real = cupRemoved.readings.filter(([ms]) => ms < 38_400);
      expect(isDry(real.map(asSeen)))
        .withContext('a real one, which says the same tenth now and then')
        .toBeTrue();
    });

    it('does not where the coffee still flowed when it fell silent', () => {
      const flowing = andThen(
        weighed(rising(30)),
        [200, 36],
        [300, 36.3],
        [500, 36.8],
        [600, 37.4],
      );
      expect(isDry(andThen(flowing, [2000, 37.5]))).toBeFalse();
      expect(isDry(andThen(flowing, [2000, 37.5], [600, 37.4], [600, 37.5])))
        .withContext('and has stood still for a second since')
        .toBeTrue();
    });

    for (const [rest, before] of [
      ['it was at rest before the first drip', [0, 0.1, 0, ...same(0, 28)]],
      ['its first drip came at once', []],
      ['it sways at rest', same(0, 8).flatMap(() => [0, 0.2, 0.1, 0.2])],
    ] as const) {
      it(`does not of one that sends all the time, as it was held up (${rest})`, () => {
        const steady = weighed([...before, ...all]);
        for (const ms of [350, 1200, 2000]) {
          expect(isDry(paused(1, steady, ms)))
            .withContext(`for ${ms} ms`)
            .toBeFalse();
        }
        const { length } = steady;
        const lossy = steady.filter((_, i) => i < length - 10 || i % 3 > 0);
        expect(isDry(paused(1, lossy)))
          .withContext('with some of its last weights lost')
          .toBeFalse();
        expect(isDry(steady)).withContext('without the pause').toBeTrue();
        expect(isDry(paused(31, steady)))
          .withContext('more than three seconds after it')
          .toBeTrue();
      });
    }

    it('does not of one that has said as much as a slow coffee gives it to say', () => {
      const slowly = (every: number, grams: number) =>
        Array.from({ length: 12 }, (_, i) => [every, 36 + i * grams] as const);
      const once = andThen([asSeen([0, 35.75])], ...slowly(1000, 0.25));
      expect(isDry(andThen(once, [2500, 39])))
        .withContext('one that sends once a second')
        .toBeFalse();
      const changes = andThen(weighed(rising(100)), ...slowly(400, 0.1));
      expect(isDry(andThen(changes, [2500, 37.2])))
        .withContext('one that reports only what changes')
        .toBeFalse();
    });
  });

  it('does not before there are weights of three seconds', () => {
    expect(isDry([])).toBeFalse();
    expect(isDry(DRY.slice(12))).toBeFalse();
    expect(isDry(DRY.slice(11))).toBeTrue();
  });
});

describe('machineStopFor', () => {
  const stopFor = (
    cause: StopCause,
    machine: ChosenMachine | undefined,
    different: Partial<BrewAtItsEnd> = {},
  ) =>
    machineStopFor(cause, machine, {
      weights: DRY,
      heardFor: 30_000,
      minFlow: 0.1,
      hasTarget: true,
      bar: 0,
      ...different,
    });
  /** The machines that are told to stop once this has stopped their brew. */
  const stoppedAfter = (cause: StopCause, different?: Partial<BrewAtItsEnd>) =>
    MACHINES.filter(
      (machine) => stopFor(cause, machine, different) !== null,
    ).map(({ type }) => type);

  for (const cause of ['button', 'saving', 'scaleButton'] as const) {
    it(`leaves it to each machine what a brew that somebody ends means for it (${cause})`, () => {
      for (const machine of [...MACHINES, undefined]) {
        expect(stopFor(cause, machine, { weights: [] })).toBe('brewOver');
      }
    });
  }

  for (const cause of [
    'weightReached',
    'pressureEnded',
    'machineEnded',
    'machineCame',
  ] as const) {
    it(`tells no machine anything after "${cause}"`, () => {
      expect(stoppedAfter(cause)).toEqual([]);
    });
  }

  it('stops the machines the app controls once their coffee has run dry before the weight', () => {
    expect(stoppedAfter('flowEnded')).toEqual([SANREMO_YOU, XENIA, MOVE2]);
    const [sanremo] = MACHINES;
    expect(stopFor('flowEnded', sanremo)).toBe('ranDry');
    expect(stopFor('flowEnded', sanremo, { hasTarget: false })).toBeNull();
    expect(stopFor('flowEnded', { type: SANREMO_YOU, choice: {} })).toBeNull();
    expect(stopFor('flowEnded', undefined)).toBeNull();
  });

  it('stops none where only the flow says so, and not the weights', () => {
    expect(stoppedAfter('flowEnded', { weights: DRY.slice(0, 35) })).toEqual(
      [],
    );
  });

  it('stops a Xenia whose script presses on after the fall of the pressure, and no other machine', () => {
    expect(stoppedAfter('pressureEnded', { bar: 1 })).toEqual([XENIA]);
    expect(stoppedAfter('pressureEnded', { bar: 0.9 })).toEqual([]);
    const itself = { type: XENIA, choice: { scriptStartId: 0 } };
    expect(stopFor('pressureEnded', itself, { bar: 4 })).toBeNull();
  });
});

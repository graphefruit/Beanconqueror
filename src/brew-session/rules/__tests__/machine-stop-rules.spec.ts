import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ChosenMachine } from '../machine-capabilities';
import {
  hasRunDry,
  machineStopFor,
  type BrewAtItsEnd,
  type SeenWeight,
  type StopCause,
} from '../machine-stop-rules';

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

/** Weights with so many milliseconds between them, as the brew took them over from the scale. */
const weighed = (grams: readonly number[], every = 100): SeenWeight[] =>
  grams.map((weight, i) => ({ unixTime: i * every, weight, reported: weight }));
const same = (grams: number, count: number) => Array<number>(count).fill(grams);
/** 0.15 g with each of `count` weights up to 36 g. */
const rising = (count: number) =>
  Array.from({ length: count }, (_, i) => 36 - (count - i) * 0.15);
const DRY = weighed([...rising(30), ...same(36, 12)]);
const isDry = (weights: readonly SeenWeight[], minFlow = 0.1) =>
  hasRunDry({ weights, minFlow });

describe('hasRunDry', () => {
  it('says so once nothing has come into the cup for a second', () => {
    expect(isDry(DRY)).toBeTrue();
    // A drop falls now and then, and no scale is quite steady.
    const drops = [36, 36.1, 36.1, 36, 36.2, 36.2, 36.1, 36.2, 36.2, 36.2];
    expect(isDry(weighed([...rising(30), 36, ...drops]))).toBeTrue();
  });

  it('says so of a scale that sends once a second as well', () => {
    expect(isDry(weighed([30, 34, 36, 36, 36], 1000))).toBeTrue();
  });

  it('does not while the weight still rises, unless that is what the settings call dry', () => {
    const slow = weighed(rising(40).map((grams) => grams / 2));
    expect(isDry(slow)).toBeFalse();
    expect(isDry(slow, 0.5)).toBeTrue();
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

  it('does not where the scale was away in the last three seconds', () => {
    const away = (from: number) =>
      DRY.map((seen, i) =>
        i < from ? { ...seen, unixTime: seen.unixTime - 1500 } : seen,
      );
    expect(isDry(away(30))).toBeFalse();
    expect(isDry(away(11))).toBeTrue();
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

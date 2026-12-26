import {
  firstAfterJump,
  judgeJump,
  RecordedWeight,
  WatchedJump,
} from '../weight-jump';

describe('weight jump of an espresso', () => {
  const BOUND = 10;

  /** Judges readings every 100 ms from `from` on; when and at which weight one was taken. */
  function takenAt(
    recorded: RecordedWeight,
    from: number,
    readings: (ms: number) => number,
    duration: number,
  ): { at: number; weight: number } | undefined {
    let watched: WatchedJump | undefined;
    for (let ms = 0; ms <= duration; ms += 100) {
      const weight = readings(ms);
      const judged = judgeJump(recorded, watched, weight, from + ms, BOUND);
      if (judged === 'taken') {
        return { at: from + ms, weight };
      }
      watched = judged;
    }
    return undefined;
  }
  const recorded = { weight: 20, at: 0 };

  it('is taken a second after a gap that explains it', () => {
    expect(takenAt(recorded, 8000, (ms) => 36 + ms / 500, 5000)).toEqual({
      at: 9000,
      weight: 38,
    });
  });

  it('is taken only after three seconds when no weight was missing', () => {
    expect(takenAt(recorded, 100, () => 31, 5000)?.at).toBe(3100);
  });

  it('is never taken when no coffee explains it, however long it holds', () => {
    expect(takenAt(recorded, 100, () => 259, 120_000)).toBeUndefined();
  });

  it('is never taken for a cup put on', () => {
    expect(takenAt(recorded, 100, () => 110, 120_000)).toBeUndefined();
  });

  it('is watched anew when the weights do not run on steadily', () => {
    const swinging = (ms: number) => (ms % 1000 < 500 ? 36 : 50);

    expect(takenAt(recorded, 10_000, swinging, 20_000)).toBeUndefined();
  });

  it('may waver by a gram while it is watched', () => {
    const wavering = (ms: number) => (ms % 200 === 0 ? 36 : 35.2);

    expect(takenAt(recorded, 8000, wavering, 5000)?.at).toBe(9000);
  });

  it('leaves the flow only the weights after it', () => {
    expect(firstAfterJump([20, 20, 36, 36.2], BOUND)).toBe(2);
    expect(firstAfterJump([20, 36, 36.2, 60], BOUND)).toBe(3);
    expect(firstAfterJump([20, 30, 31], BOUND)).toBe(0);
    expect(firstAfterJump([], BOUND)).toBe(0);
  });
});

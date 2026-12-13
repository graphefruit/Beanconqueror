import { MeticulousShotData } from '../meticulousShotData';

describe('MeticulousShotData weight', () => {
  it('smooths each weight with 30 % of the new and 70 % of the smoothed weight', () => {
    const shot = new MeticulousShotData();

    shot.setWeight(10);
    shot.setWeight(20);

    expect(shot.weight).toBe(20);
    expect(shot.oldWeight).toBe(10);
    expect(shot.oldSmoothedWeight).toBeCloseTo(3, 10);
    expect(shot.smoothedWeight).toBeCloseTo(20 * 0.3 + 3 * 0.7, 10);
  });

  it('takes a negative weight as it is', () => {
    const shot = new MeticulousShotData();

    shot.setWeight(-0.4);

    expect(shot.weight).toBe(-0.4);
    expect(shot.smoothedWeight).toBeCloseTo(-0.12, 10);
  });
});

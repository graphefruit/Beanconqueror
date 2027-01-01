import { roomForValues } from '../plate-room';

describe('the room for the smaller values of a live view', () => {
  const beside = (width: number, fontSize: number) =>
    roomForValues({ isBesideChart: true, width, fontSize });

  it('is always there above the chart, where they can take two rows', () => {
    for (const [width, fontSize] of [
      [358, 16],
      [296, 32],
    ]) {
      expect(roomForValues({ isBesideChart: false, width, fontSize })).toBe(4);
    }
  });

  it('gets less beside the chart the larger the text is', () => {
    expect(beside(328, 16)).toBe(4);
    expect(beside(304, 16)).toBe(3);
    // The usual text of an iPhone.
    expect(beside(328, 17)).toBe(3);
    expect(beside(296, 20.8)).toBe(3);
    expect(beside(328, 24)).toBe(2);
    expect(beside(296, 32)).toBe(2);
  });
});

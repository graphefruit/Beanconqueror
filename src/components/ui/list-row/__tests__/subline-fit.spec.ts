import { sublineFit, SublinePartWidth } from '../subline-fit';

const part = (
  long: number,
  short = long,
  yields = false,
): SublinePartWidth => ({ long, short, yields });

describe('sublineFit', () => {
  // "Entkoffeiniert · Rösterei Nord · Full City Roast" with its dots.
  const parts = [part(100, 60), part(150, 150, true), part(110)];

  it('keeps every part where they fit the lines', () => {
    expect(sublineFit(parts, 260, 2)).toBe('all');
  });

  it('takes the short forms where the parts take a third line', () => {
    expect(sublineFit(parts, 215, 2)).toBe('short');
  });

  it('leaves out what yields where the short forms are not enough', () => {
    expect(sublineFit(parts, 180, 2)).toBe('yield');
  });

  it('counts a part wider than the line as not fitting', () => {
    expect(sublineFit([part(300, 100)], 200, 2)).toBe('short');
    expect(sublineFit([part(300)], 200, 2)).toBe('yield');
  });

  it('wraps parts as a whole, a line holding what fits beside each other', () => {
    expect(sublineFit([part(50), part(50), part(50)], 100, 1)).toBe('yield');
    expect(sublineFit([part(50), part(50), part(50)], 100, 2)).toBe('all');
    expect(sublineFit([], 100, 2)).toBe('all');
  });
});

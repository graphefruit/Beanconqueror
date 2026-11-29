import {
  germanHardness,
  MineralContent,
  totalHardness,
} from '../water-hardness';

describe('water hardness', () => {
  const cases: {
    calcium: MineralContent;
    magnesium: MineralContent;
    german: string;
    total: string;
  }[] = [
    { calcium: 0, magnesium: 0, german: '0.00', total: '0.00' },
    { calcium: 23, magnesium: 23, german: '8.53', total: '1.52' },
    { calcium: '23', magnesium: '23', german: '8.53', total: '1.52' },
    { calcium: 10, magnesium: 0, german: '1.40', total: '0.25' },
    { calcium: 0, magnesium: 10, german: '2.31', total: '0.41' },
    { calcium: 100, magnesium: 5, german: '15.15', total: '2.70' },
    // An emptied field counts as nothing.
    { calcium: '', magnesium: null, german: '0.00', total: '0.00' },
    // A comma is only read after the field lost focus.
    { calcium: '1,5', magnesium: 0, german: 'NaN', total: 'NaN' },
  ];

  for (const { calcium, magnesium, german, total } of cases) {
    it(`gives ${german} °dH and ${total} for ${calcium} Ca, ${magnesium} Mg`, () => {
      expect(germanHardness(calcium, magnesium)).toBe(german);
      expect(totalHardness(calcium, magnesium)).toBe(total);
    });
  }

  it('keeps the factor 1.4 for calcium (1.402 would give 140.20)', () => {
    expect(germanHardness(1000, 0)).toBe('140.00');
  });
});

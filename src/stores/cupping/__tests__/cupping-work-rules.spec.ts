import { ICupping } from '../../../interfaces/cupping/iCupping';
import {
  cuppingChanged,
  cuppingRated,
  cuppingSetCount,
  cuppingWork,
  cuppingWorkScore,
  flavorColors,
  flavorItems,
  mergedCupping,
} from '../cupping-rules';

const EMPTY: ICupping = {
  dry_fragrance: 0,
  wet_aroma: 0,
  brightness: 0,
  flavor: 0,
  body: 0,
  finish: 0,
  sweetness: 0,
  clean_cup: 0,
  complexity: 0,
  uniformity: 0,
  cuppers_correction: 0,
  notes: '',
};

function full(value: number, correction = 0): ICupping {
  const cupping = { ...EMPTY, cuppers_correction: correction };
  for (const key of Object.keys(EMPTY)) {
    if (key !== 'notes' && key !== 'cuppers_correction') {
      (cupping as unknown as Record<string, number>)[key] = value;
    }
  }
  return cupping;
}

describe('cupping work rules', () => {
  it('reads a stored 0 of a feature as not set and keeps the correction at 0', () => {
    const work = cuppingWork(EMPTY);
    expect(work.brightness).toBeNull();
    expect(work.cuppers_correction).toBe(0);
    expect(cuppingRated(work)).toBe(false);
    expect(cuppingSetCount(work)).toBe(0);
  });

  it('reads text, missing values and values over 10 safely', () => {
    const work = cuppingWork({
      ...EMPTY,
      brightness: 'abc' as unknown as number,
      body: 12,
      flavor: '7,5' as unknown as number,
      cuppers_correction: undefined,
    });
    expect(work.brightness).toBeNull();
    expect(work.body).toBe(10);
    expect(work.flavor).toBe(7.5);
    expect(work.cuppers_correction).toBe(0);
    expect(cuppingWork(undefined).notes).toBe('');
  });

  it('keeps a stored value with one decimal unrounded', () => {
    expect(cuppingWork({ ...EMPTY, finish: 7.3 }).finish).toBe(7.3);
  });

  it('counts only the ten features of the net, not the correction', () => {
    const work = cuppingWork(full(8, 0));
    expect(cuppingSetCount(work)).toBe(10);
    expect(
      cuppingSetCount(
        cuppingWork({ ...EMPTY, body: 7, cuppers_correction: 2 }),
      ),
    ).toBe(1);
  });

  it('is rated with a feature or with a correction above 0', () => {
    expect(cuppingRated(cuppingWork({ ...EMPTY, cuppers_correction: 1 }))).toBe(
      true,
    );
    expect(cuppingRated(cuppingWork({ ...EMPTY, body: 6 }))).toBe(true);
  });

  it('scores the sum of the set values and the correction', () => {
    expect(cuppingWorkScore(cuppingWork(full(8, 2.5)))).toBe(82.5);
    expect(
      cuppingWorkScore(cuppingWork({ ...EMPTY, body: 7.2, flavor: 8.1 })),
    ).toBe(15.3);
  });

  it('sees a change of a value or of the note', () => {
    const a = cuppingWork(EMPTY);
    expect(cuppingChanged(a, { ...a })).toBe(false);
    expect(cuppingChanged(a, { ...a, body: 5 })).toBe(true);
    expect(cuppingChanged(a, { ...a, notes: 'x' })).toBe(true);
  });
});

describe('saving over a cupping changed meanwhile', () => {
  it('keeps a stored text and fills a missing value on save', () => {
    const stored = {
      cupping: { body: 'x' } as unknown as ICupping,
      flavor: undefined,
    };
    const merged = mergedCupping(
      stored,
      stored,
      cuppingWork(stored.cupping),
      {},
    );
    expect(merged.cupping.body as unknown).toBe('x');
    expect(merged.cupping.uniformity).toBe(0);
  });

  const opened = {
    cupping: { ...EMPTY, body: 7, notes: 'Saftig' },
    flavor: { predefined_flavors: { '4': true }, custom_flavors: ['Malz'] },
  };

  it('takes untouched values, the note and aromas from the current state', () => {
    const current = {
      cupping: { ...EMPTY, body: 8, finish: 6, notes: 'Neu' },
      flavor: {
        predefined_flavors: { '4': true, '5': true },
        custom_flavors: ['Malz', 'Honig'],
      },
    };
    const work = { ...cuppingWork(opened.cupping), brightness: 7.5 };
    const merged = mergedCupping(opened, current, work, {
      predefined_flavors: { '4': true, '11': true },
      custom_flavors: [],
    });
    expect(merged.conflicts).toEqual([]);
    expect(merged.cupping.body).toBe(8);
    expect(merged.cupping.finish).toBe(6);
    expect(merged.cupping.brightness).toBe(7.5);
    expect(merged.cupping.notes).toBe('Neu');
    // Added here: 11; removed here: Malz; added elsewhere: 5 and Honig.
    expect(merged.flavor).toEqual({
      predefined_flavors: { '4': true, '5': true, '11': true },
      custom_flavors: ['Honig'],
    });
  });

  it('sees a conflict when a value changed here was also changed elsewhere', () => {
    const current = {
      cupping: { ...EMPTY, body: 8, notes: 'Saftig' },
      flavor: opened.flavor,
    };
    const work = { ...cuppingWork(opened.cupping), body: 6 };
    const merged = mergedCupping(opened, current, work, opened.flavor);
    expect(merged.conflicts).toEqual(['body:8']);
    expect(merged.cupping.body).toBe(6);
  });

  it('removes one of two equal own aromas, and adds one added in both places once', () => {
    const twice = {
      cupping: opened.cupping,
      flavor: { predefined_flavors: {}, custom_flavors: ['Malz', 'Malz'] },
    };
    const now = {
      cupping: opened.cupping,
      flavor: {
        predefined_flavors: {},
        custom_flavors: ['Malz', 'Malz', 'Honig'],
      },
    };
    const merged = mergedCupping(twice, now, cuppingWork(opened.cupping), {
      predefined_flavors: {},
      custom_flavors: ['Malz', 'Honig'],
    });
    expect(merged.flavor.custom_flavors).toEqual(['Malz', 'Honig']);
  });

  it('sees a conflict when the note was changed in both places', () => {
    const current = {
      cupping: { ...opened.cupping, notes: 'Dort' },
      flavor: opened.flavor,
    };
    const work = { ...cuppingWork(opened.cupping), notes: 'Hier' };
    const merged = mergedCupping(opened, current, work, opened.flavor);
    expect(merged.conflicts).toEqual(['notes:Dort']);
    expect(merged.cupping.notes).toBe('Hier');
  });
});

describe('aroma items', () => {
  const wheel = [
    {
      value: 1,
      label: 'CUPPING_1',
      color: '#EB85B5',
      children: [{ value: 2, label: 'CUPPING_2', color: '#F6F267' }],
    },
  ];

  it('gives every aroma of the wheel its colour', () => {
    const colors = flavorColors(wheel);
    expect(colors.get('2')).toBe('#F6F267');
    expect(colors.get('1')).toBe('#EB85B5');
  });

  it('lists the ticked aromas of the wheel with colour, then the own ones without', () => {
    const items = flavorItems(
      {
        predefined_flavors: { '2': true, '1': false },
        custom_flavors: ['Malz', ' '],
      },
      flavorColors(wheel),
      (key) => (key === 'CUPPING_2' ? 'Zitrusfrüchte' : key),
    );
    expect(items).toEqual([
      { key: 'p2', label: 'Zitrusfrüchte', color: '#F6F267' },
      { key: 'c0', label: 'Malz' },
    ]);
  });

  it('names an aroma the wheel does not know and lists it with the own ones', () => {
    const items = flavorItems(
      {
        predefined_flavors: { '9999': true, '2': true },
        custom_flavors: ['Malz'],
      },
      flavorColors(wheel),
      (key) =>
        key === 'CUPPING.UNKNOWN_AROMA' ? 'Unbekanntes Aroma {{number}}' : key,
    );
    expect(items.map((item) => item.label)).toEqual([
      'CUPPING_2',
      'Malz',
      'Unbekanntes Aroma 9999',
    ]);
  });

  it('lists nothing for a stored entry without aromas', () => {
    expect(flavorItems(undefined, new Map(), (k) => k)).toEqual([]);
  });
});

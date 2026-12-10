import {
  brewsWithVesselChanged,
  inOwnOrder,
  movedSortIndexes,
  nextSortIndex,
  preparationCounts,
  vesselGrams,
  vesselLists,
  vesselsSectionShown,
  vesselSubline,
} from '../vessel-rules';

const vessel = (
  name: string,
  sort_index = 0,
  finished = false,
  uuid = name,
) => ({ name, sort_index, finished, weight: 0, config: { uuid } });

describe('vesselLists', () => {
  it('splits current and archived vessels, each by name', () => {
    const lists = vesselLists([
      vessel('Kinto', 0, true),
      vessel('Hario', 1),
      vessel('Espresso cup', 2),
    ]);

    expect(lists.open.map((one) => one.name)).toEqual([
      'Espresso cup',
      'Hario',
    ]);
    expect(lists.archive.map((one) => one.name)).toEqual(['Kinto']);
  });
});

describe('inOwnOrder', () => {
  it('orders by the place, equal places and damaged ones by name, damaged last', () => {
    const ordered = inOwnOrder([
      vessel('Carafe', 2),
      vessel('Broken', Number.NaN),
      vessel('Mug', 0),
      vessel('Cup', 0),
    ]);

    expect(ordered.map((one) => one.name)).toEqual([
      'Cup',
      'Mug',
      'Carafe',
      'Broken',
    ]);
  });
});

describe('nextSortIndex', () => {
  it('is after the last place, 0 without vessels', () => {
    expect(nextSortIndex([])).toBe(0);
    expect(nextSortIndex([vessel('A', 3), vessel('B', 1)])).toBe(4);
    expect(nextSortIndex([vessel('A', Number.NaN)])).toBe(0);
  });
});

describe('movedSortIndexes', () => {
  const ordered = [vessel('A', 0), vessel('B', 1), vessel('C', 2)];

  it('gives each vessel its new position and returns only the changed ones', () => {
    expect([...movedSortIndexes(ordered, 2, 0)]).toEqual([
      ['C', 0],
      ['A', 1],
      ['B', 2],
    ]);
    expect([...movedSortIndexes(ordered, 0, 1)]).toEqual([
      ['B', 0],
      ['A', 1],
    ]);
  });

  it('numbers places that were equal', () => {
    expect([
      ...movedSortIndexes([vessel('A'), vessel('B'), vessel('C')], 0, 0),
    ]).toEqual([
      ['B', 1],
      ['C', 2],
    ]);
  });

  it('changes nothing for a move outside the list', () => {
    expect(movedSortIndexes(ordered, 0, 3).size).toBe(0);
    expect(movedSortIndexes(ordered, -1, 1).size).toBe(0);
  });
});

describe('vesselsSectionShown', () => {
  const settings = (vesselOn: boolean) => ({
    manage_parameters: { vessel: vesselOn },
  });
  const preparation = (own: boolean, vesselOn: boolean, finished = false) => ({
    finished,
    use_custom_parameters: own,
    manage_parameters: { vessel: vesselOn },
  });

  it('shows the vessels once there is one, archived ones too', () => {
    expect(
      vesselsSectionShown([vessel('A', 0, true)], [], settings(false)),
    ).toBe(true);
  });

  it('shows them while a current method has the field on, by its own fields or the general ones', () => {
    expect(
      vesselsSectionShown([], [preparation(true, true)], settings(false)),
    ).toBe(true);
    expect(
      vesselsSectionShown([], [preparation(false, false)], settings(true)),
    ).toBe(true);
  });

  it('hides them without vessels while no current method has the field on', () => {
    expect(
      vesselsSectionShown([], [preparation(true, false)], settings(true)),
    ).toBe(false);
    expect(
      vesselsSectionShown([], [preparation(true, true, true)], settings(false)),
    ).toBe(false);
    expect(vesselsSectionShown([], [], settings(true))).toBe(false);
  });
});

describe('brewsWithVesselChanged', () => {
  const brews = [
    { config: { uuid: 'b1' }, vessel: 'typo', brew_beverage_quantity: 300 },
    { config: { uuid: 'b2' }, vessel: 'kept' },
    { config: { uuid: 'b3' }, vessel: 'other' },
    { config: { uuid: 'b4' } },
    null,
  ];

  it('returns copies of the brews of the vessels, pointing at the target', () => {
    const changed = brewsWithVesselChanged(
      brews,
      new Set(['typo', 'other']),
      'kept',
    );

    expect(changed).toEqual([
      { config: { uuid: 'b1' }, vessel: 'kept', brew_beverage_quantity: 300 },
      { config: { uuid: 'b3' }, vessel: 'kept' },
    ]);
    // The stored brews stay as they are until the save.
    expect(brews[0]?.vessel).toBe('typo');
  });

  it('leaves the brews of a deleted vessel without one', () => {
    expect(brewsWithVesselChanged(brews, new Set(['kept']), '')).toEqual([
      { config: { uuid: 'b2' }, vessel: '' },
    ]);
  });
});

describe('preparationCounts', () => {
  it('counts the brews of each known method with its name, most first', () => {
    expect(
      preparationCounts(
        [
          { method_of_preparation: 'v60' },
          { method_of_preparation: 'kalita' },
          { method_of_preparation: 'kalita' },
          { method_of_preparation: 'gone' },
          { method_of_preparation: '' },
          {},
          'damaged',
        ],
        [
          { config: { uuid: 'v60' }, name: 'V60 02' },
          { config: { uuid: 'kalita' }, name: 'Kalita Wave 185' },
        ],
      ),
    ).toEqual([
      { uuid: 'kalita', name: 'Kalita Wave 185', brews: 2 },
      { uuid: 'v60', name: 'V60 02', brews: 1 },
    ]);
  });
});

describe('vesselGrams', () => {
  it('is the empty weight above 0, else 0', () => {
    expect(vesselGrams({ weight: 238.5 })).toBe(238.5);
    expect(vesselGrams({ weight: 0 })).toBe(0);
    expect(vesselGrams({ weight: -3 })).toBe(0);
    expect(vesselGrams({ weight: Number.NaN })).toBe(0);
    expect(vesselGrams({})).toBe(0);
    expect(vesselGrams(undefined)).toBe(0);
  });
});

describe('vesselSubline', () => {
  const words = {
    grams: (value: number) => `${value} g`,
    brews: (count: number) => `${count} brews`,
  };

  it('names weight, brews and the last use, each when known', () => {
    expect(vesselSubline({ weight: 238.5 }, 312, 'today', words)).toEqual([
      '238.5 g',
      '312 brews',
      'today',
    ]);
    expect(vesselSubline({ weight: 0 }, 0, undefined, words)).toEqual([]);
  });
});

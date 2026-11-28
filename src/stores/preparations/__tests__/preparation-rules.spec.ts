import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparationPageSort } from '../../../interfaces/preparation/iPreparationPageSort';
import {
  hasDeviceConnection,
  isSortActive,
  preparationCounts,
  preparationIcon,
  preparationView,
  toolUses,
} from '../preparation-rules';

const { OPEN, ARCHIVE } = PREPARATION_SEGMENT;

function sort(
  sort_after: PREPARATION_SORT_AFTER,
  sort_order: PREPARATION_SORT_ORDER,
): IPreparationPageSort {
  return { sort_after, sort_order };
}

const UNSORTED = sort(
  PREPARATION_SORT_AFTER.UNKNOWN,
  PREPARATION_SORT_ORDER.UNKNOWN,
);

function method(
  name: string,
  type: string,
  fields: { finished?: boolean; note?: string } = {},
) {
  return {
    name,
    type: type as PREPARATION_TYPES,
    note: fields.note ?? '',
    finished: fields.finished ?? false,
  };
}

const METHODS = [
  method('V60 at home', 'V60', { note: 'Light roasts' }),
  method('Äthiopien', 'AEROPRESS'),
  method('espresso', 'PORTAFILTER', { note: 'Dark' }),
  method('Old French press', 'FRENCH_PRESS', { finished: true }),
  method('Bialetti', 'BIALETTI', { finished: true }),
];

const names = (list: readonly { name: string }[]) =>
  list.map((entry) => entry.name);

describe('isSortActive', () => {
  it('needs both a field and an order', () => {
    expect(isSortActive(UNSORTED)).toBeFalse();
    expect(
      isSortActive(
        sort(PREPARATION_SORT_AFTER.NAME, PREPARATION_SORT_ORDER.UNKNOWN),
      ),
    ).toBeFalse();
    expect(
      isSortActive(
        sort(PREPARATION_SORT_AFTER.UNKNOWN, PREPARATION_SORT_ORDER.ASCENDING),
      ),
    ).toBeFalse();
    expect(
      isSortActive(
        sort(PREPARATION_SORT_AFTER.TYPE, PREPARATION_SORT_ORDER.DESCENDING),
      ),
    ).toBeTrue();
  });
});

describe('preparationCounts', () => {
  it('counts the current and the archived methods', () => {
    expect(preparationCounts(METHODS)).toEqual({ open: 3, archive: 2 });
    expect(preparationCounts([])).toEqual({ open: 0, archive: 0 });
  });
});

describe('preparationView', () => {
  it('keeps the stored order of the segment without a sort', () => {
    expect(names(preparationView(OPEN, METHODS, '', UNSORTED))).toEqual([
      'V60 at home',
      'Äthiopien',
      'espresso',
    ]);
    expect(names(preparationView(ARCHIVE, METHODS, '', UNSORTED))).toEqual([
      'Old French press',
      'Bialetti',
    ]);
  });

  it('sorts by name or type by character code, without changing the list', () => {
    const stored = [...METHODS];
    const byName = sort(
      PREPARATION_SORT_AFTER.NAME,
      PREPARATION_SORT_ORDER.ASCENDING,
    );

    expect(names(preparationView(OPEN, stored, '', byName))).toEqual([
      'espresso',
      'V60 at home',
      'Äthiopien',
    ]);
    expect(
      names(
        preparationView(
          OPEN,
          stored,
          '',
          sort(PREPARATION_SORT_AFTER.NAME, PREPARATION_SORT_ORDER.DESCENDING),
        ),
      ),
    ).toEqual(['Äthiopien', 'V60 at home', 'espresso']);
    expect(
      names(
        preparationView(
          OPEN,
          stored,
          '',
          sort(PREPARATION_SORT_AFTER.TYPE, PREPARATION_SORT_ORDER.ASCENDING),
        ),
      ),
    ).toEqual(['Äthiopien', 'espresso', 'V60 at home']);
    expect(stored).toEqual(METHODS);
  });

  it('finds any of several terms in name, note or type, ignoring case', () => {
    expect(names(preparationView(OPEN, METHODS, 'LIGHT', UNSORTED))).toEqual([
      'V60 at home',
    ]);
    expect(
      names(preparationView(OPEN, METHODS, 'aeropress, dark ', UNSORTED)),
    ).toEqual(['Äthiopien', 'espresso']);
    expect(names(preparationView(ARCHIVE, METHODS, 'press', UNSORTED))).toEqual(
      ['Old French press'],
    );
    expect(preparationView(OPEN, METHODS, 'nothing', UNSORTED)).toEqual([]);
  });

  it('ignores empty terms of the search', () => {
    expect(names(preparationView(OPEN, METHODS, 'v60,', UNSORTED))).toEqual([
      'V60 at home',
    ]);
    expect(names(preparationView(OPEN, METHODS, 'v60, ', UNSORTED))).toEqual([
      'V60 at home',
    ]);
    expect(names(preparationView(OPEN, METHODS, ', ', UNSORTED))).toEqual([
      'V60 at home',
      'Äthiopien',
      'espresso',
    ]);
  });

  it('searches the sorted list', () => {
    expect(
      names(
        preparationView(
          OPEN,
          METHODS,
          'e',
          sort(PREPARATION_SORT_AFTER.NAME, PREPARATION_SORT_ORDER.DESCENDING),
        ),
      ),
    ).toEqual(['Äthiopien', 'V60 at home', 'espresso']);
  });
});

describe('hasDeviceConnection', () => {
  it('is true for every connected device type but none', () => {
    const connected = (type: string) =>
      hasDeviceConnection({
        connectedPreparationDevice: {
          type,
          url: '',
          customParams: {},
        },
      } as never);

    expect(connected('NONE')).toBeFalse();
    expect(connected('XENIA')).toBeTrue();
    expect(connected('MOVE2')).toBeTrue();
  });
});

describe('preparationIcon', () => {
  it('names the icon of the type, the custom one for others', () => {
    expect(preparationIcon(PREPARATION_TYPES.V60)).toBe(
      'beanconqueror-preparation-v60',
    );
    expect(preparationIcon(PREPARATION_TYPES.CUSTOM_PREPARATION)).toBe(
      'beanconqueror-preparation-custom',
    );
  });
});

describe('toolUses', () => {
  const tool = (uuid: string) => ({ config: { uuid } });
  const preparation = {
    config: { uuid: 'p1' },
    tools: [tool('t1'), tool('t2'), tool('t3')],
  } as never;

  it('counts the brews of the method with each of its tools', () => {
    const uses = toolUses(preparation, [
      { method_of_preparation: 'p1', method_of_preparation_tools: ['t1'] },
      {
        method_of_preparation: 'p1',
        method_of_preparation_tools: ['t1', 't2', 't1', 'other'],
      },
      // Another method with the same tool uuid does not count.
      { method_of_preparation: 'p2', method_of_preparation_tools: ['t1'] },
      // Brews of older versions without tools, or with broken ones.
      { method_of_preparation: 'p1' },
      { method_of_preparation: 'p1', method_of_preparation_tools: null },
      {},
    ]);

    expect([...uses]).toEqual([
      ['t1', 2],
      ['t2', 1],
      ['t3', 0],
    ]);
  });
});

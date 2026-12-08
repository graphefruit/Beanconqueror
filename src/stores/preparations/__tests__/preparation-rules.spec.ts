import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IPreparationPageSort } from '../../../interfaces/preparation/iPreparationPageSort';
import {
  brewsWithoutTool,
  hasDeviceConnection,
  isPreparationTypeOffered,
  isSortActive,
  preparationChoices,
  preparationCounts,
  preparationPicture,
  preparationsShowingTds,
  preparationView,
  toolChoices,
  toolsMatching,
  toolUses,
  toolUsesAcross,
  withWaterRecorded,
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

  it('keeps the stored order for a sort of the list it cannot apply', () => {
    expect(
      names(
        preparationView(
          OPEN,
          METHODS,
          '',
          sort(PREPARATION_SORT_AFTER.BREWS, PREPARATION_SORT_ORDER.DESCENDING),
        ),
      ),
    ).toEqual(['V60 at home', 'Äthiopien', 'espresso']);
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

describe('preparationPicture', () => {
  const icon = (type: PREPARATION_TYPES) => preparationPicture(type).icon;

  it('names the icon of the type, the custom one for others', () => {
    expect(preparationPicture(PREPARATION_TYPES.V60)).toEqual({
      icon: 'beanconqueror-preparation-v60',
    });
    expect(icon(PREPARATION_TYPES.CUSTOM_PREPARATION)).toBe(
      'beanconqueror-preparation-custom',
    );
  });

  it('draws Melitta and Clever Dripper as a dripper, the filter machine as a Moccamaster', () => {
    expect(icon(PREPARATION_TYPES.MELITTA)).toBe(
      'beanconqueror-preparation-dripper',
    );
    expect(icon(PREPARATION_TYPES.CLEVER_DRIPPER)).toBe(
      'beanconqueror-preparation-dripper',
    );
    expect(icon(PREPARATION_TYPES.FILTER_MACHINE)).toBe(
      'beanconqueror-preparation-mocca-master',
    );
  });

  it('draws an unknown type, as from a newer app, as an own method', () => {
    expect(preparationPicture('NEW_DRIPPER' as PREPARATION_TYPES)).toEqual({
      icon: 'beanconqueror-preparation-custom',
    });
  });

  it('shows the photo of a machine as a picture over a portafilter, GaggiMate with its drawing', () => {
    expect(preparationPicture(PREPARATION_TYPES.SANREMO_YOU)).toEqual({
      icon: 'beanconqueror-preparation-portafilter',
      image:
        'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
    });
    for (const [type, file] of [
      [PREPARATION_TYPES.MOVE2, 'move2'],
      [PREPARATION_TYPES.METICULOUS, 'meticulous'],
      [PREPARATION_TYPES.XENIA, 'xenia'],
      [PREPARATION_TYPES.GAGGIUINO, 'gaggiuino'],
    ]) {
      expect(preparationPicture(type as PREPARATION_TYPES)).toEqual({
        icon: 'beanconqueror-preparation-portafilter',
        image: `assets/custom-ion-icons/beanconqueror-preparation-${file}.svg`,
      });
    }
    expect(preparationPicture(PREPARATION_TYPES.GAGGIMATE)).toEqual({
      icon: 'beanconqueror-preparation-gaggimate',
    });
  });

  it('finds the picture of every machine among the assets', async () => {
    for (const type of Object.values(PREPARATION_TYPES)) {
      const image = preparationPicture(type).image;
      if (image) {
        const response = await fetch(`/${image}`, { method: 'HEAD' });
        expect(response.ok).withContext(image).toBeTrue();
      }
    }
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

  it('skips stored brews that are no object', () => {
    const uses = toolUses(preparation, [
      null,
      undefined,
      { method_of_preparation: 'p1', method_of_preparation_tools: ['t1'] },
    ]);

    expect(uses.get('t1')).toBe(1);
  });
});

describe('toolUsesAcross', () => {
  const tool = (uuid: string) => ({ config: { uuid } });
  const methods = [
    { config: { uuid: 'p1' }, tools: [tool('t1'), tool('t2')] },
    { config: { uuid: 'p2' }, tools: [tool('t3'), tool('shared')] },
    { config: { uuid: 'p3' }, tools: [tool('shared')] },
  ] as never[];
  const brews: Record<string, unknown[]> = {
    p1: [{ method_of_preparation: 'p1', method_of_preparation_tools: ['t2'] }],
    p2: [
      { method_of_preparation: 'p2', method_of_preparation_tools: ['t3'] },
      {
        method_of_preparation: 'p2',
        method_of_preparation_tools: ['t3', 'shared'],
      },
    ],
    p3: [
      { method_of_preparation: 'p3', method_of_preparation_tools: ['shared'] },
    ],
  };

  it('counts the brews with each tool over the methods, each from its own brews', () => {
    const asked: string[] = [];
    const uses = toolUsesAcross(methods, (uuid) => {
      asked.push(uuid);
      return brews[uuid] ?? [];
    });

    expect(asked).toEqual(['p1', 'p2', 'p3']);
    expect(Object.fromEntries(uses)).toEqual({
      t1: 0,
      t2: 1,
      t3: 2,
      // One tool uuid in two methods (older data) adds the brews of both.
      shared: 2,
    });
  });

  it('is empty without methods', () => {
    expect(toolUsesAcross([], () => []).size).toBe(0);
  });
});

describe('isPreparationTypeOffered', () => {
  it('offers a type behind a feature switch only while it is on', () => {
    expect(isPreparationTypeOffered('V60', {})).toBeTrue();
    expect(isPreparationTypeOffered('SANREMO_YOU', {})).toBeFalse();
    expect(isPreparationTypeOffered('MOVE2', { MOVE2: false })).toBeFalse();
    expect(isPreparationTypeOffered('MOVE2', { MOVE2: true })).toBeTrue();
  });
});

describe('preparationChoices', () => {
  const choice = (
    name: string,
    finished: boolean,
    fields: Record<string, unknown> = {},
  ) => ({
    ...method(name, 'V60', { finished }),
    attachments: [] as string[],
    connectedPreparationDevice: { type: 'NONE' },
    config: { uuid: name },
    ...fields,
  });
  const byName = sort(
    PREPARATION_SORT_AFTER.NAME,
    PREPARATION_SORT_ORDER.ASCENDING,
  );

  it('orders each segment by the sort of the page and shows the last use', () => {
    const preparations = [
      choice('V60', false, {
        attachments: ['photo.jpg'],
        connectedPreparationDevice: { type: 'XENIA' },
      }),
      choice('Aeropress', false),
      choice('Jebena', true),
      choice('Chemex', true),
    ];
    const usage = new Map([
      ['V60', { lastBrew: { config: { unix_timestamp: 1772280000 } } }],
      // A stored brew lacks fields the model fills in.
      ['Aeropress', { lastBrew: {} }],
    ]);

    const choices = preparationChoices(
      preparations as never,
      usage,
      { OPEN: UNSORTED, ARCHIVED: byName },
      false,
    );

    expect(choices.open.map((open) => open.preparation.name)).toEqual([
      'V60',
      'Aeropress',
    ]);
    expect(
      choices.archive.map((archived) => archived.preparation.name),
    ).toEqual(['Chemex', 'Jebena']);
    expect(
      choices.open.map(({ lastUsed, photos, picture, connected }) => ({
        lastUsed,
        photos,
        picture,
        connected,
      })),
    ).toEqual([
      {
        lastUsed: 1772280000,
        photos: true,
        picture: { icon: 'beanconqueror-preparation-v60' },
        connected: true,
      },
      {
        lastUsed: 0,
        photos: false,
        picture: { icon: 'beanconqueror-preparation-v60' },
        connected: false,
      },
    ]);
    expect(choices.archive[0].lastUsed).toBeUndefined();
  });

  it('starts from the order by name in the language when asked to', () => {
    const preparations = [
      choice('Zassenhaus', false),
      choice('Äthiopien', false),
      choice('aeropress', false),
    ];
    const typeSort = sort(
      PREPARATION_SORT_AFTER.TYPE,
      PREPARATION_SORT_ORDER.ASCENDING,
    );

    const names = (sorts: { OPEN: IPreparationPageSort }) =>
      preparationChoices(
        preparations as never,
        new Map(),
        { ...sorts, ARCHIVED: UNSORTED },
        true,
      ).open.map((open) => open.preparation.name);

    expect(names({ OPEN: UNSORTED })).toEqual([
      'aeropress',
      'Äthiopien',
      'Zassenhaus',
    ]);
    // Equal types keep the order by name.
    expect(names({ OPEN: typeSort })).toEqual([
      'aeropress',
      'Äthiopien',
      'Zassenhaus',
    ]);
    // A sort by name compares character codes, as on the page.
    expect(names({ OPEN: byName })).toEqual([
      'aeropress',
      'Zassenhaus',
      'Äthiopien',
    ]);
    expect(preparations[0].name).toBe('Zassenhaus');
  });
});

describe('toolChoices', () => {
  const tool = (name: string, archived = false) => ({ name, archived });

  it('lists the tools of all methods in stored order, current and archived apart', () => {
    const paper = tool('Paper');
    const cloth = tool('Cloth', true);
    const metal = tool('Metal');
    const kettle = tool('Kettle');

    expect(
      toolChoices([{ tools: [paper, cloth, metal] }, { tools: [kettle] }]),
    ).toEqual({
      all: [paper, cloth, metal, kettle],
      open: [paper, metal, kettle],
      archive: [cloth],
    });
    expect(toolChoices([])).toEqual({ all: [], open: [], archive: [] });
  });
});

describe('toolsMatching', () => {
  const tools = [{ name: 'Paper filter' }, { name: 'Metal filter' }];

  it('keeps the tools whose name contains the text, ignoring case', () => {
    expect(toolsMatching(tools, 'METAL')).toEqual([tools[1]]);
    expect(toolsMatching(tools, 'filter')).toEqual(tools);
    expect(toolsMatching(tools, 'cloth')).toEqual([]);
  });

  it('keeps all tools without a search text', () => {
    expect(toolsMatching(tools, '')).toBe(tools);
  });
});

describe('brewsWithoutTool', () => {
  const brew = (
    uuid: unknown,
    tools: unknown,
    preparation = 'v60',
  ): Record<string, unknown> => ({
    config: { uuid, rev: 1 },
    method_of_preparation: preparation,
    method_of_preparation_tools: tools,
    grind_size: '12',
  });

  it('returns the brews of the method with the tool, as stored but without it', () => {
    const brews = [
      brew('a', ['paper', 'kettle', 'paper']),
      brew('b', ['kettle']),
      brew('c', ['paper'], 'jebena'),
    ];

    expect(brewsWithoutTool(brews, 'v60', 'paper')).toEqual([
      brew('a', ['kettle']),
    ]);
    // The stored brews stay as they are.
    expect(brews[0].method_of_preparation_tools).toEqual([
      'paper',
      'kettle',
      'paper',
    ]);
  });

  it('leaves out what it cannot replace by its uuid', () => {
    expect(
      brewsWithoutTool(
        [
          null,
          'text',
          brew('', ['paper']),
          brew(7, ['paper']),
          brew('shared', ['paper']),
          brew('shared', ['paper']),
          brew('no-list', 'paper'),
          {
            method_of_preparation: 'v60',
            method_of_preparation_tools: ['paper'],
          },
        ],
        'v60',
        'paper',
      ),
    ).toEqual([]);
  });
});

describe('withWaterRecorded', () => {
  function stored(uuid: string, water: boolean): IPreparation {
    const preparation = new Preparation();
    preparation.config.uuid = uuid;
    preparation.manage_parameters.water = water;
    return JSON.parse(JSON.stringify(preparation)) as IPreparation;
  }

  it('switches the water on in copies of the methods that lack it', () => {
    const without = stored('without', false);
    const entries = [without, stored('with', true)];

    const changed = withWaterRecorded(entries);

    expect(changed.map((each) => each.config.uuid)).toEqual(['without']);
    expect(changed[0].manage_parameters.water).toBeTrue();
    expect(changed[0].manage_parameters.coffee_type).toBe(
      without.manage_parameters.coffee_type,
    );
    expect(without.manage_parameters.water).toBeFalse();
  });

  it('changes nothing when every method records the water', () => {
    expect(withWaterRecorded([stored('a', true)])).toEqual([]);
  });
});

describe('preparationsShowingTds', () => {
  function method(uuid: string, tds: boolean): IPreparation {
    const preparation = new Preparation();
    preparation.config.uuid = uuid;
    preparation.name = uuid;
    preparation.manage_parameters.tds = tds;
    return JSON.parse(JSON.stringify(preparation)) as IPreparation;
  }

  it('returns copies of the methods that hide it, showing it', () => {
    const hidden = method('hidden', false);
    const methods = [hidden, method('shown', true)];

    const changed = preparationsShowingTds(methods);

    expect(changed.map((preparation) => preparation.config.uuid)).toEqual([
      'hidden',
    ]);
    expect(changed[0].manage_parameters.tds).toBeTrue();
    expect(changed[0]).toEqual({
      ...hidden,
      manage_parameters: { ...hidden.manage_parameters, tds: true },
    });
    expect(hidden.manage_parameters.tds).toBeFalse();
  });

  it('returns nothing when every method shows it', () => {
    expect(preparationsShowingTds([method('shown', true)])).toEqual([]);
  });
});

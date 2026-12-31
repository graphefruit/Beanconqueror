import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { AccessoryKind } from '../../../interfaces/accessory/iAccessory';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import {
  accessoriesOfBrew,
  ACCESSORY_KINDS,
  accessoryFits,
  accessoryKind,
  brewsWithoutAccessory,
  replacedTools,
} from '../accessory-rules';

describe('accessoryKind', () => {
  const kindOf = (kind: unknown) =>
    accessoryKind({ kind: kind as AccessoryKind });

  it('is the stored kind when this version knows it', () => {
    expect(kindOf('general')).toBe('general');
    expect(kindOf('espresso')).toBe('espresso');
    expect(kindOf('filter')).toBe('filter');
  });

  it('is general for a kind of a newer version and for no kind', () => {
    for (const kind of ['cold-brew', '', null, undefined, 3]) {
      expect(kindOf(kind)).withContext(String(kind)).toBe('general');
    }
  });
});

describe('ACCESSORY_KINDS', () => {
  it('is general, espresso, filter, whatever the language', () => {
    expect(ACCESSORY_KINDS).toEqual(['general', 'espresso', 'filter']);
  });
});

describe('accessoryFits', () => {
  type Method = Pick<IPreparation, 'type' | 'style_type' | 'tools'>;
  const accessory = (kind: string, tool_uuids: string[] = []) => ({
    kind: kind as AccessoryKind,
    tool_uuids,
  });
  const method = (
    type: PREPARATION_TYPES,
    style_type?: PREPARATION_STYLE_TYPE,
    tools: string[] = [],
  ): Method => ({
    type,
    style_type,
    tools: tools.map((uuid) => ({
      name: uuid,
      archived: false,
      config: { uuid, unix_timestamp: 1 },
    })),
  });
  const fitting = (of: Method | undefined) =>
    ACCESSORY_KINDS.filter((kind) => accessoryFits(accessory(kind), of));
  const S = PREPARATION_STYLE_TYPE;

  it('offers those for espresso with espresso only, those for filter with every other style', () => {
    const own = PREPARATION_TYPES.CUSTOM_PREPARATION;

    expect(fitting(method(own, S.ESPRESSO))).toEqual(['general', 'espresso']);
    for (const style of [S.POUR_OVER, S.FULL_IMMERSION, S.PERCOLATION]) {
      expect(fitting(method(own, style)))
        .withContext(style)
        .toEqual(['general', 'filter']);
    }
  });

  it('knows the style of an old method that has none stored', () => {
    for (const style of [undefined, null]) {
      expect(fitting(method(PREPARATION_TYPES.PORTAFILTER, style))).toEqual([
        'general',
        'espresso',
      ]);
      expect(fitting(method(PREPARATION_TYPES.V60, style))).toEqual([
        'general',
        'filter',
      ]);
    }
  });

  it('offers all while no method is chosen', () => {
    expect(fitting(undefined)).toEqual(['general', 'espresso', 'filter']);
  });

  it('offers one of another kind with the method whose tool it stands for', () => {
    const v60 = method(PREPARATION_TYPES.V60, S.POUR_OVER, ['scale']);

    expect(accessoryFits(accessory('espresso', ['scale']), v60)).toBeTrue();
    expect(accessoryFits(accessory('espresso', ['other']), v60)).toBeFalse();
    expect(
      accessoryFits(accessory('espresso', ['scale']), { ...v60, tools: null }),
    ).toBeFalse();
  });

  it('offers one of a kind of a newer version as a general one', () => {
    expect(
      accessoryFits(accessory('cold-brew'), method(PREPARATION_TYPES.V60)),
    ).toBeTrue();
  });
});

describe('replacedTools', () => {
  const accessory = (uuid: string, tool_uuids: string[]) => ({
    tool_uuids,
    config: { uuid },
  });

  it('leads from each tool to the accessory standing for it', () => {
    const basket = accessory('basket', ['a', 'b']);
    const tamper = accessory('tamper', ['b', 'c']);

    expect([...replacedTools([basket, tamper])]).toEqual([
      ['a', basket],
      ['b', basket],
      ['c', tamper],
    ]);
  });
});

describe('accessoriesOfBrew', () => {
  const replaced = new Map([['tool', { config: { uuid: 'basket' } }]]);
  const of = (brew: Record<string, unknown>) => [
    ...accessoriesOfBrew(brew, replaced),
  ];

  it('are those it names and those standing for its tools, each once', () => {
    expect(
      of({
        accessories: ['tamper', 'basket', 'tamper'],
        method_of_preparation_tools: ['tool', 'own'],
      }),
    ).toEqual(['tamper', 'basket']);
    expect(of({ method_of_preparation_tools: ['tool'] })).toEqual(['basket']);
  });

  it('are none for a brew without lists, or with damaged ones', () => {
    expect(of({})).toEqual([]);
    expect(
      of({ accessories: null, method_of_preparation_tools: 'tool' }),
    ).toEqual([]);
    expect(of({ accessories: [null, 7] })).toEqual([]);
  });
});

describe('brewsWithoutAccessory', () => {
  /** As older versions and imports left it: texts for numbers, gaps, null. */
  const older = (uuid: string, accessories?: unknown) => ({
    config: { uuid, rev: 1 },
    grind_weight: '16,5',
    rating: null as number | null,
    ...(accessories === undefined ? {} : { accessories }),
  });

  it('returns the brews that name it, all else as stored', () => {
    const brews = [
      older('both', ['basket', 'tamper', 'basket']),
      older('only', ['basket']),
      older('other', ['tamper']),
      older('none'),
    ];
    const before = structuredClone(brews);

    const changed = brewsWithoutAccessory(brews, 'basket');

    expect(changed).toEqual([older('both', ['tamper']), older('only')]);
    expect(Object.keys(changed[1])).not.toContain('accessories');
    expect(brews).toEqual(before);
  });

  it('leaves out brews that share a uuid, and damaged ones', () => {
    expect(
      brewsWithoutAccessory(
        [
          null,
          'text',
          older('shared', ['basket']),
          older('shared', ['tamper']),
          older('', ['basket']),
          older('no-list', 'basket'),
          { accessories: ['basket'] },
        ],
        'basket',
      ),
    ).toEqual([]);
  });
});

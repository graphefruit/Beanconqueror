import moment from 'moment';

import { EMPTY_VALUES, type DraftValues } from '../brew-draft';
import {
  equipmentNames,
  fieldsWithoutChoice,
  type EquipmentSources,
} from '../brew-equipment-rules';
import { kitchen, mill, v60 } from './kitchen-to-brew-in';

const TEXTS: Readonly<Record<string, string>> = {
  PREPARATION_LIST_TODAY: 'today',
};

const TOOLS = [
  { name: 'Sieve', archived: false, config: { uuid: 'sieve' } },
  { name: 'Paper', archived: false, config: { uuid: 'paper' } },
  { name: 'Old spoon', archived: true, config: { uuid: 'spoon' } },
];

function sources(changes: Partial<EquipmentSources> = {}): EquipmentSources {
  const stored = kitchen({
    methods: [v60({ name: 'Hario V60', tools: TOOLS } as object)],
    mills: [
      mill('niche', {
        name: 'Niche Zero',
        burrs: [
          { name: 'Stock', config: { uuid: 'stock' } },
          { name: 'Mizen', config: { uuid: 'mizen' } },
        ],
      } as object),
      mill('comandante', { name: 'Comandante' }),
    ],
  });
  return {
    methods: stored.methods,
    mills: stored.mills,
    waters: [{ name: 'Volvic', finished: false, config: { uuid: 'volvic' } }],
    vessels: [
      { name: 'Jug', weight: 96.5, config: { uuid: 'jug' } },
      { name: '182 g', weight: 182, config: { uuid: 'cup' } },
    ],
    words: {
      t: (key) => TEXTS[key] ?? key,
      language: 'en',
      formats: { date: 'MMM D', withYear: 'MMM D, YYYY' },
      now: moment('2026-12-24T09:00:00'),
    },
    ...changes,
  };
}

function values(changes: Partial<DraftValues>): DraftValues {
  return { ...EMPTY_VALUES, ...changes };
}

describe('what a brew is made with, by its names', () => {
  it('is method, grinder, water, vessel and tools as the user has called them', () => {
    expect(
      equipmentNames(
        values({
          method_of_preparation: 'v60',
          mill: 'comandante',
          water: 'volvic',
          vessel: 'jug',
          method_of_preparation_tools: ['sieve', 'paper'],
        }),
        undefined,
        sources(),
      ),
    ).toEqual({
      method_of_preparation: 'Hario V60',
      mill: 'Comandante',
      water: 'Volvic',
      vessel: 'Jug',
      method_of_preparation_tool: 'Sieve and Paper',
    });
  });

  it('names the burrs of a grinder that has a choice of them', () => {
    const { mill: name } = equipmentNames(
      values({ mill: 'niche', mill_burr: 'mizen' }),
      undefined,
      sources(),
    );

    expect(name).toBe('Niche Zero – Mizen');
  });

  it('names a vessel by its weight where that is all there is of it', () => {
    const { vessel } = equipmentNames(
      values({ vessel: 'cup' }),
      undefined,
      sources(),
    );

    expect(vessel).toBe('182\u00a0g');
  });

  it('has no name for what was deleted, and one also for what is in the archive', () => {
    const names = equipmentNames(
      values({
        method_of_preparation: 'v60',
        mill: 'gone',
        water: 'gone',
        method_of_preparation_tools: ['spoon', 'gone'],
      }),
      undefined,
      sources(),
    );

    expect(names).toEqual({
      method_of_preparation: 'Hario V60',
      method_of_preparation_tool: 'Old spoon',
    });
  });

  it('is with it the time that somebody has set for the brew', () => {
    const at = moment('2026-12-24T07:42:00').unix();

    expect(
      equipmentNames(values({}), at, {
        ...sources(),
        words: {
          ...sources().words,
          t: (key, params) =>
            key === 'BREW_SOURCE.WHEN'
              ? `${params?.day as string}, ${params?.time as string}`
              : (TEXTS[key] ?? key),
        },
      }).set_custom_brew_time,
    ).toBe('today, 07:42');
  });
});

describe('a field that has nothing to choose from', () => {
  const ofV60 = values({ method_of_preparation: 'v60' });

  it('is the water without any, where one in the archive counts for a stored brew alone', () => {
    const old = { name: 'Old', finished: true, config: { uuid: 'old' } };

    expect(fieldsWithoutChoice(ofV60, false, sources())).toEqual(new Set());
    expect(
      fieldsWithoutChoice(ofV60, false, sources({ waters: [old] })),
    ).toEqual(new Set(['water']));
    expect(
      fieldsWithoutChoice(ofV60, true, sources({ waters: [old] })),
    ).toEqual(new Set());
  });

  it('is that of the tools where the method has none', () => {
    const only = (tools: readonly object[]) =>
      sources({
        methods: kitchen({ methods: [v60({ tools } as object)] }).methods,
      });

    expect(fieldsWithoutChoice(ofV60, false, only([]))).toEqual(
      new Set(['method_of_preparation_tool']),
    );
    expect(fieldsWithoutChoice(ofV60, false, only([TOOLS[2]]))).toEqual(
      new Set(['method_of_preparation_tool']),
    );
    expect(fieldsWithoutChoice(ofV60, true, only([TOOLS[2]]))).toEqual(
      new Set(),
    );
  });
});

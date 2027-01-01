import { Bean } from '../../../classes/bean/bean';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type {
  IHandoffBean,
  IHandoffBrew,
  IHandoffEnvelope,
} from '../../../interfaces/brew/IHandoff';
import {
  beanDetails,
  beanMatch,
  handoffProblem,
  HandoffStock,
  HandoffTooMuchError,
  matchByName,
  millMatch,
  missingChoice,
  NameMatch,
  preparationMatch,
  takeoverChoices,
} from '../brew-handoff-rules';

function named<T extends Bean | Mill | Preparation>(
  entry: T,
  name: string,
  more: Partial<T> = {},
): T {
  Object.assign(entry, { name }, more);
  entry.config.uuid = `uuid of ${name}`;
  return entry;
}

const bean = (name: string, more?: Partial<Bean>) =>
  named(new Bean(), name, more);
const mill = (name: string, more?: Partial<Mill>) =>
  named(new Mill(), name, more);
const method = (name: string, type: PREPARATION_TYPES, finished = false) =>
  named(new Preparation(), name, { type, finished });

/** The kind of a match with the names it found. */
function told(match: NameMatch<{ readonly name: string }>): string[] {
  switch (match.kind) {
    case 'exact':
    case 'similar':
      return [match.kind, match.entry.name];
    case 'several':
      return [match.kind, match.by, ...match.entries.map(({ name }) => name)];
    default:
      return [match.kind];
  }
}

describe('matchByName', () => {
  const byName = (names: string[], sent: unknown) =>
    told(
      matchByName(
        names.map((name) => mill(name)),
        sent,
      ),
    );

  it('finds a name whatever its case, outer spaces and way of writing accents', () => {
    expect(byName(['Café Ode'], ' CAFE\u0301 ode ')).toEqual([
      'exact',
      'Café Ode',
    ]);
  });

  it('takes a name that goes on after a whole word as similar, both ways', () => {
    expect(byName(['xBloom Studio'], 'xBloom')).toEqual([
      'similar',
      'xBloom Studio',
    ]);
    expect(byName(['xBloom'], 'xBloom Studio')).toEqual(['similar', 'xBloom']);
    expect(byName(['Odessa'], 'Ode')).toEqual(['none']);
  });

  it('prefers the exact name to a longer one', () => {
    expect(byName(['Ode Gen 2', 'Ode'], 'Ode')).toEqual(['exact', 'Ode']);
  });

  it('leaves the choice when several fit', () => {
    expect(byName(['Ode', 'ode'], 'Ode')).toEqual([
      'several',
      'name',
      'Ode',
      'ode',
    ]);
    expect(byName(['xBloom Studio', 'xBloom Original'], 'xBloom')).toEqual([
      'several',
      'similarName',
      'xBloom Studio',
      'xBloom Original',
    ]);
  });

  it('never finds an archived entry', () => {
    expect(told(matchByName([mill('Ode', { finished: true })], 'Ode'))).toEqual(
      ['none'],
    );
  });

  it('copes with names that are missing or no text', () => {
    expect(byName(['Ode'], '  ')).toEqual(['nameless']);
    expect(byName(['Ode'], undefined)).toEqual(['nameless']);
    const stored = [mill(null), mill('Ode')];
    expect(told(matchByName(stored, 'Ode'))).toEqual(['exact', 'Ode']);
  });
});

describe('beanMatch', () => {
  it('takes the bags of one coffee as one hit: the first in stock', () => {
    const beans = [
      bean('Halo', { packGroupId: 'g', frozenDate: '2026-12-01' }),
      bean('Halo', { packGroupId: 'g', roaster: 'in stock' }),
      bean('Halo', { packGroupId: 'g' }),
    ];
    expect(beanMatch(beans, 'halo')).toEqual({
      kind: 'exact',
      entry: beans[1],
    });
  });

  it('takes the frozen portions of a bag as one hit', () => {
    const portion = { frozenGroupId: 'bag', frozenDate: '2026-12-01' };
    const beans = [bean('Halo Beriti', portion), bean('Halo Beriti', portion)];
    expect(beanMatch(beans, 'Halo')).toEqual({
      kind: 'similar',
      entry: beans[0],
    });
  });

  it('goes from the bag with the name to the one of its coffee to use first', () => {
    const beans = [
      bean('Kiambu AA', { packGroupId: 'g', frozenDate: '2026-12-01' }),
      bean('Kiambu AA 2026', { packGroupId: 'g' }),
    ];
    expect(beanMatch(beans, 'Kiambu AA')).toEqual({
      kind: 'exact',
      entry: beans[1],
    });
  });

  it('knows a coffee by the name of an archived bag while another can be used', () => {
    const archived = bean('Kiambu AA', { packGroupId: 'g', finished: true });
    const open = bean('Kiambu-AA', { packGroupId: 'g' });
    expect(beanMatch([archived, open], 'Kiambu AA')).toEqual({
      kind: 'exact',
      entry: open,
    });

    open.finished = true;
    expect(told(beanMatch([archived, open], 'Kiambu AA'))).toEqual(['none']);
  });

  it('leaves the choice between coffees when the name of one is on an archived bag', () => {
    const beans = [
      bean('Halo', { packGroupId: 'g', finished: true }),
      bean('Halo Beriti', { packGroupId: 'g' }),
      bean('HALO'),
    ];
    expect(told(beanMatch(beans, 'Halo'))).toEqual([
      'several',
      'name',
      'Halo Beriti',
      'HALO',
    ]);
  });

  it('counts coffees, not bags, when several fit', () => {
    const beans = [
      bean('Halo', { packGroupId: 'g' }),
      bean('Halo', { packGroupId: 'g' }),
      bean('HALO'),
    ];
    beans[1].config.uuid = 'second bag';
    expect(told(beanMatch(beans, 'Halo'))).toEqual([
      'several',
      'name',
      'Halo',
      'HALO',
    ]);
  });
});

describe('preparationMatch', () => {
  const { V60, CHEMEX, AEROPRESS } = PREPARATION_TYPES;
  const methods = [
    method('Morning', V60),
    method('Evening', V60),
    method('Glass', CHEMEX),
    method('Old press', AEROPRESS, true),
  ];
  const found = (name: string, type?: string) =>
    told(preparationMatch(methods, name, type));

  it('goes by the type first and by the name among several of it', () => {
    expect(found('Whatever', CHEMEX)).toEqual(['exact', 'Glass']);
    expect(found('evening', V60)).toEqual(['exact', 'Evening']);
    expect(found('Whatever', V60)).toEqual([
      'several',
      'type',
      'Morning',
      'Evening',
    ]);
  });

  it('goes by the name for a type that is unknown, missing or not at hand', () => {
    expect(found('Glass', 'HOVER_BREWER')).toEqual(['exact', 'Glass']);
    expect(found('Glass')).toEqual(['exact', 'Glass']);
    expect(found('Old press', AEROPRESS)).toEqual(['none']);
  });
});

describe('millMatch', () => {
  const burrs = [
    { name: 'SSP', config: { uuid: 'uuid of Ode', unix_timestamp: 0 } },
  ] as Mill['burrs'];
  const merged = mill('Ode', { finished: true });
  const target = mill('Ode Gen 2', { burrs });

  it('leads a merged grinder to the one it went to, with its burrs', () => {
    expect(millMatch([merged, target], 'ode')).toEqual({
      kind: 'exact',
      entry: target,
      burr: 'uuid of Ode',
    });
  });

  it('prefers a current grinder of exactly that name', () => {
    const current = mill('ODE');
    expect(millMatch([merged, target, current], 'Ode')).toEqual({
      kind: 'exact',
      entry: current,
    });
  });
});

describe('takeoverChoices', () => {
  const { V60 } = PREPARATION_TYPES;

  function sent(
    brew: Partial<IHandoffBrew>,
    ofBean?: IHandoffBean,
  ): IHandoffEnvelope {
    return {
      v: 1,
      app: { name: 'Any' },
      brew: {
        date: '2026-12-31T08:00:00Z',
        waterIn: { value: 250, unit: 'ml' },
        beverageOut: { value: 220, unit: 'g' },
        brewTime: 150,
        preparationMethod: 'V60',
        note: '',
        ...brew,
      },
      ...(ofBean && { bean: ofBean }),
      imported: { source: 'any', sourceName: 'Any', schema: 1 },
    };
  }

  const EMPTY: HandoffStock = { beans: [], preparations: [], mills: [] };
  const standings = (
    envelopes: IHandoffEnvelope[],
    stock: Partial<HandoffStock> = {},
  ) =>
    takeoverChoices(envelopes, { ...EMPTY, ...stock }).map(
      ({ of, state, because }) => [of, state, ...(because ? [because] : [])],
    );

  it('suggests the entries that fit, a grinder with a similar name to be checked', () => {
    const choices = takeoverChoices(
      [
        sent(
          { preparationType: V60, grinderName: 'xBloom' },
          { name: 'halo ' },
        ),
      ],
      {
        beans: [bean('Halo')],
        preparations: [method('My dripper', V60)],
        mills: [mill('xBloom Studio')],
      },
    );
    expect(
      choices.map(({ sent: name, state, uuid, brews }) => ({
        name,
        state,
        uuid,
        brews,
      })),
    ).toEqual([
      { name: 'halo', state: 'found', uuid: 'uuid of Halo', brews: [0] },
      { name: 'V60', state: 'found', uuid: 'uuid of My dripper', brews: [0] },
      {
        name: 'xBloom',
        state: 'similar',
        uuid: 'uuid of xBloom Studio',
        brews: [0],
      },
    ]);
  });

  it('creates what an empty app does not have', () => {
    const choices = takeoverChoices(
      [
        sent(
          { preparationType: V60, grinderName: 'Ode' },
          { name: 'Halo', roaster: 'Any', decaffeinated: false, imageUrl: 'x' },
        ),
      ],
      EMPTY,
    );
    expect(choices.map(({ state, creates }) => [state, creates])).toEqual([
      ['new', { from: 0, details: 2 }],
      ['new', { from: 0, details: 0 }],
      ['new', { from: 0, details: 0 }],
    ]);
  });

  it('asks for what was not sent, but leaves a grinder empty', () => {
    expect(standings([sent({ preparationMethod: ' ' })])).toEqual([
      ['bean', 'choose', 'notSent'],
      ['preparation', 'choose', 'notSent'],
      ['mill', 'empty'],
    ]);
  });

  it('asks for a method of an unknown type that is not in the list', () => {
    const envelope = sent(
      { preparationMethod: 'Hover brewer', preparationType: 'HOVER' },
      { name: 'Halo' },
    );
    expect(standings([envelope])[1]).toEqual([
      'preparation',
      'choose',
      'notListed',
    ]);
  });

  it('says how many fit when the user has to tell them apart', () => {
    const [choice] = takeoverChoices([sent({}, { name: 'Halo' })], {
      ...EMPTY,
      beans: [bean('Halo'), bean('halo')],
    });
    expect([choice.state, choice.fitting, choice.uuid]).toEqual([
      'choose',
      2,
      undefined,
    ]);
  });

  it('has one line for each name of several brews, and creates a bean by who tells most', () => {
    const choices = takeoverChoices(
      [
        sent({ grinderName: 'Ode' }, { name: 'Halo' }),
        sent({ grinderName: 'ode' }, { name: 'Other' }),
        sent({}, { name: 'HALO', roaster: 'Any' }),
      ],
      EMPTY,
    );
    expect(
      choices.map(({ of, sent: name, brews }) => [of, name, brews]),
    ).toEqual([
      ['bean', 'Halo', [0, 2]],
      ['bean', 'Other', [1]],
      ['preparation', 'V60', [0, 1, 2]],
      ['mill', 'Ode', [0, 1]],
      ['mill', '', [2]],
    ]);
    expect(choices[0].creates).toEqual({ from: 2, details: 1 });
    expect(new Set(choices.map(({ key }) => key)).size).toBe(choices.length);
  });

  it('waits for the first line without a choice', () => {
    const choices = takeoverChoices([sent({})], EMPTY);
    expect(missingChoice(choices, new Map())).toBe(choices[0]);
    const chosen = new Map([[choices[0].key, 'uuid']]);
    expect(missingChoice(choices, chosen)).toBe(choices[1]);
    chosen.set(choices[1].key, 'uuid');
    expect(missingChoice(choices, chosen)).toBeUndefined();
  });
});

describe('beanDetails', () => {
  it('names what came besides the name, without the picture', () => {
    expect(
      beanDetails({ name: 'Halo', note: 'x', origin: 'y', imageUrl: 'z' }),
    ).toEqual(['origin', 'note']);
    expect(beanDetails(undefined)).toEqual([]);
  });
});

describe('handoffProblem', () => {
  it('tells a link that holds too much from one that cannot be read', () => {
    expect(handoffProblem(new HandoffTooMuchError('x', 'brews'))).toBe(
      'tooMuch',
    );
    expect(handoffProblem(new Error('Payload is not gzip'))).toBe('unreadable');
    expect(handoffProblem(undefined)).toBe('unreadable');
  });
});

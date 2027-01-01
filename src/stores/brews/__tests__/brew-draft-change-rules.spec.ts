import { pick } from 'lodash';

import { BurrMill } from '../../mills/burr-rules';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  FieldChange,
  Origin,
  Origins,
} from '../brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  changeSource,
  EarlierBrewSources,
  enterValue,
  PreparationSources,
  takeSuggestion,
  undoChange,
} from '../brew-draft-change-rules';
import {
  draftFrom,
  DraftPreparation,
  PrefillSwitches,
} from '../brew-draft-rules';
import { prefillIndex } from '../brew-prefill-index';

function stored(
  uuid: string,
  at: number,
  fields: Partial<DraftValues>,
): Record<string, unknown> {
  return { config: { uuid, unix_timestamp: at }, bean: 'kenya', ...fields };
}

const ESPRESSO = { method_of_preparation: 'espresso' };
const V60 = { method_of_preparation: 'v60' };

/** Kenya and Brazil on an espresso machine and a V60, with three grinders. */
const BREWS = {
  onNiche: stored('v60-niche', 5, { ...V60, mill: 'niche', grind_size: '22' }),
  espresso: stored('espresso-kenya', 10, {
    ...ESPRESSO,
    mill: 'niche',
    grind_size: '14',
    grind_weight: 18,
    brew_temperature: 93,
    note: 'sweet',
    vessel: 'cup',
  }),
  espressoBrazil: stored('espresso-brazil', 20, {
    ...ESPRESSO,
    bean: 'brazil',
    mill: 'niche',
    grind_size: '13',
    mill_speed: 800,
  }),
  onBase: stored('df64-base', 24, {
    ...ESPRESSO,
    mill: 'df64',
    grind_size: '30',
  }),
  onSsp: stored('df64-ssp', 25, {
    ...ESPRESSO,
    mill: 'df64',
    mill_burr: 'ssp',
    grind_size: '38',
    mill_speed: 1100,
    mill_timer: 9,
  }),
  v60: stored('v60-kenya', 30, {
    ...V60,
    mill: 'comandante',
    grind_size: '24',
    grind_weight: 15,
    brew_temperature: 96,
    brew_quantity: 250,
    vessel: 'jug',
  }),
  v60Brazil: stored('v60-brazil', 40, {
    ...V60,
    bean: 'brazil',
    mill: 'comandante',
    grind_size: '26',
    grind_weight: 20,
    brew_temperature: 94,
  }),
};
const INDEX = prefillIndex(Object.values(BREWS));

/** Only the DF64 has a second set of burrs, which is installed. */
function grinder(uuid: string): BurrMill {
  const burrs = uuid === 'df64' ? ['df64', 'ssp'] : [];
  return {
    config: { uuid, unix_timestamp: 1 },
    burrs: burrs.map((burr) => ({
      config: { uuid: burr, unix_timestamp: 1 },
      name: burr,
      archived: false,
      ...(burr === 'ssp' ? { installed_at: 2 } : {}),
    })),
  };
}

function sources(
  changes: Partial<PreparationSources> = {},
): PreparationSources {
  return {
    index: () => INDEX,
    openMill: (uuid) => (uuid ? grinder(uuid) : undefined),
    shows: () => true,
    fills: () => true,
    milliseconds: true,
    vesselOf: (preparation) => (preparation === 'v60' ? 'server' : ''),
    ...changes,
  };
}

/** An espresso of Kenya whose fields all have `origin`. */
function espresso(
  origin: Origin | undefined,
  values: Partial<DraftValues> = {},
  entry: BrewDraft['entry'] = 'new',
): BrewDraft {
  const origins = DRAFT_FIELDS.filter(
    (field) => !['bean_type', 'method_of_preparation', 'mill'].includes(field),
  ).map((field) => [field, origin]);
  return {
    entry,
    values: {
      ...EMPTY_VALUES,
      ...ESPRESSO,
      bean: 'kenya',
      mill: 'niche',
      grind_size: '14',
      mill_speed: 900,
      mill_timer: 12,
      grind_weight: 18,
      brew_temperature: 93,
      brew_quantity: 36,
      vessel: 'cup',
      method_of_preparation_tools: ['tamper'],
      ...values,
    },
    origins: origin ? (Object.fromEntries(origins) as Origins) : {},
  };
}

const TAKEN: Origin = {
  kind: 'prefilled',
  rule: 'last-brew',
  brew: 'espresso-kenya',
  at: 10,
};
const OWN: Origin = { kind: 'own' };
const MEASURED: Origin = { kind: 'measured' };

function changeOf(
  { change }: BrewDraft,
  field: DraftField,
): FieldChange | undefined {
  return change.fields.find((other) => other.field === field);
}

type Choice = 'bean' | 'preparation' | 'grinder' | 'burrs';
type Kind = 'new' | 'repeat' | 'off' | 'edit' | 'started';

const KINDS: Record<Kind, string> = {
  new: 'a new brew',
  repeat: 'a repeated brew',
  off: 'a new brew without prefilling',
  edit: 'a stored brew',
  started: 'a brew that has started',
};

/** Makes `choice` in an espresso of Kenya that is of `kind`. */
function after(
  choice: Choice,
  kind: Kind,
  origin: Origin | undefined,
  values: Partial<DraftValues> = {},
): BrewDraft {
  const draft = {
    ...espresso(
      origin,
      {
        ...(choice === 'burrs' && { mill: 'df64', mill_burr: 'df64' }),
        ...values,
      },
      kind === 'repeat' || kind === 'edit' ? kind : 'new',
    ),
    brewed: kind === 'started',
  };
  const from = sources(kind === 'off' ? { fills: () => false } : {});
  switch (choice) {
    case 'bean':
      return changeBean(draft, { bean: 'brazil' }, from);
    case 'preparation':
      return changePreparation(draft, 'v60', from);
    case 'grinder':
      return changeMill(draft, { mill: 'df64' }, from);
    case 'burrs':
      return changeMill(draft, { mill: 'df64', mill_burr: 'ssp' }, from);
  }
}

describe('grind size, speed and timer after a choice', () => {
  type Grind = [grindSize: string, speed: number, timer: number];
  const SAME: Grind = ['14', 900, 12];
  const grindOf = ({ values }: BrewDraft): Grind => [
    values.grind_size,
    values.mill_speed,
    values.mill_timer,
  ];

  /** What was taken over becomes this, and an own grind size is offered that. */
  const EXPECTED: Record<Choice, Record<Kind, [Grind, string?]>> = {
    bean: {
      new: [['13', 900, 12], '13'],
      repeat: [['13', 900, 12], '13'],
      off: [SAME],
      edit: [SAME],
      started: [SAME],
    },
    // A new brew gets the grinder of the last V60 as well, a repeated one not.
    preparation: {
      new: [['24', 0, 0], '24'],
      repeat: [['22', 900, 12], '22'],
      off: [['', 900, 12], '22'],
      edit: [SAME],
      started: [SAME],
    },
    grinder: {
      new: [['38', 1100, 9], '38'],
      repeat: [['38', 900, 12], '38'],
      off: [['', 0, 0], '38'],
      edit: [SAME],
      started: [SAME],
    },
    burrs: {
      new: [['38', 1100, 9], '38'],
      repeat: [['38', 900, 12], '38'],
      off: [['', 0, 0], '38'],
      edit: [SAME],
      started: [SAME],
    },
  };

  for (const choice of Object.keys(EXPECTED) as Choice[]) {
    for (const kind of Object.keys(KINDS) as Kind[]) {
      const [expected, offered] = EXPECTED[choice][kind];

      it(`follow another ${choice} in ${KINDS[kind]} when they were taken over: ${expected.join(', ')}`, () => {
        expect(grindOf(after(choice, kind, TAKEN))).toEqual(expected);
      });

      it(`stay as entered with another ${choice} in ${KINDS[kind]}, and ${offered ?? 'nothing'} is offered`, () => {
        const own = after(choice, kind, OWN);
        expect(grindOf(own)).toEqual(SAME);
        expect(changeOf(own, 'grind_size')?.suggestion?.values).toEqual(
          offered && { grind_size: offered },
        );

        const measured = after(choice, kind, MEASURED);
        expect(grindOf(measured)).toEqual(SAME);
        expect(changeOf(measured, 'grind_size')?.suggestion).toBeUndefined();
      });

      it(`are only filled with another ${choice} in ${KINDS[kind]} where they follow`, () => {
        const empty = { grind_size: '', mill_speed: 0, mill_timer: 0 };
        const follows = kind === 'new' || kind === 'repeat';

        expect(after(choice, kind, undefined, empty).values.grind_size).toBe(
          follows ? expected[0] : '',
        );
      });
    }
  }

  for (const kind of ['started', 'edit'] as const) {
    it(`are those of the grinder before when it is corrected in ${KINDS[kind]}, and come from where they came`, () => {
      const grindOf = { mill: 'niche', method_of_preparation: 'espresso' };
      for (const origin of [TAKEN, MEASURED, OWN, undefined]) {
        const { values, origins, change } = after('grinder', kind, origin);

        expect(values.mill).toBe('df64');
        for (const field of ['grind_size', 'mill_speed', 'mill_timer']) {
          expect(origins[field])
            .withContext(field)
            .toEqual({ ...(origin ?? { kind: 'initial' }), grindOf });
        }
        // Nothing has followed, so there is nothing to tell of.
        expect(change.fields).toEqual([]);
      }
    });
  }

  it('belong to the grinder they were set for, however often that is corrected', () => {
    const once = after('grinder', 'started', TAKEN);

    const twice = changeMill(once, { mill: 'comandante' }, sources());

    expect(twice.origins.grind_size).toEqual(once.origins.grind_size);
    expect(
      after('grinder', 'started', undefined, { grind_size: '' }).origins
        .grind_size,
    ).toBeUndefined();
  });

  it('say what they were set for only where they go by what was corrected', () => {
    const method = after('preparation', 'started', TAKEN);
    const same = changeMill(
      { ...espresso(TAKEN), brewed: true },
      { mill: 'niche', mill_burr: 'niche' },
      sources(),
    );

    expect(method.origins.grind_size).toEqual({
      ...TAKEN,
      grindOf: { mill: 'niche', method_of_preparation: 'espresso' },
    });
    expect(method.origins.mill_speed).toEqual(TAKEN);
    expect(same.origins.grind_size).toEqual(TAKEN);
  });

  it('say which brew they come from', () => {
    const { origins } = after('grinder', 'new', TAKEN);

    expect(origins.grind_size).toEqual({
      kind: 'prefilled',
      rule: 'group-mill-preparation',
      brew: 'df64-ssp',
      at: 25,
    });
    expect(origins.mill).toEqual(OWN);
  });

  it('come from another bean when this one was never ground so', () => {
    const { values, origins } = changeBean(
      espresso(TAKEN),
      { bean: 'ethiopia' },
      sources(),
    );

    expect(values.grind_size).toBe('13');
    expect(origins.grind_size).toEqual(
      jasmine.objectContaining({ rule: 'mill-preparation' }),
    );
  });

  it('stay with the first bean where another one of several goes', () => {
    const next = changeBean(
      espresso(TAKEN, { grind_size: '15', grind_weight: 18 }),
      { bean: 'kenya', grind_weight: 10 },
      sources(),
    );

    expect(next.values.grind_size).toBe('15');
    expect(next.change.fields.map(({ field }) => field)).toEqual([
      'grind_weight',
    ]);
  });

  it('leave a dose that nobody has entered for the bean that stays as empty as it was', () => {
    const next = changeBean(
      espresso(TAKEN, { grind_weight: 18 }),
      { bean: 'brazil', grind_weight: 0, bean_weight_in: 18.4 },
      sources(),
    );

    expect(next.origins.grind_weight).toBeUndefined();
    expect(next.origins.bean_weight_in).toEqual({ kind: 'own' });
  });

  it('follow the burrs named, else those in the grinder', () => {
    const named = { mill: 'df64', mill_burr: 'df64' };

    expect(
      changeMill(espresso(TAKEN), named, sources()).values.grind_size,
    ).toBe('30');
    expect(
      changeMill(espresso(TAKEN), { mill: 'df64' }, sources()).values
        .grind_size,
    ).toBe('38');
  });

  it('are emptied by a grinder without a brew', () => {
    const next = changeMill(espresso(TAKEN), { mill: 'new' }, sources());

    expect(grindOf(next)).toEqual(['', 0, 0]);
    expect(next.origins.grind_size).toBeUndefined();
    expect(changeOf(next, 'grind_size')).toEqual({
      field: 'grind_size',
      became: 'emptied',
      before: { grind_size: '14' },
      after: { grind_size: '' },
    });
  });

  it('go when the form does not show them for the grinder, but nothing else goes', () => {
    const shows = (field: DraftField) =>
      field !== 'mill_speed' && field !== 'brew_quantity';

    const next = changeMill(
      espresso(TAKEN),
      { mill: 'df64' },
      sources({ shows }),
    );

    expect(changeOf(next, 'mill_speed')).toEqual({
      field: 'mill_speed',
      became: 'dropped',
      before: { mill_speed: 900 },
      after: { mill_speed: 0 },
    });
    expect(next.origins.mill_speed).toBeUndefined();
    expect(next.values.brew_quantity).toBe(36);
  });

  it('are not filled in a form without a grind size', () => {
    const next = changeBean(
      espresso(TAKEN, { grind_size: '' }),
      { bean: 'brazil' },
      sources({ shows: (field) => field !== 'grind_size' }),
    );

    expect(next.values.grind_size).toBe('');
  });
});

describe('the other fields after another preparation', () => {
  /** Dose, temperature and amount of water. */
  const recipeOf = ({ values }: BrewDraft) => [
    values.grind_weight,
    values.brew_temperature,
    values.brew_quantity,
  ];
  const SAME = [18, 93, 36];

  for (const [kind, expected] of [
    ['new', [15, 96, 250]],
    ['repeat', SAME],
    ['off', SAME],
    ['edit', SAME],
    ['started', SAME],
  ] as const) {
    it(`are ${expected.join(', ')} in ${KINDS[kind]} when they were taken over`, () => {
      expect(recipeOf(after('preparation', kind, TAKEN))).toEqual([
        ...expected,
      ]);
    });

    it(`stay as entered in ${KINDS[kind]}`, () => {
      const own = after('preparation', kind, OWN);
      expect(recipeOf(own)).toEqual(SAME);
      expect(changeOf(own, 'grind_weight')?.suggestion?.values).toEqual(
        kind === 'new' ? { grind_weight: 15 } : undefined,
      );

      const measured = after('preparation', kind, MEASURED);
      expect(recipeOf(measured)).toEqual(SAME);
      expect(changeOf(measured, 'grind_weight')?.became).toBe(
        kind === 'new' ? 'kept' : undefined,
      );
      expect(changeOf(measured, 'grind_weight')?.suggestion).toBeUndefined();
    });
  }

  it('do not change with the bean or the grinder', () => {
    for (const choice of ['bean', 'grinder', 'burrs'] as const) {
      expect(recipeOf(after(choice, 'new', TAKEN))).toEqual(SAME);
    }
  });

  it('come from the newest brew of the same bean, though another bean was brewed later', () => {
    const { origins } = after('preparation', 'new', TAKEN);

    expect(origins.brew_temperature).toEqual({
      kind: 'prefilled',
      rule: 'group-preparation',
      brew: 'v60-kenya',
      at: 30,
    });
  });

  it('come from the newest brew with the preparation when the bean has none', () => {
    const next = changePreparation(
      espresso(TAKEN, { bean: 'ethiopia' }),
      'v60',
      sources(),
    );

    expect(next.values.brew_temperature).toBe(94);
    expect(next.origins.brew_temperature).toEqual(
      jasmine.objectContaining({ rule: 'preparation', brew: 'v60-brazil' }),
    );
    expect(next.values.bean).toBe('ethiopia');
  });

  it('name the brew that they were looked up in, also where that has none of them', () => {
    const fromOf = ({ change }: BrewDraft) => change.from;
    const V60_OF_KENYA = {
      rule: 'group-preparation',
      brew: 'v60-kenya',
      at: 30,
    } as const;

    expect(fromOf(after('preparation', 'new', TAKEN))).toEqual(V60_OF_KENYA);
    expect(fromOf(after('preparation', 'new', OWN))).toEqual(V60_OF_KENYA);

    // Nobody has made one, or nothing is looked up.
    const unused = changePreparation(espresso(TAKEN), 'aeropress', sources());
    expect(fromOf(unused)).toBeUndefined();
    for (const kind of ['off', 'repeat', 'edit', 'started'] as const) {
      expect(fromOf(after('preparation', kind, TAKEN)))
        .withContext(kind)
        .toBeUndefined();
    }
    for (const choice of ['bean', 'grinder', 'burrs'] as const) {
      expect(fromOf(after(choice, 'new', TAKEN))).toBeUndefined();
    }
  });

  it('are emptied when the preparation was never used or its brew has no value', () => {
    const unused = changePreparation(espresso(TAKEN), 'aeropress', sources());
    expect(recipeOf(unused)).toEqual([0, 0, 0]);
    expect(unused.values.mill).toBe('niche');
    expect(unused.values.grind_size).toBe('');

    const without = after('preparation', 'new', TAKEN, { note: 'sweet' });
    expect(without.values.note).toBe('');
    expect(changeOf(without, 'note').became).toBe('emptied');
  });

  it('follow only where the settings take them over', () => {
    const next = changePreparation(
      espresso(TAKEN),
      'v60',
      sources({ fills: (field) => field === 'brew_temperature' }),
    );

    expect(recipeOf(next)).toEqual([18, 96, 36]);
    expect(next.values.mill).toBe('niche');
    expect(next.values.vessel).toBe('cup');
  });

  it('are those of a brew that was started with the preparation', () => {
    const settings = {
      manage_parameters: { set_last_coffee_brew: true },
      default_last_coffee_parameters: {},
      repeat_coffee_parameters: {},
    } as unknown as PrefillSwitches;
    for (const field of DRAFT_FIELDS) {
      Object.assign(settings.manage_parameters, { [field]: true });
      Object.assign(settings.default_last_coffee_parameters, { [field]: true });
    }
    const preparation: DraftPreparation = {
      ...settings,
      use_custom_parameters: false,
      tools: [],
    };
    const startFrom = (brew: object) =>
      draftFrom(brew, {
        entry: 'new',
        index: () => INDEX,
        values: EMPTY_VALUES,
        preparation,
        settings,
        milliseconds: true,
        openBean: () => true,
        openPreparation: () => preparation,
        openMill: grinder,
        vesselOf: (method) => (method === 'v60' ? 'server' : 'cup'),
      });

    const changedTo = changePreparation(
      startFrom(BREWS.espresso),
      'v60',
      sources(),
    );

    expect(changedTo.values).toEqual(startFrom(BREWS.v60).values);
  });

  it('leave the weights of several beans to its parts', () => {
    const parts = [
      { bean: 'kenya', grind_weight: 9 },
      { bean: 'brazil', grind_weight: 9 },
    ];

    const next = after('preparation', 'new', TAKEN, { bean_parts: parts });

    expect(next.values.grind_weight).toBe(18);
    expect(next.values.bean_parts).toEqual(parts);
    expect(next.values.brew_temperature).toBe(96);
  });
});

describe('grinder, vessel and accessories after another preparation', () => {
  it('bring the grinder of that brew, which goes first in the list', () => {
    const next = after('preparation', 'new', TAKEN);

    expect(next.values.mill).toBe('comandante');
    expect(next.change.fields[0]).toEqual({
      field: 'mill',
      became: 'changed',
      before: { mill: 'niche' },
      after: { mill: 'comandante', mill_burr: undefined },
    });
  });

  it('keep a grinder the user chose, one that is archived out and that of a repeated brew', () => {
    const chosen = changeMill(espresso(TAKEN), { mill: 'niche' }, sources());
    const own = changePreparation(chosen, 'v60', sources());
    expect([own.values.mill, own.values.grind_size]).toEqual(['niche', '22']);
    expect(changeOf(own, 'mill')).toBeUndefined();

    const archived = changePreparation(
      espresso(TAKEN),
      'v60',
      sources({ openMill: () => undefined }),
    );
    expect(archived.values.mill).toBe('niche');
    expect(archived.values.grind_size).toBe('22');
    // Speed and timer belong to the grinder, which stayed.
    expect(archived.values.mill_speed).toBe(900);

    expect(after('preparation', 'repeat', TAKEN).values.mill).toBe('niche');
  });

  for (const [kind, expected] of [
    ['new', 'server'],
    ['repeat', 'server'],
    ['off', 'cup'],
    ['edit', 'cup'],
    ['started', 'cup'],
  ] as const) {
    it(`give ${KINDS[kind]} the vessel "${expected}", but never replace a chosen one`, () => {
      const next = after('preparation', kind, TAKEN);
      expect(next.values.vessel).toBe(expected);
      if (expected === 'server') {
        expect(next.origins.vessel).toEqual({
          kind: 'prefilled',
          rule: 'vessel-of-preparation',
        });
      }

      const own = after('preparation', kind, OWN);
      expect(own.values.vessel).toBe('cup');
      expect(changeOf(own, 'vessel')).toBeUndefined();
    });

    it(`take the accessories out of ${KINDS[kind]}, also chosen ones`, () => {
      for (const origin of [TAKEN, OWN, undefined]) {
        const next = after('preparation', kind, origin);

        expect(next.values.method_of_preparation_tools).toEqual([]);
        expect(next.origins.method_of_preparation_tool).toBeUndefined();
        expect(changeOf(next, 'method_of_preparation_tool')).toEqual({
          field: 'method_of_preparation_tool',
          became: 'emptied',
          before: { method_of_preparation_tools: ['tamper'] },
          after: { method_of_preparation_tools: [] },
        });
      }
    });
  }

  it('leave speed and timer alone when that brew had the same grinder', () => {
    const next = changePreparation(
      espresso(TAKEN, { mill: 'comandante', mill_burr: '' }),
      'v60',
      sources(),
    );

    expect(changeOf(next, 'mill')).toBeUndefined();
    expect(next.values.mill_speed).toBe(900);
  });

  describe('from a brew on burrs that are not in the grinder any more', () => {
    const from = sources({
      index: () =>
        prefillIndex([
          stored('v60-df64', 50, { ...V60, mill: 'df64', grind_size: '60' }),
          stored('df64-ssp', 60, {
            ...ESPRESSO,
            mill: 'df64',
            mill_burr: 'ssp',
          }),
        ]),
    });

    it('bring that grinder with the burrs that are in it, and no grind size of others', () => {
      const next = changePreparation(espresso(TAKEN), 'v60', from);

      expect(changeOf(next, 'mill')).toEqual({
        field: 'mill',
        became: 'changed',
        before: { mill: 'niche' },
        after: { mill: 'df64', mill_burr: 'ssp' },
      });
      expect(next.values.grind_size).toBe('');
    });

    it('leave grinder and burrs alone when the brew has that grinder already', () => {
      for (const [mill_burr, grindSize] of [
        ['ssp', ''],
        ['df64', '60'],
        [undefined, ''],
      ]) {
        const next = changePreparation(
          espresso(TAKEN, { mill: 'df64', mill_burr }),
          'v60',
          from,
        );

        expect(changeOf(next, 'mill')).toBeUndefined();
        expect(next.values.mill_burr).toBe(mill_burr);
        expect(next.values.mill_speed).toBe(900);
        expect(next.values.grind_size).toBe(grindSize);
      }
    });
  });

  it('take no vessel into a form without one', () => {
    const next = changePreparation(
      espresso(TAKEN),
      'v60',
      sources({ shows: (field) => field !== 'vessel' }),
    );

    expect(next.values.vessel).toBe('');
    expect(next.origins.vessel).toBeUndefined();
  });

  it('empty the vessel when none was used with the preparation', () => {
    const next = changePreparation(
      espresso(TAKEN),
      'v60',
      sources({ vesselOf: () => '' }),
    );

    expect(next.values.vessel).toBe('');
    expect(next.origins.vessel).toBeUndefined();
  });
});

describe('a field that the form of another preparation does not show', () => {
  const shows = (field: DraftField) => field !== 'brew_temperature';

  it('is dropped, whether it was taken over or entered', () => {
    for (const origin of [TAKEN, OWN, undefined]) {
      const next = changePreparation(
        espresso(origin),
        'v60',
        sources({ shows }),
      );

      expect(next.values.brew_temperature).toBe(0);
      expect(next.origins.brew_temperature).toBeUndefined();
      expect(changeOf(next, 'brew_temperature')).toEqual({
        field: 'brew_temperature',
        became: 'dropped',
        before: { brew_temperature: 93 },
        after: { brew_temperature: 0 },
      });
    }
  });

  it('is dropped also without prefilling and in a repeated brew', () => {
    for (const changes of [
      { from: sources({ shows, fills: () => false }), entry: 'new' as const },
      { from: sources({ shows }), entry: 'repeat' as const },
    ]) {
      const next = changePreparation(
        espresso(OWN, {}, changes.entry),
        'v60',
        changes.from,
      );

      expect(next.values.brew_temperature).toBe(0);
    }
  });

  it('keeps what a device measured, and a stored brew keeps everything', () => {
    const measured = changePreparation(
      espresso(MEASURED),
      'v60',
      sources({ shows }),
    );
    expect(measured.values.brew_temperature).toBe(93);

    const edited = changePreparation(
      espresso(undefined, {}, 'edit'),
      'v60',
      sources({ shows }),
    );
    expect(edited.values.brew_temperature).toBe(93);
  });

  it('is not mentioned when it was empty', () => {
    const next = changePreparation(
      espresso(TAKEN, { brew_temperature: 0 }),
      'v60',
      sources({ shows }),
    );

    expect(changeOf(next, 'brew_temperature')).toBeUndefined();
  });
});

describe('the list of what a choice changed', () => {
  it('holds every field with its value before and after', () => {
    const draft = enterValue(
      espresso(TAKEN),
      'brew_temperature',
      { brew_temperature: 90 },
      'own',
    );

    const { of, fields } = changePreparation(draft, 'v60', sources()).change;

    expect(of).toBe('method_of_preparation');
    expect(
      fields.map(({ field, became, before, after: now }) => [
        field,
        became,
        ...DRAFT_KEYS[field]
          .slice(0, 1)
          .flatMap((key) => [before[key], now[key]]),
      ]),
    ).toEqual([
      ['mill', 'changed', 'niche', 'comandante'],
      ['grind_size', 'changed', '14', '24'],
      ['grind_weight', 'changed', 18, 15],
      ['mill_speed', 'emptied', 900, 0],
      ['mill_timer', 'emptied', 12, 0],
      ['brew_temperature', 'kept', 90, 90],
      ['brew_quantity', 'changed', 36, 250],
      ['method_of_preparation_tool', 'emptied', ['tamper'], []],
      ['vessel', 'changed', 'cup', 'server'],
    ]);
  });

  it('is empty when nothing followed', () => {
    expect(
      changeBean(
        espresso(OWN, { grind_size: '13' }),
        { bean: 'brazil' },
        sources(),
      ).change.fields,
    ).toEqual([]);
    expect(after('bean', 'edit', undefined).change.fields).toEqual([]);
  });

  it('leaves out a value that comes from another brew now but is the same', () => {
    const next = changeBean(
      espresso(TAKEN, { grind_size: '13' }),
      { bean: 'brazil' },
      sources(),
    );

    expect(next.change.fields).toEqual([]);
    expect(next.origins.grind_size).toEqual(
      jasmine.objectContaining({ brew: 'espresso-brazil' }),
    );
  });

  it('comes with the draft before the choice, which stays as it was', () => {
    const draft = espresso(TAKEN, {
      bean_parts: [
        { bean: 'kenya', grind_weight: 9 },
        { bean: 'brazil', grind_weight: 9 },
      ],
    });
    const before = structuredClone(draft);

    const next = changeBean(draft, { bean: 'brazil' }, sources());

    expect(next.values.bean).toBe('brazil');
    expect(next.values.bean_parts).toBeUndefined();
    expect(next.change.before).toBe(draft);
    expect(draft).toEqual(before);
  });
});

describe('another earlier brew to fill from', () => {
  /** An older espresso of Kenya on the same grinder, finer and hotter. */
  const YESTERDAY = stored('espresso-yesterday', 8, {
    ...ESPRESSO,
    mill: 'niche',
    grind_size: '15',
    mill_speed: 700,
    grind_weight: 17,
    brew_temperature: 94,
    brew_quantity: 34,
    method_of_preparation_tools: ['tamper', 'filter', 'sold'],
    vessel: 'glass',
  });
  /** One on the grinder with two sets of burrs, ground with the original ones. */
  const ON_DF64 = stored('espresso-df64', 9, {
    ...ESPRESSO,
    mill: 'df64',
    grind_size: '31',
    mill_speed: 1000,
    grind_weight: 17,
  });
  const from = (changes: Partial<EarlierBrewSources> = {}) => ({
    ...sources(),
    tools: ['tamper', 'filter', 'sold'].map((uuid) => ({
      config: { uuid },
      archived: uuid === 'sold',
    })),
    ...changes,
  });

  it('brings all that was taken over from the one before', () => {
    const { values, origins, change } = changeSource(
      espresso(TAKEN),
      YESTERDAY,
      from(),
    );

    expect(values).toEqual({
      ...espresso(TAKEN).values,
      grind_size: '15',
      mill_speed: 700,
      mill_timer: 0,
      grind_weight: 17,
      brew_temperature: 94,
      brew_quantity: 34,
      method_of_preparation_tools: ['tamper', 'filter'],
    });
    expect(origins.grind_weight).toEqual({
      kind: 'prefilled',
      rule: 'chosen',
      brew: 'espresso-yesterday',
      at: 8,
    });
    expect(origins.mill_timer).toBeUndefined();
    expect(change.from).toEqual({
      rule: 'chosen',
      brew: 'espresso-yesterday',
      at: 8,
    });
  });

  it('is what a brew opened with it would have', () => {
    const everything = Object.fromEntries(
      DRAFT_FIELDS.map((field) => [field, true]),
    );
    const settings = {
      manage_parameters: { ...everything, set_last_coffee_brew: true },
      default_last_coffee_parameters: everything,
      repeat_coffee_parameters: everything,
    } as unknown as PrefillSwitches;
    const preparation: DraftPreparation = {
      ...settings,
      use_custom_parameters: false,
      tools: from().tools,
    };
    for (const entry of ['new', 'repeat'] as const) {
      const openedWith = (brew: object) =>
        draftFrom(brew, {
          entry,
          index: () => INDEX,
          values: EMPTY_VALUES,
          preparation,
          settings,
          milliseconds: true,
          openBean: () => true,
          openPreparation: () => preparation,
          openMill: grinder,
          vesselOf: () => 'cup',
        });

      for (const [name, brew] of Object.entries({ YESTERDAY, ON_DF64 })) {
        expect(changeSource(openedWith(BREWS.espresso), brew, from()).values)
          .withContext(`${entry} ${name}`)
          .toEqual(openedWith(brew).values);
      }
    }
  });

  it('leaves a typed dose, for which it has a suggestion', () => {
    const draft = enterValue(
      espresso(TAKEN),
      'grind_weight',
      { grind_weight: 18.4 },
      'own',
    );

    const next = changeSource(draft, YESTERDAY, from());

    expect(next.values.grind_weight).toBe(18.4);
    expect(next.origins.grind_weight).toEqual(OWN);
    expect(changeOf(next, 'grind_weight')).toEqual({
      field: 'grind_weight',
      became: 'kept',
      before: { grind_weight: 18.4 },
      after: { grind_weight: 18.4 },
      suggestion: {
        values: { grind_weight: 17 },
        source: { rule: 'chosen', brew: 'espresso-yesterday', at: 8 },
      },
    });
    expect(takeSuggestion(next, 'grind_weight').values.grind_weight).toBe(17);
  });

  it('leaves all that was entered, own accessories as well', () => {
    for (const origin of [OWN, MEASURED]) {
      const draft = espresso(origin);

      expect(changeSource(draft, YESTERDAY, from()).values).toEqual(
        draft.values,
      );
    }
    expect(
      changeOf(
        changeSource(espresso(OWN), YESTERDAY, from()),
        'method_of_preparation_tool',
      ).suggestion.values,
    ).toEqual({ method_of_preparation_tools: ['tamper', 'filter'] });
  });

  it('lists every field with its value before and after', () => {
    const draft = enterValue(
      espresso(TAKEN),
      'brew_temperature',
      { brew_temperature: 90 },
      'own',
    );

    const { of, fields, before } = changeSource(draft, ON_DF64, from()).change;

    expect(of).toBe('source');
    expect(before).toBe(draft);
    expect(
      fields.map(({ field, became, before: old, after: now }) => {
        const [key] = DRAFT_KEYS[field];
        return [field, became, old[key], now[key]];
      }),
    ).toEqual([
      ['mill', 'changed', 'niche', 'df64'],
      ['grind_size', 'changed', '14', '38'],
      ['grind_weight', 'changed', 18, 17],
      ['mill_speed', 'changed', 900, 1100],
      ['mill_timer', 'changed', 12, 9],
      ['brew_quantity', 'emptied', 36, 0],
      ['method_of_preparation_tool', 'emptied', ['tamper'], []],
    ]);
  });

  it('is empty when the same brew is chosen again', () => {
    const next = changeSource(espresso(TAKEN), YESTERDAY, from());

    expect(changeSource(next, YESTERDAY, from()).change.fields).toEqual([]);
  });

  describe('that was ground otherwise', () => {
    it('brings its grinder with the burrs that are in it, and no grind size of others', () => {
      const { values } = changeSource(espresso(TAKEN), ON_DF64, from());

      expect(pick(values, ['mill', 'mill_burr', 'grind_size'])).toEqual({
        mill: 'df64',
        mill_burr: 'ssp',
        grind_size: '38',
      });
    });

    it('brings a repeated brew its own burrs with their grind size', () => {
      const { values } = changeSource(
        espresso(TAKEN, {}, 'repeat'),
        ON_DF64,
        from(),
      );

      expect(
        pick(values, ['mill', 'mill_burr', 'grind_size', 'mill_speed']),
      ).toEqual({
        mill: 'df64',
        mill_burr: 'df64',
        grind_size: '31',
        mill_speed: 1000,
      });
      const onSsp = { mill: 'df64', mill_burr: 'ssp' };
      expect(
        changeSource(espresso(TAKEN, onSsp, 'repeat'), ON_DF64, from()).values
          .mill_burr,
      ).toBe('df64');
    });

    it('leaves a grinder the user chose, with the grind size that fits it', () => {
      const chosen = changeMill(
        espresso(TAKEN, { mill: 'df64' }),
        { mill: 'niche' },
        sources(),
      );

      const next = changeSource(chosen, ON_DF64, from());

      expect(pick(next.values, ['mill', 'grind_size', 'grind_weight'])).toEqual(
        { mill: 'niche', grind_size: '14', grind_weight: 17 },
      );
      expect(changeOf(next, 'mill')).toBeUndefined();
    });

    it('leaves the grinder where that of the other brew is archived or not taken over', () => {
      for (const changes of [
        {
          openMill: (uuid: string) =>
            uuid === 'niche' ? grinder(uuid) : undefined,
        },
        { fills: (field: DraftField) => field !== 'mill' },
      ]) {
        const next = changeSource(espresso(TAKEN), ON_DF64, from(changes));

        expect(
          pick(next.values, ['mill', 'grind_size', 'grind_weight']),
        ).toEqual({ mill: 'niche', grind_size: '14', grind_weight: 17 });
      }
    });

    it('takes away what its grinder does not have, whoever has entered it', () => {
      const withoutSpeed = from({ shows: (field) => field !== 'mill_speed' });

      for (const origin of [TAKEN, OWN]) {
        const draft = espresso(origin, { mill_speed: 700 });
        const next = changeSource(draft, ON_DF64, withoutSpeed);

        expect(next.values.mill_speed).toBe(0);
        expect(next.origins.mill_speed).toBeUndefined();
        expect(changeOf(next, 'mill_speed')?.became).toBe('dropped');
      }
    });

    it('brings its grinder to a brew that has none', () => {
      const { values } = changeSource(
        espresso(TAKEN, { mill: '', grind_size: '' }),
        YESTERDAY,
        from(),
      );

      expect(pick(values, ['mill', 'grind_size'])).toEqual({
        mill: 'niche',
        grind_size: '15',
      });
    });

    it('does not mention a grinder whose burrs only the draft leaves unnamed', () => {
      const next = changeSource(
        espresso(TAKEN, { mill: 'df64', mill_burr: '', grind_size: '38' }),
        ON_DF64,
        from(),
      );

      expect(changeOf(next, 'mill')).toBeUndefined();
      expect(changeOf(next, 'grind_size')).toBeUndefined();
    });
  });

  it('leaves bean and preparation, and the vessel that goes with a preparation', () => {
    const other = { ...YESTERDAY, bean: 'brazil' };

    const next = changeSource(espresso(TAKEN), other, from());
    expect(
      pick(next.values, ['bean', 'method_of_preparation', 'vessel']),
    ).toEqual({ ...ESPRESSO, bean: 'kenya', vessel: 'cup' });

    // A repeated brew has the vessel of the brew that it repeats.
    expect(
      changeSource(espresso(TAKEN, {}, 'repeat'), other, from()).values.vessel,
    ).toBe('glass');
  });

  it('fills only what is shown and taken over', () => {
    const only =
      (...fields: DraftField[]) =>
      (field: DraftField) =>
        fields.includes(field);

    for (const changes of [
      { fills: only('brew_temperature') },
      { shows: only('brew_temperature') },
    ]) {
      const { values } = changeSource(
        espresso(TAKEN),
        YESTERDAY,
        from(changes),
      );

      expect(values).toEqual({
        ...espresso(TAKEN).values,
        brew_temperature: 94,
      });
    }
  });

  it('leaves the weights of several beans to its parts', () => {
    const parts = [
      { bean: 'kenya', grind_weight: 9 },
      { bean: 'brazil', grind_weight: 9 },
    ];

    const { values } = changeSource(
      espresso(TAKEN, { bean_parts: parts }),
      YESTERDAY,
      from(),
    );

    expect(values.grind_weight).toBe(18);
    expect(values.bean_parts).toEqual(parts);
    expect(values.brew_temperature).toBe(94);
  });

  it('takes the times in full seconds without their milliseconds', () => {
    const timed = { ...YESTERDAY, brew_time: 28, brew_time_milliseconds: 300 };
    const timeWith = (milliseconds: boolean) => {
      const { values } = changeSource(
        espresso(TAKEN),
        timed,
        from({ milliseconds }),
      );
      return [values.brew_time, values.brew_time_milliseconds];
    };

    expect(timeWith(true)).toEqual([28, 300]);
    expect(timeWith(false)).toEqual([28, 0]);
  });

  it('changes nothing in a stored brew or one that has started', () => {
    const edited = espresso(undefined, {}, 'edit');
    const started = { ...espresso(TAKEN), brewed: true };

    expect(changeSource(edited, YESTERDAY, from())).toBe(edited);
    expect(changeSource(started, YESTERDAY, from())).toBe(started);
  });

  describe('taken back', () => {
    const everything = () => true;

    it('gives every value back with where it came from', () => {
      const draft = espresso(TAKEN);

      expect(undoChange(changeSource(draft, ON_DF64, from()), everything)).toBe(
        draft,
      );
    });

    it('leaves what was entered since, a grind size on the same grinder as well', () => {
      let draft = changeSource(espresso(TAKEN), YESTERDAY, from());
      draft = enterValue(draft, 'grind_size', { grind_size: '14.5' }, 'own');
      draft = enterValue(draft, 'note', { note: 'wet' }, 'own');

      const undone = undoChange(draft, everything);

      expect(
        pick(undone.values, ['grind_size', 'note', 'grind_weight']),
      ).toEqual({ grind_size: '14.5', note: 'wet', grind_weight: 18 });
      expect(undone.origins.grind_size).toEqual(
        jasmine.objectContaining({ kind: 'own' }),
      );
    });

    it('takes a grind size with the grinder it was entered for', () => {
      const draft = enterValue(
        changeSource(espresso(TAKEN), ON_DF64, from()),
        'grind_size',
        { grind_size: '37' },
        'own',
      );

      expect(
        pick(undoChange(draft, everything).values, ['mill', 'grind_size']),
      ).toEqual({ mill: 'niche', grind_size: '14' });
    });

    it('goes back one source at a time', () => {
      const first = changeSource(espresso(TAKEN), YESTERDAY, from());
      const second = changeSource(first, ON_DF64, from());

      expect(undoChange(second, everything)).toBe(first);
    });
  });
});

describe('enterValue', () => {
  it('makes a value stay with the choices to come', () => {
    for (const kind of ['own', 'measured'] as const) {
      const draft = enterValue(
        espresso(TAKEN),
        'grind_weight',
        { grind_weight: 18.4 },
        kind,
      );

      const next = changePreparation(draft, 'v60', sources());

      expect(next.values.grind_weight).toBe(18.4);
      expect(next.origins.grind_weight).toEqual({ kind });
    }
  });

  it('counts a field the user emptied as entered', () => {
    const draft = enterValue(
      espresso(TAKEN),
      'grind_weight',
      { grind_weight: 0 },
      'own',
    );

    const next = changePreparation(draft, 'v60', sources());

    expect(next.values.grind_weight).toBe(0);
    expect(changeOf(next, 'grind_weight').suggestion.values).toEqual({
      grind_weight: 15,
    });
  });

  it('tells a field that was cleared from one with a typed 0', () => {
    const cleared = enterValue(espresso(TAKEN), 'brew_time', 'emptied', 'own');
    expect(cleared.values.brew_time).toBe(0);
    expect(cleared.origins.brew_time).toEqual({ kind: 'own', emptied: true });

    const draft = enterValue(espresso(TAKEN), 'grind_weight', 'emptied', 'own');
    const next = changePreparation(draft, 'v60', sources());
    expect(next.values.grind_weight).toBe(0);
    expect(next.origins.grind_weight).toEqual({ kind: 'own', emptied: true });
    expect(changeOf(next, 'grind_weight').became).toBe('kept');
    expect(changeOf(next, 'grind_weight').suggestion.values).toEqual({
      grind_weight: 15,
    });

    const typed = enterValue(draft, 'grind_weight', { grind_weight: 0 }, 'own');
    expect(typed.origins.grind_weight).toEqual(OWN);
  });

  it('takes the place of all that stood there: a second bean, burrs, milliseconds', () => {
    const draft = espresso(TAKEN, {
      bean: 'brazil',
      bean_parts: [
        { bean: 'brazil', grind_weight: 9 },
        { bean: 'kenya', grind_weight: 9 },
      ],
      mill: 'df64',
      mill_burr: 'ssp',
      brew_time: 28,
      brew_time_milliseconds: 500,
    });
    const entered = (
      field: DraftField,
      content: Partial<DraftValues>,
    ): Partial<DraftValues> => {
      const { values } = enterValue(draft, field, content, 'own');
      return pick(values, DRAFT_KEYS[field]);
    };

    expect(entered('bean_type', { bean: 'kenya' })).toEqual({ bean: 'kenya' });
    expect(entered('mill', { mill: 'niche' })).toEqual({ mill: 'niche' });
    expect(entered('brew_time', { brew_time: 30 })).toEqual({
      brew_time: 30,
      brew_time_milliseconds: 0,
    });
  });

  it('leaves the unit of an amount that was cleared', () => {
    const ml = 'ML' as DraftValues['brew_quantity_type'];
    const draft = espresso(TAKEN, { brew_quantity_type: ml });

    const { values } = enterValue(draft, 'brew_quantity', 'emptied', 'own');

    expect([values.brew_quantity, values.brew_quantity_type]).toEqual([0, ml]);
  });

  it('chooses a unit without making a value of an empty field, or a typed one of a weighed', () => {
    const ml = {
      brew_quantity_type: 'ML' as DraftValues['brew_quantity_type'],
    };
    const amount = (brew_quantity: number, origin: Origin | undefined) => {
      const { values, origins } = enterValue(
        espresso(origin, { brew_quantity }),
        'brew_quantity',
        ml,
        'own',
      );
      expect(values.brew_quantity_type).toBe(ml.brew_quantity_type);
      return [values.brew_quantity, origins.brew_quantity];
    };

    expect(amount(0, undefined)).toEqual([0, undefined]);
    expect(amount(250, TAKEN)).toEqual([250, OWN]);
    expect(amount(221, MEASURED)).toEqual([221, MEASURED]);
    const cleared: Origin = { kind: 'own', emptied: true };
    expect(amount(0, cleared)).toEqual([0, cleared]);
  });

  it('remembers what a grind size was entered for', () => {
    const draft = enterValue(
      espresso(TAKEN, { mill: 'df64', mill_burr: 'ssp' }),
      'grind_size',
      { grind_size: '37' },
      'own',
    );

    const next = changeMill(draft, { mill: 'niche' }, sources());

    expect(next.values.grind_size).toBe('37');
    expect(next.origins.grind_size).toEqual({
      kind: 'own',
      grindOf: {
        mill: 'df64',
        mill_burr: 'ssp',
        method_of_preparation: 'espresso',
      },
    });
  });

  it('takes the field out of the list of the last change', () => {
    const next = after('preparation', 'new', TAKEN);

    const typed = enterValue(
      enterValue(next, 'grind_weight', { grind_weight: 16 }, 'own'),
      'grind_weight',
      { grind_weight: 16.5 },
      'own',
    );

    expect(changeOf(next, 'grind_weight').became).toBe('changed');
    expect(changeOf(typed, 'grind_weight')).toBeUndefined();
    expect(typed.change.entered).toEqual(['grind_weight']);
  });
});

describe('takeSuggestion', () => {
  it('takes the other value over with its source', () => {
    const next = after('preparation', 'new', OWN);

    const taken = takeSuggestion(next, 'grind_weight');

    expect(taken.values.grind_weight).toBe(15);
    expect(taken.origins.grind_weight).toEqual({
      kind: 'prefilled',
      rule: 'group-preparation',
      brew: 'v60-kenya',
      at: 30,
    });
    expect(changeOf(taken, 'grind_weight')).toEqual({
      field: 'grind_weight',
      became: 'changed',
      before: { grind_weight: 18 },
      after: { grind_weight: 15 },
    });
    expect(taken.values.brew_temperature).toBe(93);
  });

  it('does nothing where nothing is offered', () => {
    const next = after('preparation', 'new', MEASURED);

    expect(takeSuggestion(next, 'grind_weight')).toBe(next);
    expect(takeSuggestion(espresso(OWN), 'grind_weight')).toEqual(
      espresso(OWN),
    );
  });
});

describe('undoChange', () => {
  const everything = () => true;

  it('brings back every value and where it came from', () => {
    for (const choice of ['bean', 'preparation', 'grinder', 'burrs'] as const) {
      const next = after(choice, 'new', TAKEN);

      expect(undoChange(next, everything)).toBe(next.change.before);
    }
  });

  it('keeps what was entered since, but not a grind size', () => {
    let draft = after('preparation', 'new', TAKEN);
    draft = enterValue(draft, 'note', { note: 'wet' }, 'own');
    draft = enterValue(
      draft,
      'grind_weight',
      { grind_weight: 15.2 },
      'measured',
    );
    draft = enterValue(draft, 'grind_size', { grind_size: '25' }, 'own');

    const undone = undoChange(draft, everything);

    expect(
      pick(undone.values, ['note', 'grind_weight', 'grind_size', 'mill']),
    ).toEqual({
      note: 'wet',
      grind_weight: 15.2,
      grind_size: '14',
      mill: 'niche',
    });
    expect(undone.origins.note).toEqual(OWN);
    expect(undone.origins.grind_weight).toEqual(MEASURED);
    expect(undone.change).toBeUndefined();
  });

  it('keeps a field that was cleared since as it is', () => {
    const next = after('preparation', 'new', TAKEN);

    const undone = undoChange(
      enterValue(next, 'brew_temperature', 'emptied', 'own'),
      everything,
    );

    expect(undone.values.brew_temperature).toBe(0);
    expect(undone.origins.brew_temperature).toEqual({
      kind: 'own',
      emptied: true,
    });
  });

  it('gives several beans back with the weights of their parts', () => {
    const mixed = espresso(TAKEN, {
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'brazil', grind_weight: 8 },
      ],
    });
    const next = changeBean(mixed, { bean: 'brazil' }, sources());

    const undone = undoChange(
      enterValue(next, 'grind_weight', { grind_weight: 17 }, 'own'),
      everything,
    );

    expect(undone.values.bean_parts).toEqual(mixed.values.bean_parts);
    expect(undone.values.grind_weight).toBe(18);
  });

  it('gives accessories back with their preparation, and leaves them with a bean', () => {
    const chosen = { method_of_preparation_tools: ['filter'] };
    const choose = (draft: BrewDraft) =>
      enterValue(draft, 'method_of_preparation_tool', chosen, 'own');

    const preparation = undoChange(
      choose(after('preparation', 'new', TAKEN)),
      everything,
    );
    expect(preparation.values.method_of_preparation_tools).toEqual(['tamper']);

    const bean = undoChange(choose(after('bean', 'new', TAKEN)), everything);
    expect(bean.values.method_of_preparation_tools).toEqual(['filter']);
  });

  it('drops what only the form that goes has shown', () => {
    const draft = enterValue(
      after('preparation', 'new', TAKEN, { brew_quantity: 0 }),
      'brew_quantity',
      { brew_quantity: 260 },
      'own',
    );

    const undone = undoChange(draft, (field) => field !== 'brew_quantity');

    expect(undone.values.brew_quantity).toBe(0);
  });

  it('goes back one change at a time', () => {
    const first = after('bean', 'new', TAKEN);
    const second = changeMill(first, { mill: 'df64' }, sources());

    const undone = undoChange(second, everything);
    expect(undone).toBe(first);
    expect(undone.change.of).toBe('bean_type');

    expect(undoChange(undone, everything)).toBe(first.change.before);
    expect(undoChange(first.change.before, everything)).toBe(
      first.change.before,
    );
  });

  it('leaves a brew that has started alone, but for what was put right in it since', () => {
    const started = { ...after('grinder', 'new', TAKEN), brewed: true };
    expect(undoChange(started, everything)).toBe(started);

    const putRight = after('preparation', 'started', TAKEN);
    expect(putRight.values.method_of_preparation_tools).toEqual([]);
    expect(undoChange(putRight, everything)).toBe(putRight.change.before);
  });
});

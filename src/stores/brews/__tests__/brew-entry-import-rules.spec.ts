import { pick } from 'lodash';

import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { BrewFlow, IBrewWeightFlow } from '../../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { storedBrew } from '../../preparations/__tests__/preparation-fixtures';
import { BrewDraft, DRAFT_KEYS, DraftField, DraftValues } from '../brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  PreparationSources,
} from '../brew-draft-change-rules';
import type { BrewEntry } from '../brew-entry';
import { ImportSources, withImport } from '../brew-entry-import-rules';
import { asOpened, storedLayers } from '../brew-entry-rules';
import { undone, withChoice } from '../brew-entry-undo-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  machineChoice,
  machineOf,
  MachineSources,
  withMachine,
} from '../machine-choice-rules';
import {
  gaggimateShotImport,
  gaggiuinoShotImport,
  meticulousShotImport,
  ShotImport,
} from '../shot-import-rules';
import {
  correctedTo,
  draftWith,
  entryWith,
  MEASURED,
  OWN,
  PlayedBrew,
  shotWith,
  TAKEN,
} from './played-brew';

const { GAGGIMATE, GAGGIUINO, METICULOUS, NONE, SANREMO_YOU } =
  PreparationDeviceType;

const AT = 1_796_541_120;
const DRIP_AT = 0.1;

function flowOf(...weights: [string, number][]): BrewFlow {
  const flow = new BrewFlow();
  flow.weight = weights.map(
    ([timestamp, actual_weight]) =>
      ({ timestamp, actual_weight }) as IBrewWeightFlow,
  );
  return flow;
}
const FLOW = flowOf(['00:00:06.500', 0.4], ['00:00:31.250', 36.2]);

/** The same shot, as each machine tells of it. */
const SHOTS: Readonly<Record<string, ShotImport>> = {
  [METICULOUS]: meticulousShotImport(
    {
      id: 'm1',
      time: AT,
      profile: { name: 'Classic', temperature: 92 },
      data: [
        { time: 6500, shot: { weight: 0.4, temperature: 90 } },
        { time: 31_250, shot: { weight: 36.2, temperature: 91 } },
      ],
    },
    DRIP_AT,
  ),
  [GAGGIUINO]: gaggiuinoShotImport(
    {
      id: 12,
      timestamp: AT,
      brewFlow: FLOW,
      rawData: {
        id: 12,
        profile: { id: 3, name: 'Classic', waterTemperature: 92 },
      },
    },
    DRIP_AT,
  ),
  [GAGGIMATE]: gaggimateShotImport(
    {
      id: 7,
      timestamp: AT,
      profile: 'Classic',
      profileId: 'p1',
      duration: 31_250,
      avgTemp: 92,
      targetTemp: 93,
      rating: 4,
      brewFlow: FLOW,
      notes: {
        grindSetting: '14.5',
        doseIn: 18.1,
        notes: 'sour',
        beanType: 'Kenya',
      },
    },
    { threshold: DRIP_AT, targetTemperature: false, maxRating: 5, step: 1 },
  ),
};
const SHOT = SHOTS[GAGGIMATE];
/** A shot of which the machine knows nothing but how long it took. */
const BARE: ShotImport = {
  source: 'GAGGIMATE',
  id: 8,
  timestamp: 0,
  profile: '',
  flow: new BrewFlow(),
  ms: 25_000,
  beverageQuantity: 0,
};

/** What was taken over from yesterday, and what somebody has typed since. */
const VALUES: Partial<DraftValues> = {
  bean: 'brazil',
  method_of_preparation: 'espresso',
  mill: 'niche',
  grind_size: '15',
  grind_weight: 18.5,
  brew_temperature: 94,
  pressure_profile: 'Turbo',
  brew_beverage_quantity: 40,
  rating: 3,
  note: 'to be typed over',
};

function before(fields: Partial<BrewEntry> = {}): BrewEntry {
  return entryWith({
    draft: draftWith(VALUES, {
      bean_type: TAKEN,
      method_of_preparation: TAKEN,
      mill: TAKEN,
      grind_size: TAKEN,
      grind_weight: OWN,
      brew_temperature: OWN,
      pressure_profile: TAKEN,
      brew_beverage_quantity: OWN,
      rating: OWN,
      note: OWN,
    }),
    machine: { type: GAGGIMATE, params: { chosenProfileId: '', shotId: 0 } },
    ...fields,
  });
}

/** The fields that a shot can bring. */
const BROUGHT: readonly DraftField[] = [
  'bean_type',
  'grind_size',
  'grind_weight',
  'brew_temperature',
  'pressure_profile',
  'brew_time',
  'coffee_first_drip_time',
  'brew_beverage_quantity',
  'rating',
  'note',
];

function shown(brew: PlayedBrew) {
  return Object.fromEntries(
    BROUGHT.map((field) => [field, brew.shows(field)[0]]),
  );
}

/** Puts right all that a shot can have measured. */
function corrects(brew: PlayedBrew): PlayedBrew {
  return brew
    .types('brew_beverage_quantity', { brew_beverage_quantity: 35 })
    .types('coffee_first_drip_time', { coffee_first_drip_time: 7 })
    .types('coffee_blooming_time', { coffee_blooming_time: 3 })
    .types('brew_temperature', { brew_temperature: 93 })
    .types('pressure_profile', { pressure_profile: 'put right since' });
}

const LAST = [
  storedBrew('last', 5, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'df64',
    grind_size: '9',
  }),
];
/** Where another bean, method or grinder finds its values. */
const FOUND: PreparationSources = {
  index: () => prefillIndex(LAST),
  openMill: (uuid) => ({ config: { uuid, unix_timestamp: 1 }, burrs: [] }),
  shows: () => true,
  fills: () => true,
  milliseconds: true,
};

/** The method of a draft, with this machine. */
const at = (
  type: PreparationDeviceType,
  { values }: BrewDraft,
): MachineSources => ({
  method: {
    config: { uuid: values.method_of_preparation },
    connectedPreparationDevice: { type, customParams: {} },
  },
  faces: MACHINE_FACES,
  told: { connected: true },
  index: FOUND.index,
  brewsOf: () => LAST,
});

/** Of a brew without anything in its session. */
const SOURCES: ImportSources = {
  faces: MACHINE_FACES,
  milliseconds: true,
  hasFirstDrip: true,
  inSession: {},
};

const UNCHANGED = Object.fromEntries(
  BROUGHT.map((field) => {
    const [key] = DRAFT_KEYS[field];
    return [field, VALUES[key] ?? 0];
  }),
);

describe('a brew that takes a shot of its machine over', () => {
  const OF_ALL = {
    brew_time: 31,
    coffee_first_drip_time: 6,
    brew_beverage_quantity: 36.2,
    brew_temperature: 92,
    pressure_profile: 'Classic',
  };
  for (const [machine, brought] of [
    [METICULOUS, OF_ALL],
    [GAGGIUINO, OF_ALL],
    [
      GAGGIMATE,
      {
        ...OF_ALL,
        bean_type: 'kenya',
        grind_size: '14.5',
        grind_weight: 18.1,
        rating: 4,
        note: 'sour',
      },
    ],
  ] as const) {
    it(`has all that the machine tells of it, and else what it had: ${machine}`, () => {
      const { draft } = before();
      const entry = before({ machine: { type: machine, params: {} } });
      const brew = new PlayedBrew(entry).imports(SHOTS[machine], {
        ...(machine === GAGGIMATE && { bean: 'kenya' }),
      });

      expect(shown(brew)).toEqual({ ...UNCHANGED, ...brought });
      expect(brew.stored.brew_time_milliseconds).toBe(250);
      expect(brew.stored.coffee_first_drip_time_milliseconds).toBe(500);
      expect(brew.entry.at).toBe(AT);
      expect(brew.stored.mill).toBe(draft.values.mill);
    });
  }

  it('gives the brew session the curve and what belongs to it', () => {
    const { loaded } = withImport(before(), SHOT, SOURCES);

    expect(loaded).toEqual({
      measured: {
        time: { seconds: 31, milliseconds: 250 },
        firstDrip: { seconds: 6, milliseconds: 500 },
        beverage: 36.2,
        temperature: 92,
        profile: 'Classic',
      },
      flow: FLOW,
    });
  });

  it('tells its undo what lay there: a shot, or only a time, which is 0:00 for none', () => {
    const shot = shotWith({ beverage: 35 });
    const time = { seconds: 240, milliseconds: 0 };
    const none = { seconds: 0, milliseconds: 0 };

    for (const [inSession, lay] of [
      [{ shot }, { shot }],
      [{ time }, { time }],
      [{}, { time: none }],
    ]) {
      const { step } = withImport(before(), SHOT, { ...SOURCES, inSession });

      expect(pick(step, ['shot', 'time'])).toEqual(lay);
    }
  });

  it('leaves what the machine does not tell as it is', () => {
    const entry = before({ at: 1_700_000_000 });
    const brew = new PlayedBrew(entry).imports(BARE);

    expect(shown(brew)).toEqual({ ...UNCHANGED, brew_time: 25 });
    expect(brew.entry.draft.origins).toEqual(entry.draft.origins);
    expect(brew.entry.at).toBe(1_700_000_000);
  });

  it('has its times in whole seconds where the app shows no milliseconds', () => {
    const brew = new PlayedBrew(before()).imports(SHOT, {
      milliseconds: false,
    });

    expect(shown(brew).brew_time).toBe(31);
    expect(shown(brew).coffee_first_drip_time).toBe(6);
    expect(brew.stored.brew_time_milliseconds).toBe(0);
    expect(brew.stored.coffee_first_drip_time_milliseconds).toBe(0);
  });

  it('has no first drip where the form has no field for it, as in a shot of its own', () => {
    const fresh = new PlayedBrew(before()).imports(SHOT, {
      hasFirstDrip: false,
    });
    const recorded = PlayedBrew.of(before(), {
      firstDrip: { seconds: 5, milliseconds: 0 },
    }).imports(SHOT, { hasFirstDrip: false });

    expect(fresh.shows('coffee_first_drip_time')).toEqual([0, 'empty']);
    expect(recorded.shows('coffee_first_drip_time')).toEqual([5, 'measured']);
  });

  it('keeps several beans and their doses', () => {
    const bean_parts = [
      { bean: 'brazil', grind_weight: 9 },
      { bean: 'java', grind_weight: 9.5 },
    ];
    const entry = before();
    const mixed = {
      ...entry,
      draft: {
        ...entry.draft,
        values: { ...entry.draft.values, bean_parts },
      },
    };

    const brew = new PlayedBrew(mixed).imports(SHOT, { bean: 'kenya' });

    expect(
      pick(brew.stored, ['bean', 'bean_parts', 'grind_weight', 'grind_size']),
    ).toEqual({
      bean: 'brazil',
      bean_parts,
      grind_weight: 18.5,
      grind_size: '14.5',
    });
  });

  it('says which values a device has handed over', () => {
    const { draft } = new PlayedBrew(before()).imports(SHOT).entry;

    expect(draft.origins).toEqual(
      jasmine.objectContaining({
        grind_size: MEASURED,
        grind_weight: MEASURED,
        note: MEASURED,
        rating: MEASURED,
        bean_type: TAKEN,
      }),
    );
  });

  describe('keeps at its machine', () => {
    it('which shot it has, and with which profile that was made', () => {
      for (const [type, profile] of [
        [GAGGIMATE, { chosenProfileName: 'Classic', chosenProfileId: 'p1' }],
        [GAGGIUINO, { chosenProfileName: 'Classic', chosenProfileId: 3 }],
      ] as const) {
        const machine = { type, params: { chosenProfileId: 'x', other: 1 } };
        const brew = new PlayedBrew(before({ machine })).imports(SHOTS[type]);

        expect(brew.entry.machine).toEqual({
          type,
          params: {
            ...profile,
            other: 1,
            shotId: SHOTS[type].id,
            shotTimestamp: AT,
          },
        });
      }
    });

    it('the profile that a Meticulous starts, as its shots name another', () => {
      const params = { chosenProfileId: 'to start' };
      const machine = { type: METICULOUS, params };

      const brew = new PlayedBrew(before({ machine })).imports(
        SHOTS[METICULOUS],
      );

      expect(brew.entry.machine.params).toEqual({
        ...params,
        shotId: 'm1',
        shotTimestamp: AT,
      });
    });

    it('nothing of another machine, but what a brew begins with at its own', () => {
      const other = { type: SANREMO_YOU, params: { stopAtWeight: 36 } };

      for (const type of [METICULOUS, GAGGIUINO, GAGGIMATE] as const) {
        const { id, profile, profileId } = SHOTS[type];
        for (const machine of [undefined, other]) {
          const { entry } = new PlayedBrew(before({ machine })).imports(
            SHOTS[type],
          );

          expect(entry.machine).toEqual({
            type,
            params: {
              ...MACHINE_FACES[type].first(undefined, { connected: true }),
              ...(type !== METICULOUS && {
                chosenProfileName: profile,
                chosenProfileId: profileId,
              }),
              shotId: id,
              shotTimestamp: AT,
            },
          });
        }
      }
    });
  });

  describe('counts as brewed', () => {
    it('so nothing follows a bean or a grinder that is put right after it', () => {
      const { entry } = new PlayedBrew(before()).imports(SHOT);

      for (const draft of [
        changeBean(entry.draft, { bean: 'kenya' }, FOUND),
        changeMill(entry.draft, { mill: 'df64' }, FOUND),
      ]) {
        const besides = machineChoice(entry, draft, at(GAGGIMATE, draft));
        const right = withChoice(entry, draft, besides);

        expect(right.draft.values.grind_size).toBe('14.5');
        expect(right.draft.values.grind_weight).toBe(18.1);
        expect(right.draft.change.fields).toEqual([]);
        expect(right.machine).toEqual(entry.machine);
      }
    });

    it('so the last choice before it is made for good', () => {
      const entry = before();
      const chosen = withChoice(
        entry,
        changeBean(entry.draft, { bean: 'java' }, FOUND),
      );

      const brew = new PlayedBrew(chosen).imports(SHOT);

      expect(brew.entry.draft.change).toBeUndefined();
      expect(brew.entry.changed).toBeUndefined();
      expect(brew.undoesImport().entry).toEqual(chosen);
    });

    it('so it would be lost if the form closed', () => {
      const entry = before();
      const opened = asOpened(entry);

      expect(new PlayedBrew(entry).isBegunSince(opened)).toBeFalse();
      expect(
        new PlayedBrew(entry).imports(BARE).isBegunSince(opened),
      ).toBeTrue();
    });
  });

  describe('that has a shot already', () => {
    const recorded = () =>
      new PlayedBrew(before())
        .starts()
        .measures({
          time: { seconds: 28, milliseconds: 0 },
          bloom: { seconds: 4, milliseconds: 0 },
          firstDrip: { seconds: 5, milliseconds: 0 },
          beverage: 35,
          profile: 'told live',
        })
        .stops()
        .types('brew_beverage_quantity', { brew_beverage_quantity: 37 })
        .types('coffee_first_drip_time', { coffee_first_drip_time: 7 })
        .types('pressure_profile', { pressure_profile: 'put right' })
        .types('tds', { tds: 9.1 });

    it('has that of the machine in its place, and keeps what that does not know', () => {
      const brew = recorded().imports(SHOT);

      expect(shown(brew)).toEqual(
        jasmine.objectContaining({
          brew_time: 31,
          coffee_first_drip_time: 6,
          brew_beverage_quantity: 36.2,
          pressure_profile: 'Classic',
        }),
      );
      expect(brew.shows('coffee_blooming_time')).toEqual([4, 'measured']);
      expect(brew.shows('tds')).toEqual([9.1, 'corrected']);
    });

    it('keeps an amount and a drip that the machine does not know', () => {
      const brew = recorded().imports(BARE);

      expect(brew.shows('brew_beverage_quantity')).toEqual([37, 'corrected']);
      expect(brew.shows('coffee_first_drip_time')).toEqual([7, 'corrected']);
      expect(brew.shows('pressure_profile')).toEqual([
        'put right',
        'corrected',
      ]);
    });

    it('does not keep its drip where that of the machine came at once', () => {
      const brew = recorded().imports({ ...BARE, firstDripMs: 0 });

      expect(brew.shows('coffee_first_drip_time')).toEqual([0, 'measured']);
    });

    it('has it back with "Undo", as it was, whatever was corrected in the other', () => {
      const brew = recorded();
      const { entry } = brew;
      const had = shown(brew);

      corrects(brew.imports(SHOT, { bean: 'kenya' })).undoesImport();

      expect(brew.entry).toEqual(entry);
      expect(shown(brew)).toEqual(had);
      expect(brew.shows('coffee_blooming_time')).toEqual([4, 'measured']);
    });
  });
});

describe('a second shot that is taken over', () => {
  it('takes the place of the first, of which nothing stays', () => {
    const once = new PlayedBrew(before()).imports(BARE);
    const twice = new PlayedBrew(before())
      .imports(SHOT, { bean: 'kenya' })
      .imports(BARE);

    expect(twice.entry).toEqual(once.entry);
    expect(shown(twice)).toEqual(shown(once));
  });

  it('has nothing of what was corrected in the first', () => {
    const brew = corrects(new PlayedBrew(before()).imports(SHOT));

    brew.imports(BARE);

    expect(brew.entry.corrected).toEqual({});
    expect(shown(brew)).toEqual({ ...UNCHANGED, brew_time: 25 });
  });

  it('leaves what was entered since the first, unless it brings that itself', () => {
    const brew = new PlayedBrew(before())
      .imports(SHOT)
      .types('note', { note: 'typed since' })
      .types('grind_size', { grind_size: '13' })
      .types('tds', { tds: 9.1 });

    brew.imports({ ...BARE, grindSize: '12' });

    expect(brew.shows('note')).toEqual(['typed since', 'own']);
    expect(brew.shows('grind_size')).toEqual(['12', 'device']);
    expect(brew.shows('tds')).toEqual([9.1, 'corrected']);
  });

  it('is taken back together with the first', () => {
    const entry = before();
    const brew = new PlayedBrew(entry)
      .types('brew_time', { brew_time: 240 })
      .imports(SHOT, { bean: 'kenya' })
      .imports(BARE);

    brew.undoesImport();

    expect(shown(brew)).toEqual({ ...UNCHANGED, brew_time: 240 });
    expect(brew.entry.at).toBeUndefined();
    expect(brew.entry.machine).toEqual(entry.machine);
  });
});

describe('"Undo" of a shot that was taken over', () => {
  it('gives back all that it has changed, also a time that was typed before', () => {
    const brew = new PlayedBrew(before()).types('brew_time', {
      brew_time: 240,
    });
    const { entry } = brew;

    brew.imports(SHOT, { bean: 'kenya' });
    expect(brew.shows('brew_time')).toEqual([31, 'measured']);
    brew.undoesImport();

    expect(brew.entry).toEqual(entry);
    expect(shown(brew)).toEqual({ ...UNCHANGED, brew_time: 240 });
  });

  it('keeps what was entered since, also the TDS, which is of the coffee and not of the shot', () => {
    const brew = new PlayedBrew(before())
      .imports(SHOT)
      .types('note', { note: 'typed since' })
      .types('tds', { tds: 9.1 });

    brew.undoesImport();

    expect(shown(brew)).toEqual({ ...UNCHANGED, note: 'typed since' });
    expect(brew.shows('tds')).toEqual([9.1, 'corrected']);
  });

  it('takes along what was corrected in it, so what is typed then is for the next shot', () => {
    const brew = corrects(new PlayedBrew(before()).imports(SHOT));

    brew.undoesImport();
    expect(shown(brew)).toEqual(UNCHANGED);
    expect(brew.shows('brew_beverage_quantity')).toEqual([40, 'own']);

    brew
      .types('brew_beverage_quantity', { brew_beverage_quantity: 38 })
      .starts();
    expect(brew.shows('brew_beverage_quantity')).toEqual([38, 'own']);
  });

  it('does so where nothing lay in the brew session before, either', () => {
    const { step } = withImport(before(), SHOT, SOURCES);
    const corrected = {
      brew_beverage_quantity: correctedTo({ brew_beverage_quantity: 35 }),
    };

    expect(undone({ ...step.after, corrected }, step)).toEqual(before());
  });
});

describe('the reset of a shot that was taken over', () => {
  it('leaves nothing of it to the next brew, but what was typed since', () => {
    const entry = before();
    const brew = new PlayedBrew(entry)
      .imports(SHOT, { bean: 'kenya' })
      .types('grind_size', { grind_size: '13' })
      .types('tds', { tds: 9.1 });

    brew.resets();

    expect(shown(brew)).toEqual({ ...UNCHANGED, grind_size: '13' });
    expect(brew.shows('tds')).toEqual([0, 'empty']);
    expect(brew.entry.at).toBeUndefined();
    expect(brew.entry.draft.brewed).toBeUndefined();
    expect(brew.entry.machine.params).toEqual({ chosenProfileId: '' });
  });

  it('has an undo of its own, also after two of them', () => {
    const brew = new PlayedBrew(before())
      .imports(SHOT, { bean: 'kenya' })
      .imports({ ...SHOT, id: 9, notes: 'second' })
      .types('tds', { tds: 9.1 });
    const { entry } = brew;
    const had = shown(brew);

    brew.resets();
    expect(shown(brew)).toEqual(UNCHANGED);
    brew.undoes();

    expect(brew.entry).toEqual(entry);
    expect(shown(brew)).toEqual(had);
    // Whoever takes the reset back has the undo of the import again.
    expect(shown(brew.resets())).toEqual(UNCHANGED);
  });
});

describe('a stored brew that takes a shot over', () => {
  const STORED = storedBrew('stored', 100, {
    ...VALUES,
    brew_time: 45,
    brew_time_milliseconds: 0,
    coffee_blooming_time: 8,
    coffee_first_drip_time: 9,
    tds: 8.5,
    flow_profile: 'brews/stored_flow_profile.json',
    preparationDeviceBrew: {
      type: GAGGIMATE,
      params: { shotId: 3, shotTimestamp: 50, chosenProfileId: 'old' },
    },
  }) as unknown as IBrew;

  const WITHOUT = { type: NONE, params: undefined as object };
  const AT_SANREMO = { type: SANREMO_YOU, params: { stopAtWeight: 38 } };

  function opened(preparationDeviceBrew = STORED.preparationDeviceBrew) {
    const stored = { ...STORED, preparationDeviceBrew };
    const { values, corrected, measured } = storedLayers(stored);
    const machine = machineOf(stored);
    const entry = entryWith({
      draft: { ...draftWith(values), entry: 'edit' },
      corrected,
      ...(machine && { machine }),
      stored,
    });
    return PlayedBrew.of(entry, measured);
  }

  it('has its curve and its numbers, and keeps the rest', () => {
    const brew = opened().imports(SHOT);

    expect(shown(brew)).toEqual({
      ...UNCHANGED,
      grind_size: '14.5',
      grind_weight: 18.1,
      brew_temperature: 92,
      pressure_profile: 'Classic',
      brew_time: 31,
      coffee_first_drip_time: 6,
      brew_beverage_quantity: 36.2,
      rating: 4,
      note: 'sour',
    });
    expect(brew.shows('coffee_blooming_time')[0]).toBe(8);
    expect(brew.shows('tds')[0]).toBe(8.5);
    // Its own curve is replaced by that of the shot as the brew is saved.
    expect(brew.entry.stored.flow_profile).toBe('');
    expect(brew.entry.machine.params).toEqual({
      chosenProfileName: 'Classic',
      chosenProfileId: 'p1',
      shotId: 7,
      shotTimestamp: AT,
    });
  });

  it('is as it was with "Undo" also where it was made at another machine, or without', () => {
    for (const made of [AT_SANREMO, WITHOUT]) {
      const brew = opened(made);
      const { entry } = brew;

      brew.imports(SHOT);
      expect(brew.entry.machine.type).toBe(GAGGIMATE);

      expect(brew.undoesImport().entry).toEqual(entry);
    }
  });

  it('keeps the machine of the shot with a bean that is put right after it', () => {
    const { entry } = opened(AT_SANREMO).imports(SHOT);
    const draft = changeBean(entry.draft, { bean: 'kenya' }, FOUND);

    const { machine, aside } = machineChoice(
      entry,
      draft,
      at(GAGGIMATE, draft),
    );

    expect(machine).toEqual(entry.machine);
    expect(aside).toBeUndefined();
  });

  it('has what it was made with back with "Undo", though its method was put right since', () => {
    for (const [type, back] of [
      [SANREMO_YOU, { machine: AT_SANREMO }],
      [METICULOUS, { aside: AT_SANREMO }],
      [NONE, { aside: AT_SANREMO }],
    ] as const) {
      const brew = opened(AT_SANREMO).imports(SHOT);
      const { entry } = brew;
      const draft = changePreparation(entry.draft, 'v60', FOUND);
      const other = at(type, draft);
      brew.entry = withChoice(entry, draft, machineChoice(entry, draft, other));
      expect(brew.entry.aside).toEqual(entry.machine);

      brew.undoesImport();

      expect(pick(withMachine(brew.entry, other), ['machine', 'aside']))
        .withContext(type)
        .toEqual(back);
    }
  });

  it('keeps the numbers that the shot does not have', () => {
    const brew = opened().imports(BARE);

    expect(brew.shows('brew_time')[0]).toBe(25);
    expect(brew.shows('coffee_first_drip_time')[0]).toBe(9);
    expect(brew.shows('brew_beverage_quantity')[0]).toBe(40);
  });

  it('is as it was with "Undo"', () => {
    const brew = opened();
    const { entry } = brew;
    const had = shown(brew);

    brew.imports(SHOT, { bean: 'kenya' }).undoesImport();

    expect(brew.entry).toEqual(entry);
    expect(shown(brew)).toEqual(had);
    expect(brew.entry.stored.flow_profile).toBe(STORED.flow_profile);
  });
});

describe('what an import is given', () => {
  it('stays as it is', () => {
    const entry = before();
    const copy = structuredClone(entry);
    const shot = shotWith({ beverage: 35 });

    withImport(entry, SHOT, { ...SOURCES, bean: 'kenya', inSession: { shot } });

    expect(entry).toEqual(copy);
    expect(shot).toEqual(shotWith({ beverage: 35 }));
  });
});

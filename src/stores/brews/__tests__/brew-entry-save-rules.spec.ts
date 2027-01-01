import { omit, pick } from 'lodash';

import type { Measured, Shot } from '../../../brew-session/brew-session';
import { BrewFlow, IBrewWeightFlow } from '../../../classes/brew/brewFlow';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import { NO_SUPPLIERS } from '../../../test-utils/no-suppliers';
import { freezeInDev } from '../../core/read-only';
import {
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  Origin,
  Origins,
} from '../brew-draft';
import {
  changeMill,
  changePreparation,
  PreparationSources,
} from '../brew-draft-change-rules';
import { emptied } from '../brew-draft-rules';
import type { BrewEntry } from '../brew-entry';
import {
  besideBrew,
  brewOf,
  BrewToStore,
  planOf,
  savedTime,
  withClocks,
  workedOut,
} from '../brew-entry-save-rules';
import { withChoice } from '../brew-entry-undo-rules';
import {
  BREW_ORDER_FIELDS,
  DEFAULT_BREW_FIELD_ORDER,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { shownFields } from '../brew-field-rules';
import { BREW_FIELDS, BrewFieldKey } from '../brew-fields';
import { prefillIndex } from '../brew-prefill-index';
import { savedBrewUnix } from '../shot-import-rules';
import {
  draftWith,
  entryWith,
  MEASURED,
  OWN,
  PlayedBrew,
  shotWith,
  TAKEN,
} from './played-brew';

const { ESPRESSO, FULL_IMMERSION, PERCOLATION, POUR_OVER } =
  PREPARATION_STYLE_TYPE;
const { GAGGIMATE, GAGGIUINO, METICULOUS, MOVE2, NONE, SANREMO_YOU, XENIA } =
  PreparationDeviceType;
const ML = 'ML' as BREW_QUANTITY_TYPES_ENUM;

const NOON = 1_796_541_120;

/** Something in every field of a brew. */
const FULL: DraftValues = {
  bean: 'kenya',
  method_of_preparation: 'v60',
  mill: 'niche',
  mill_burr: 'ssp',
  grind_size: '14',
  grind_weight: 18,
  mill_speed: 900,
  mill_feed: 60,
  target_weight: 250,
  target_ratio: 13.9,
  mill_timer: 12,
  mill_timer_milliseconds: 340,
  bean_weight_in: 18.2,
  pressure_profile: 'Blooming',
  brew_temperature: 92,
  brew_temperature_time: 45,
  brew_temperature_time_milliseconds: 40,
  brew_time: 28,
  brew_time_milliseconds: 500,
  brew_quantity: 250,
  brew_quantity_type: ML,
  coffee_type: 'Lungo',
  coffee_concentration: 'strong',
  coffee_first_drip_time: 7,
  coffee_first_drip_time_milliseconds: 200,
  coffee_blooming_time: 40,
  coffee_blooming_time_milliseconds: 700,
  brew_beverage_quantity: 36,
  brew_beverage_quantity_type: ML,
  method_of_preparation_tools: ['tamper'],
  water: 'soft',
  vessel: 'cup',
  tds: 9.1,
  rating: 4,
  note: 'sweet',
};
const UNITS = pick(FULL, 'brew_quantity_type', 'brew_beverage_quantity_type');

/** All that a shot can measure. */
const MEASURED_ALL: Measured = {
  time: { seconds: 31, milliseconds: 250 },
  bloom: { seconds: 35, milliseconds: 100 },
  firstDrip: { seconds: 6, milliseconds: 100 },
  water: 247.3,
  beverage: 36.4,
  temperature: 93.4,
  profile: 'Turbo',
};

const ALL = Object.keys(BREW_FIELDS) as BrewFieldKey[];

function without(...off: BrewFieldKey[]): BrewFieldKey[] {
  return ALL.filter((key) => !off.includes(key));
}

function origins(of: Origin): Origins {
  return Object.fromEntries(DRAFT_FIELDS.map((field) => [field, of]));
}

/** A new brew with something in every field, taken over from the last one or typed. */
function full(of: Origin = TAKEN, fields: Partial<BrewEntry> = {}): PlayedBrew {
  return new PlayedBrew(
    entryWith({ draft: draftWith(FULL, origins(of)), ...fields }),
  );
}

function storedOf(
  { entry, shot }: PlayedBrew,
  fields: readonly BrewFieldKey[] = ALL,
): BrewToStore {
  return brewOf(entry, shot, fields);
}

/** What a brew stores of its fields. */
function valuesOf(
  brew: PlayedBrew,
  fields?: readonly BrewFieldKey[],
): Partial<DraftValues> {
  return pick(storedOf(brew, fields), Object.values(DRAFT_KEYS).flat());
}

/** Where another method or grinder brings nothing. */
const NOTHING_FOUND: PreparationSources = {
  index: () => prefillIndex([]),
  openMill: () => undefined,
  shows: () => true,
  fills: () => false,
  milliseconds: true,
};

describe('a new brew as it is stored', () => {
  it('has what its form shows: corrected, else measured, else typed, else taken over', () => {
    const brew = full()
      .types('grind_weight', { grind_weight: 17.5 })
      .types('brew_quantity', { brew_quantity: 260 })
      .starts()
      .measures(pick(MEASURED_ALL, 'time', 'water', 'beverage'))
      .stops()
      .types('brew_beverage_quantity', { brew_beverage_quantity: 36.2 })
      .types('tds', { tds: 1.38 });

    expect(valuesOf(brew)).toEqual({
      ...FULL,
      grind_weight: 17.5,
      brew_time: 31,
      brew_time_milliseconds: 250,
      brew_quantity: 247.3,
      brew_beverage_quantity: 36.2,
      tds: 1.38,
    });
  });

  it('has a time that was taken over, unless it has run or somebody has typed another', () => {
    const typed = full().types('brew_time', { brew_time: 240 });

    expect(valuesOf(full()).brew_time).toBe(28);
    expect(valuesOf(typed).brew_time).toBe(240);
    expect(valuesOf(full().starts().stops()).brew_time).toBe(0);
  });

  it('has nothing where somebody has cleared a field, also over what was measured', () => {
    const before = full();
    const after = full().starts().measures(MEASURED_ALL).stops();

    for (const field of DRAFT_FIELDS) {
      before.types(field, 'emptied');
      after.types(field, 'emptied');
    }

    // A brew without a target stores none.
    const empty = { ...omit(EMPTY_VALUES, DRAFT_KEYS.target_weight), ...UNITS };
    expect(valuesOf(before)).toEqual(empty);
    expect(valuesOf(after)).toEqual(empty);
  });

  it('has each of several beans once, one that is there first, and what they add up to', () => {
    const brew = full()
      .types('bean_type', {
        bean: '',
        bean_parts: [
          { bean: '', grind_weight: 4 },
          { bean: 'kenya', grind_weight: 9 },
          { bean: 'brazil', grind_weight: 5 },
          { bean: 'kenya', grind_weight: 1 },
        ],
      })
      .types('grind_weight', { grind_weight: 19 })
      .types('bean_weight_in', 'emptied');

    expect(valuesOf(brew)).toEqual({
      ...FULL,
      bean: 'kenya',
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: '', grind_weight: 4 },
        { bean: 'brazil', grind_weight: 5 },
      ],
      grind_weight: 19,
      bean_weight_in: 0,
    });
  });

  it('names no parts of a single bean, and no burrs where there are none', () => {
    const brew = full()
      .types('mill', { mill: 'niche', mill_burr: undefined })
      .types('bean_type', {
        bean: 'kenya',
        bean_parts: [{ bean: 'kenya', grind_weight: 18 }],
      });
    const stored = storedOf(brew);

    expect('bean_parts' in stored).toBeFalse();
    expect('mill_burr' in stored).toBeFalse();
    expect(stored.grind_weight).toBe(18);
  });

  it('has its photos, its place, the choice at its machine and the curve it was brewed against', () => {
    const machine = { type: SANREMO_YOU, params: { stopAtWeight: 36 } };
    const place = { latitude: 48.1, longitude: 11.5 } as BrewEntry['place'];
    const chosen = {
      uuid: 'one',
      name: 'Turbo',
      at: 1,
      seconds: 28,
      grams: 36,
    };
    const brew = full(TAKEN, {
      machine,
      aside: { type: XENIA, params: { scriptStartId: 3 } },
      photos: { config: { uuid: 'brew' }, attachments: ['a.jpg', 'b.jpg'] },
      place,
      reference: { kind: 'brew', ...chosen },
    });

    expect(omit(storedOf(brew), Object.keys(FULL))).toEqual({
      attachments: ['a.jpg', 'b.jpg'],
      coordinates: place,
      preparationDeviceBrew: machine,
      reference_flow_profile: { type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'one' },
    });

    const ofLibrary = full(TAKEN, { reference: { kind: 'graph', ...chosen } });
    expect(storedOf(ofLibrary).reference_flow_profile).toEqual({
      type: REFERENCE_GRAPH_TYPE.GRAPH,
      uuid: 'one',
    });
  });

  it('leaves out all else, as well as what only its form knows', () => {
    const brew = full(TAKEN, {
      webhookGrams: 36,
      oneOfTwoCups: true,
      stopFrom: 'own',
      // It is named once its file is written.
      reference: { kind: 'imported', flow: new BrewFlow() },
    });

    expect(omit(storedOf(brew), Object.keys(FULL))).toEqual({
      attachments: [],
    });
  });

  it('gets no photo any more that comes late', () => {
    const brew = full();
    const { attachments } = storedOf(brew);

    brew.entry.photos.attachments.push('late.jpg');

    expect(attachments).toEqual([]);
  });
});

describe('a new brew, by what nobody could see of it', () => {
  const ALL_ON = {
    manage_parameters: Object.fromEntries(
      BREW_ORDER_FIELDS.map((field) => [field, true]),
    ) as unknown as IManageBrewParameter,
    brew_order: writtenBrewOrder(DEFAULT_BREW_FIELD_ORDER),
  };
  const DRIP: readonly DraftField[] = ['coffee_first_drip_time'];
  const WATER: readonly DraftField[] = ['brew_quantity'];

  for (const [method, style_type, ofItsOwn, inBoth] of [
    ['an espresso', ESPRESSO, WATER, WATER],
    ['a pour over', POUR_OVER, [], DRIP],
    ['an immersion', FULL_IMMERSION, [], DRIP],
    ['a percolation', PERCOLATION, [], DRIP],
    ['a method of a style that nobody knows', undefined, [], DRIP],
  ] as const) {
    it(`does not store what the form of ${method} never asks for`, () => {
      for (const use_custom_parameters of [true, false]) {
        const fields = shownFields(
          ALL_ON,
          { ...ALL_ON, style_type, use_custom_parameters },
          {
            has_timer: true,
            has_adjustable_speed: true,
            has_adjustable_feed: true,
          },
        );
        const unseen = use_custom_parameters ? ofItsOwn : inBoth;
        const nothing = Object.assign({}, ...unseen.map(emptied)) as object;

        for (const from of [TAKEN, OWN]) {
          expect(valuesOf(full(from), fields))
            .withContext(JSON.stringify({ use_custom_parameters, from }))
            .toEqual({ ...FULL, ...nothing });
        }
      }
    });
  }

  it('does not store speed, feed and time of a grinder that has none of them', () => {
    const fields = shownFields(
      ALL_ON,
      { ...ALL_ON, style_type: POUR_OVER, use_custom_parameters: true },
      { has_timer: false, has_adjustable_speed: false },
    );

    expect(valuesOf(full(), fields)).toEqual({
      ...FULL,
      ...emptied('mill_speed'),
      ...emptied('mill_feed'),
      ...emptied('mill_timer'),
    });
  });

  it('does not store what stands in a field that is switched off, but for bean, method and grinder', () => {
    const always: readonly DraftField[] = [
      'bean_type',
      'method_of_preparation',
      'mill',
    ];
    for (const field of DRAFT_FIELDS) {
      expect(valuesOf(full(OWN), without(field)))
        .withContext(field)
        .toEqual({
          ...(field === 'target_weight'
            ? omit(FULL, DRAFT_KEYS.target_weight)
            : FULL),
          // A brew without a target stores none.
          ...(!always.includes(field) &&
            field !== 'target_weight' &&
            emptied(field)),
        });
    }
  });

  it('does not store what was typed after the shot in a field that its method does not have', () => {
    const { entry, shot } = full()
      .starts()
      .stops()
      .types('brew_quantity', { brew_quantity: 250 })
      .types('coffee_blooming_time', { coffee_blooming_time: 40 })
      .types('tds', { tds: 9.4 });
    const espresso = withChoice(
      entry,
      changePreparation(entry.draft, 'espresso', NOTHING_FOUND),
    );
    const fields = without('brew_quantity', 'coffee_blooming_time', 'tds');

    const stored = brewOf(espresso, shot, fields);

    expect([
      stored.method_of_preparation,
      stored.brew_quantity,
      stored.coffee_blooming_time,
      stored.tds,
    ]).toEqual(['espresso', 0, 0, 0]);
  });

  for (const [field, stored] of [
    ['brew_time', { brew_time: 31, brew_time_milliseconds: 250 }],
    [
      'coffee_blooming_time',
      { coffee_blooming_time: 35, coffee_blooming_time_milliseconds: 100 },
    ],
    [
      'coffee_first_drip_time',
      { coffee_first_drip_time: 6, coffee_first_drip_time_milliseconds: 100 },
    ],
    ['brew_quantity', { brew_quantity: 247.3 }],
    ['brew_beverage_quantity', { brew_beverage_quantity: 36.4 }],
  ] as const) {
    it(`stores what was measured all the same, also corrected: ${field}`, () => {
      const keys = Object.keys(stored);
      const ran = () => full().starts().measures(MEASURED_ALL).stops();
      const kept = (brew: PlayedBrew) =>
        pick(storedOf(brew, without(field)), keys);
      const other = Object.fromEntries(keys.map((key) => [key, 5]));

      expect(kept(ran())).toEqual(stored);
      expect(kept(ran().types(field, other))).toEqual(other);
      expect(kept(ran().types(field, 'emptied'))).toEqual(
        pick(EMPTY_VALUES, keys),
      );
    });
  }

  for (const [when, brew] of [
    ['before the shot', () => full()],
    ['after it', () => full().starts().stops()],
  ] as const) {
    it(`stores an amount that a tap has weighed ${when} all the same, until somebody types another`, () => {
      for (const field of [
        'brew_quantity',
        'brew_beverage_quantity',
      ] as const) {
        const weighed = () => brew().takes(field, { [field]: 221 });
        const inMl = weighed().types(field, { [`${field}_type`]: ML });
        const typed = weighed().types(field, { [field]: 230 });

        expect(storedOf(weighed(), without(field))[field]).toBe(221);
        expect(storedOf(inMl, without(field))[field]).toBe(221);
        expect(storedOf(typed, without(field))[field]).toBe(0);
      }
    });
  }

  it('stores what somebody has corrected after the shot in an amount weighed before it', () => {
    const brew = full()
      .takes('brew_quantity', { brew_quantity: 221 })
      .starts()
      .stops()
      .types('brew_quantity', { brew_quantity: 230 });

    expect(storedOf(brew, without('brew_quantity')).brew_quantity).toBe(230);
  });

  it('does not store what the machine was set to: that goes with its field', () => {
    const brew = full().starts().measures(MEASURED_ALL).stops();
    const hidden = without('brew_temperature', 'pressure_profile');
    const told = (fields: readonly BrewFieldKey[]) =>
      pick(storedOf(brew, fields), 'brew_temperature', 'pressure_profile');

    expect(told(ALL)).toEqual({
      brew_temperature: 93.4,
      pressure_profile: 'Turbo',
    });
    expect(told(hidden)).toEqual({ brew_temperature: 0, pressure_profile: '' });
  });

  it('stores a typed time without its field only once the clock has gone on from it', () => {
    const typed = () => full().types('brew_time', { brew_time: 240 });
    const time = (brew: PlayedBrew) =>
      storedOf(brew, without('brew_time')).brew_time;

    expect(time(typed())).toBe(0);
    expect(time(typed().starts().stops())).toBe(240);
  });

  it('stores the weights of several beans all the same', () => {
    const bean_parts = [
      { bean: 'kenya', grind_weight: 9, bean_weight_in: 9.1 },
      { bean: 'brazil', grind_weight: 9, bean_weight_in: 9.1 },
    ];
    const brew = full().types('bean_type', { bean: 'kenya', bean_parts });

    const stored = storedOf(brew, without('grind_weight', 'bean_weight_in'));

    expect(
      pick(stored, 'bean_parts', 'grind_weight', 'bean_weight_in'),
    ).toEqual({ bean_parts, grind_weight: 18, bean_weight_in: 18.2 });
  });
});

describe('a brew that is stored again', () => {
  /** All that a brew can have, also what only a later version knows. */
  const STORED = {
    ...FULL,
    bean_parts: [
      { bean: 'kenya', grind_weight: 10, bean_weight_in: 10.1 },
      { bean: 'brazil', grind_weight: 8, bean_weight_in: 8.1 },
    ],
    config: { uuid: 'stored', unix_timestamp: NOON, rev: 3, updated_by: 'me' },
    attachments: ['a.jpg'],
    coordinates: { latitude: 48.1, longitude: 11.5, accuracy: 5 },
    cupping: { flavor: 8, notes: 'clean' },
    cupped_flavor: { predefined_flavors: {}, custom_flavors: ['cherry'] },
    favourite: true,
    best_brew: true,
    flow_profile: 'brews/stored_flow_profile.json',
    reference_flow_profile: { type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'one' },
    preparationDeviceBrew: {
      type: METICULOUS,
      params: { chosenProfileId: 'gone since', shotId: 'a1' },
    },
    customInformation: { visualizer_id: 'v1' },
    of_a_later_version: { kept: true },
  };

  /** As its form opens it. */
  function opened(
    changes: object = {},
    fields?: Partial<BrewEntry>,
  ): PlayedBrew {
    const stored = { ...structuredClone(STORED), ...changes };
    return PlayedBrew.again(stored as object as IBrew, fields);
  }

  it('is what it was when nothing was changed, whatever its form shows', () => {
    for (const fields of [ALL, []]) {
      expect(storedOf(opened(), fields)).toEqual(
        STORED as object as BrewToStore,
      );
    }
  });

  it('has what was changed, and else all that it had', () => {
    const brew = opened()
      .types('note', { note: 'bitter' })
      .types('brew_time', { brew_time: 30 })
      .types('brew_beverage_quantity', { brew_beverage_quantity: 40 })
      .types('tds', 'emptied');
    brew.entry.photos.attachments.push('b.jpg');

    expect(storedOf(brew, [])).toEqual({
      ...(STORED as object),
      note: 'bitter',
      brew_time: 30,
      brew_time_milliseconds: 0,
      brew_beverage_quantity: 40,
      tds: 0,
      attachments: ['a.jpg', 'b.jpg'],
    });
  });

  it('has a value in every field, whatever an older version has stored there', () => {
    const older = {
      grind_size: 14,
      grind_weight: '18,5',
      mill_feed: undefined,
      brew_time: '185',
      coffee_blooming_time: null,
      coffee_blooming_time_milliseconds: undefined,
      note: null,
      vessel: undefined,
      brew_quantity_type: 'gr',
      bean_parts: undefined,
    };

    expect(valuesOf(opened(older))).toEqual({
      ...FULL,
      grind_size: '14',
      grind_weight: 18.5,
      mill_feed: 0,
      brew_time: 185,
      coffee_blooming_time: 0,
      coffee_blooming_time_milliseconds: 0,
      note: '',
      vessel: '',
      brew_quantity_type: 'gr' as BREW_QUANTITY_TYPES_ENUM,
    });
  });

  it('has no second bean and no burrs any more once somebody has taken them out', () => {
    const { entry, shot } = opened().types('bean_type', { bean: 'kenya' });
    const onAnother = withChoice(
      entry,
      changeMill(entry.draft, { mill: 'df64' }, NOTHING_FOUND),
    );

    const stored = brewOf(onAnother, shot, ALL);

    expect('bean_parts' in stored || 'mill_burr' in stored).toBeFalse();
    expect([stored.bean, stored.mill]).toEqual(['kenya', 'df64']);
  });

  it('has neither its curve nor its results once it was recorded anew, but still its time', () => {
    const anew = storedOf(opened().resets().starts().stops());

    expect(anew.flow_profile).toBe('');
    expect([anew.brew_time, anew.brew_beverage_quantity, anew.tds]).toEqual([
      0, 0, 0,
    ]);
    expect(anew.grind_weight).toBe(18);
    expect(anew.config).toEqual(STORED.config);
  });

  it('has another time where somebody has set one, and its own where nobody can read that', () => {
    const config = { uuid: 'stored', unix_timestamp: null };

    expect(storedOf(opened({}, { at: NOON - 60 })).config).toEqual({
      ...STORED.config,
      unix_timestamp: NOON - 60,
    });
    expect(storedOf(opened({ config }, { at: undefined })).config).toEqual(
      config,
    );
  });

  it('has its reference until that is taken away; the one of a link has its file beside it', () => {
    for (const type of [
      REFERENCE_GRAPH_TYPE.BREW,
      REFERENCE_GRAPH_TYPE.GRAPH,
      REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
    ]) {
      const reference_flow_profile = { type, uuid: 'one' };
      const brew = opened({ reference_flow_profile });
      const taken = { ...brew.entry, reference: undefined };

      expect(storedOf(brew).reference_flow_profile).toEqual(
        reference_flow_profile,
      );
      expect(
        'reference_flow_profile' in brewOf(taken, brew.shot, ALL),
      ).toBeFalse();
    }
  });

  it('has its reference as it was stored until another is chosen, also one that nobody can show', () => {
    const unknown = { name: '', at: 0, seconds: 0, grams: 0 };
    const other = { kind: 'graph', uuid: 'two', ...unknown } as const;
    for (const reference_flow_profile of [
      { type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'one', later: 1 },
      { type: REFERENCE_GRAPH_TYPE.GRAPH },
      { type: REFERENCE_GRAPH_TYPE.NONE, uuid: '', later: 1 },
      { type: 'LATER', uuid: 'one' },
      {},
    ]) {
      const { entry, shot } = opened({ reference_flow_profile });
      const chosen = { ...entry, reference: other };

      expect(brewOf(entry, shot, ALL).reference_flow_profile)
        .withContext(JSON.stringify(reference_flow_profile))
        .toEqual(reference_flow_profile as IBrew['reference_flow_profile']);
      expect(brewOf(chosen, shot, ALL).reference_flow_profile).toEqual({
        type: REFERENCE_GRAPH_TYPE.GRAPH,
        uuid: 'two',
      });
    }
  });

  it('has nothing of a machine any more that its method does not have', () => {
    const { machine: aside } = opened().entry;
    const brew = opened({}, { machine: undefined, aside });

    expect('preparationDeviceBrew' in storedOf(brew)).toBeFalse();
  });

  it('keeps what nobody can read of its machine, until it is recorded anew or gets another method', () => {
    for (const unread of [
      { type: XENIA },
      { type: XENIA, params: null },
      { type: NONE, params: { left: 'over' } },
    ]) {
      const preparationDeviceBrew = unread as IBrew['preparationDeviceBrew'];
      const brew = () => opened({ preparationDeviceBrew });
      const ofMachine = (played: PlayedBrew) =>
        storedOf(played).preparationDeviceBrew;

      expect(brew().entry.machine).toBeUndefined();
      expect(ofMachine(brew())).toEqual(preparationDeviceBrew);
      expect(ofMachine(brew().resets())).toBeUndefined();
      const method_of_preparation = 'espresso';
      expect(
        ofMachine(
          brew().types('method_of_preparation', { method_of_preparation }),
        ),
      ).toBeUndefined();
    }
  });
});

describe('the time that a brew is stored with', () => {
  const SHOT = { beganAt: NOON * 1000 + 999 };
  const HIDDEN = without('set_custom_brew_time');
  const IMPORTED = {
    type: GAGGIMATE,
    params: { shotId: 0, shotTimestamp: 5 },
  };

  it('is the one that somebody has set, as long as it has a field', () => {
    const entry = entryWith({ at: 60 });

    expect(savedTime(entry, SHOT, ALL)).toBe(60);
    expect(savedTime(entry, undefined, ALL)).toBe(60);
    expect(savedTime(entry, SHOT, HIDDEN)).toBe(NOON);
    // Nor does a machine tell the time of a shot that the app has recorded there.
    const machine = { type: XENIA, params: { scriptStartId: 3 } };
    expect(savedTime({ ...entry, machine }, SHOT, HIDDEN)).toBe(NOON);
  });

  it('is that of an imported shot, also without a field, and after another method was chosen', () => {
    const taken = entryWith({ at: 5, machine: IMPORTED });
    const aside = entryWith({ at: 5, aside: IMPORTED });

    expect(savedTime(taken, undefined, HIDDEN)).toBe(5);
    expect(savedTime(aside, undefined, HIDDEN)).toBe(5);
  });

  it('is the start of the clock, else undefined for the time of saving', () => {
    for (const fields of [ALL, HIDDEN]) {
      expect(savedTime(entryWith(), SHOT, fields)).toBe(NOON);
      expect(savedTime(entryWith(), {}, fields)).toBeUndefined();
      expect(savedTime(entryWith(), undefined, fields)).toBeUndefined();
    }
  });

  it('is its own of a brew that is stored already, also once it is recorded anew', () => {
    const stored = { config: { uuid: 'a', unix_timestamp: 60 } } as IBrew;

    expect(savedTime(entryWith({ at: 60, stored }), SHOT, HIDDEN)).toBe(60);
  });

  // This goes with the form of today.
  it('is the same as in the form of today', () => {
    const either = [true, false];
    for (const at of [undefined, NOON - 600]) {
      for (const shot of [undefined, SHOT]) {
        for (const imported of either) {
          for (const fieldShown of either) {
            const entry = entryWith({
              at,
              ...(imported && { machine: IMPORTED }),
            });

            expect(savedTime(entry, shot, fieldShown ? ALL : HIDDEN))
              .withContext(JSON.stringify({ at, shot, imported, fieldShown }))
              .toBe(
                savedBrewUnix({
                  fieldShown,
                  imported,
                  custom: at ? new Date(at * 1000).toISOString() : '',
                  startedAt: shot?.beganAt,
                }),
              );
          }
        }
      }
    }
  });
});

describe('what goes to the store with a brew', () => {
  const shot = (fields: Partial<Shot>): Shot => ({
    ...shotWith({}),
    ...fields,
  });
  const sample = (actual_weight: number) =>
    ({ timestamp: '', actual_weight }) as IBrewWeightFlow;

  it('is its id, its time, its curve, what its machine was told and who has measured it', () => {
    const flow = Object.assign(new BrewFlow(), { weight: [sample(1)] });
    const told = { machineNotes: ['0:28 stop'], suppliers: NO_SUPPLIERS };
    const recorded = shot({ flow, beganAt: NOON * 1000, ...told });

    expect(besideBrew(entryWith({ uuid: 'one' }), recorded, ALL)).toEqual({
      uuid: 'one',
      unixTimestamp: NOON,
      flow: { ...flow },
      ...told,
      reference: undefined,
    });
  });

  it('is its id alone where nothing was measured', () => {
    expect(besideBrew(entryWith({ uuid: 'one' }), undefined, ALL)).toEqual({
      uuid: 'one',
      unixTimestamp: undefined,
      flow: undefined,
      machineNotes: undefined,
      suppliers: undefined,
      reference: undefined,
    });
  });

  it('is the curve that came with a link, whose file is still to be written', () => {
    const flow = new BrewFlow();
    const referenceOf = (reference: BrewEntry['reference']) =>
      besideBrew(entryWith({ reference }), undefined, ALL).reference;

    expect(referenceOf({ kind: 'imported', flow })).toBe(flow);
    expect(referenceOf({ kind: 'imported' })).toBeUndefined();
  });

  it('is the curve as it is now, although "Resume" goes on with it', () => {
    const recording = Object.assign(new BrewFlow(), {
      weight: [sample(1)],
      pauses: [{ start: 1, duration: 2 }],
    });
    const { flow } = besideBrew(entryWith(), shot({ flow: recording }), ALL);
    const before = JSON.stringify(recording);

    recording.weight.push(sample(2));
    recording.pressureFlow.push({} as never);
    recording.pauses.push({ start: 3, duration: 1 });

    expect(JSON.stringify(flow)).toBe(before);
  });
});

describe('the clocks of a form', () => {
  const CLOCKS = {
    mill_timer: { seconds: 15, milliseconds: 120 },
    brew_temperature_time: { seconds: 61, milliseconds: 0 },
  };

  it('count for a brew that is saved while they run', () => {
    const { entry, shot } = full();

    expect(brewOf(withClocks(entry, CLOCKS), shot, ALL)).toEqual({
      ...brewOf(entry, shot, ALL),
      mill_timer: 15,
      mill_timer_milliseconds: 120,
      brew_temperature_time: 61,
      brew_temperature_time_milliseconds: 0,
    });
  });

  it('count like a time that somebody types, and only those that run', () => {
    const { entry } = full();
    const { draft } = withClocks(entry, pick(CLOCKS, 'mill_timer'));

    expect(draft.origins.mill_timer).toEqual(OWN);
    expect(draft.origins.brew_temperature_time).toEqual(TAKEN);
    expect(withClocks(entry, {})).toBe(entry);
  });

  it('count for nothing without their field', () => {
    const { entry, shot } = full();
    const hidden = without('mill_timer', 'brew_temperature_time');

    expect(brewOf(withClocks(entry, CLOCKS), shot, hidden)).toEqual(
      brewOf(entry, shot, hidden),
    );
  });
});

describe('what a brew asks of its session', () => {
  const FACTS = { style: ESPRESSO, fields: ALL };

  it('is its style, its dose and what stands on its scale', () => {
    const draft = draftWith({ grind_weight: 18.5 });

    expect(
      planOf(entryWith({ draft, oneOfTwoCups: true }), {
        ...FACTS,
        fields: [],
      }),
    ).toEqual({
      style: ESPRESSO,
      dose: 18.5,
      beverage: 0,
      wants: { bloom: false, firstDrip: false },
      oneOfTwoCups: true,
    });
    expect(
      planOf(entryWith(), { ...FACTS, style: undefined }).style,
    ).toBeUndefined();
  });

  it('is the weight that is set for the webhook, and never one that is typed or measured', () => {
    const { entry } = full(OWN).starts().measures({ beverage: 34 });

    expect(planOf(entry, FACTS).beverage).toBe(0);
    expect(planOf({ ...entry, webhookGrams: 40 }, FACTS).beverage).toBe(40);
  });

  it('is what is chosen at a machine that the app runs, whole', () => {
    for (const type of [SANREMO_YOU, METICULOUS, XENIA, MOVE2]) {
      const machine = { type, params: { stopAtWeight: 36, other: 'kept' } };

      expect(planOf(entryWith({ machine }), FACTS).choice)
        .withContext(type)
        .toEqual(machine as never);
    }
  });

  it('is no choice without a machine, at one of imported shots and at one of a later version', () => {
    const asksForOne = (machine?: BrewEntry['machine']) =>
      'choice' in planOf(entryWith({ machine }), FACTS);

    expect(asksForOne()).toBeFalse();
    for (const type of [GAGGIUINO, GAGGIMATE, 'LATER' as never]) {
      expect(asksForOne({ type, params: { shotId: 7 } }))
        .withContext(type)
        .toBeFalse();
    }
  });

  describe('of bloom and first drip', () => {
    function wanted(
      { entry }: PlayedBrew,
      fields: readonly BrewFieldKey[] = ALL,
    ): boolean[] {
      const { bloom, firstDrip } = planOf(entry, { ...FACTS, fields }).wants;
      return [bloom, firstDrip];
    }
    const typed = (seconds: number) =>
      new PlayedBrew()
        .types('coffee_blooming_time', { coffee_blooming_time: seconds })
        .types('coffee_first_drip_time', { coffee_first_drip_time: seconds });

    it('is each that has a field, also over one that was taken over', () => {
      const brew = new PlayedBrew();

      expect(wanted(brew)).toEqual([true, true]);
      expect(wanted(full(TAKEN))).toEqual([true, true]);
      expect(wanted(brew, without('coffee_blooming_time'))).toEqual([
        false,
        true,
      ]);
      expect(wanted(brew, without('coffee_first_drip_time'))).toEqual([
        true,
        false,
      ]);
    });

    it('is none that somebody has entered, also as 0; one that was cleared is asked for again', () => {
      const cleared = typed(30)
        .types('coffee_blooming_time', 'emptied')
        .types('coffee_first_drip_time', 'emptied');

      expect(wanted(typed(30))).toEqual([false, false]);
      expect(wanted(typed(0))).toEqual([false, false]);
      expect(wanted(full(MEASURED))).toEqual([false, false]);
      expect(wanted(cleared)).toEqual([true, true]);
    });

    it('is none that somebody has corrected in the shot, as that covers what is measured', () => {
      const running = () => new PlayedBrew().starts();
      const typedInShot = running().types('coffee_blooming_time', {
        coffee_blooming_time: 40,
      });
      const cleared = running().types('coffee_first_drip_time', 'emptied');

      expect(wanted(typedInShot)).toEqual([false, true]);
      expect(wanted(cleared)).toEqual([true, false]);
      expect(cleared.measures(MEASURED_ALL).stored.coffee_first_drip_time).toBe(
        0,
      );
    });
  });
});

describe('what is worked out of a brew', () => {
  it('is yield and grams per litre of what it shows, unrounded', () => {
    expect(workedOut({ values: FULL }, ESPRESSO)).toEqual({
      calculated_extraction_yield: (36 * 9.1) / 18,
      grams_per_liter: 500,
    });
    expect(workedOut({ values: FULL }, POUR_OVER).grams_per_liter).toBe(72);
    // Its coffee is drawn from all of the water.
    expect(
      workedOut({ values: FULL }, FULL_IMMERSION).calculated_extraction_yield,
    ).toBe((250 * 9.1) / 18);
  });

  it('is nothing of an empty brew', () => {
    const worked = workedOut({ values: EMPTY_VALUES }, ESPRESSO);

    expect(worked.calculated_extraction_yield > 0).toBeFalse();
    expect(worked.grams_per_liter).toBeUndefined();
  });
});

it('an entry that is saved stays as it is, so another try stores the same', () => {
  const brew = full(OWN)
    .types('bean_type', {
      bean: '',
      bean_parts: [
        { bean: '', grind_weight: 9 },
        { bean: 'kenya', grind_weight: 9 },
      ],
    })
    .starts()
    .measures(MEASURED_ALL)
    .stops();
  const entry = freezeInDev(brew.entry) as BrewEntry;
  const { shot } = brew;
  const before = structuredClone(entry);

  const stored = brewOf(entry, shot, []);
  besideBrew(entry, shot, []);
  planOf(entry, { style: ESPRESSO, fields: ALL });
  withClocks(entry, { mill_timer: { seconds: 1, milliseconds: 0 } });

  expect(entry).toEqual(before);
  expect(brewOf(entry, shot, [])).toEqual(stored);
});

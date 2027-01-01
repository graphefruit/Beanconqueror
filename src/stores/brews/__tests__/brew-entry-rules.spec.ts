import { isEqual, pick } from 'lodash';

import type { Measured } from '../../../brew-session/brew-session';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
  FieldContent,
  Origin,
} from '../brew-draft';
import {
  changeBean,
  changeMill,
  changePreparation,
  PreparationSources,
} from '../brew-draft-change-rules';
import { otherGrinder } from '../brew-draft-mill-rules';
import { valuesOfBrew } from '../brew-draft-rules';
import type { BrewEntry } from '../brew-entry';
import {
  asOpened,
  enter,
  isBegun,
  ShotNow,
  shownValues,
  started,
  storedLayers,
  withoutShot,
} from '../brew-entry-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  correctedTo,
  draftWith,
  entryWith,
  MEASURED,
  OWN,
  PlayedBrew,
  TAKEN,
} from './played-brew';

const ML = 'ML' as BREW_QUANTITY_TYPES_ENUM;

/** A value for each field of a brew. */
const CONTENT: Readonly<Record<DraftField, Partial<DraftValues>>> = {
  bean_type: { bean: 'kenya' },
  method_of_preparation: { method_of_preparation: 'v60' },
  mill: { mill: 'niche' },
  grind_size: { grind_size: '14' },
  grind_weight: { grind_weight: 18 },
  mill_speed: { mill_speed: 900 },
  mill_feed: { mill_feed: 60 },
  target_weight: { target_weight: 36, target_ratio: 2 },
  mill_timer: { mill_timer: 12, mill_timer_milliseconds: 300 },
  bean_weight_in: { bean_weight_in: 18.2 },
  pressure_profile: { pressure_profile: 'Blooming' },
  brew_temperature: { brew_temperature: 92 },
  brew_temperature_time: {
    brew_temperature_time: 45,
    brew_temperature_time_milliseconds: 0,
  },
  brew_time: { brew_time: 28, brew_time_milliseconds: 500 },
  brew_quantity: { brew_quantity: 250 },
  coffee_type: { coffee_type: 'Espresso' },
  coffee_concentration: { coffee_concentration: 'strong' },
  coffee_first_drip_time: {
    coffee_first_drip_time: 7,
    coffee_first_drip_time_milliseconds: 0,
  },
  coffee_blooming_time: {
    coffee_blooming_time: 40,
    coffee_blooming_time_milliseconds: 0,
  },
  brew_beverage_quantity: { brew_beverage_quantity: 36 },
  method_of_preparation_tool: { method_of_preparation_tools: ['tamper'] },
  water: { water: 'soft' },
  vessel: { vessel: 'cup' },
  tds: { tds: 9.1 },
  rating: { rating: 4 },
  note: { note: 'sweet' },
};

/** The brews that another choice would fill in from, on two grinders. */
const LATER = {
  config: { uuid: 'later', unix_timestamp: 20 },
  bean: 'brazil',
  method_of_preparation: 'espresso',
  mill: 'niche',
  grind_size: '13',
};
const ON_DF64 = {
  ...LATER,
  config: { uuid: 'on df64', unix_timestamp: 15 },
  mill: 'df64',
  grind_size: '40',
};

const NOTHING_YET: ShotNow = { phase: 'before', measured: {} };

describe('the layer that a value goes into', () => {
  /** From when on it corrects the result, instead of being set for the shot. */
  const CORRECTED_IN: Partial<Record<DraftField, readonly ShotNow['phase'][]>> =
    {
      coffee_blooming_time: ['running', 'done'],
      coffee_first_drip_time: ['running', 'done'],
      brew_quantity: ['done'],
      brew_beverage_quantity: ['done'],
      tds: ['done'],
    };

  function layerOf(
    field: DraftField,
    now: ShotNow,
    by: 'own' | 'measured' = 'own',
  ): 'session' | 'corrected' | 'draft' | 'none' {
    const content = CONTENT[field];
    const { entry, time } = enter(entryWith(), { field, content, by }, now);
    const isIn = (values: unknown) => isEqual(pick(values, keys), content);
    const keys = Object.keys(content);
    if (time) {
      return 'session';
    }
    if (isIn(entry.corrected[field]?.content)) {
      return 'corrected';
    }
    return isIn(entry.draft.values) ? 'draft' : 'none';
  }

  for (const phase of [
    'before',
    'waiting',
    'starting',
    'running',
    'done',
  ] as const) {
    it(`goes by the field in the phase "${phase}", typed or handed over by a device`, () => {
      for (const field of DRAFT_FIELDS) {
        const expected =
          field === 'brew_time'
            ? 'session'
            : CORRECTED_IN[field]?.includes(phase)
              ? 'corrected'
              : 'draft';
        for (const by of ['own', 'measured'] as const) {
          expect(layerOf(field, { phase, measured: {} }, by))
            .withContext(`${field} ${by}`)
            .toBe(expected);
        }
      }
    });
  }

  it('is that of a correction for a temperature or a profile that the machine has told', () => {
    const measured: Measured = { temperature: 93.4 };

    for (const phase of ['running', 'done'] as const) {
      expect(layerOf('brew_temperature', { phase, measured })).toBe(
        'corrected',
      );
      expect(layerOf('pressure_profile', { phase, measured })).toBe('draft');
      expect(
        layerOf('pressure_profile', { phase, measured: { profile: 'Turbo' } }),
      ).toBe('corrected');
    }
  });

  it('says who has given a value, in the draft as well as in a correction', () => {
    const water = (by: 'own' | 'measured', phase: ShotNow['phase']) =>
      enter(
        entryWith(),
        { field: 'brew_quantity', content: CONTENT.brew_quantity, by },
        { phase, measured: {} },
      ).entry;

    expect(water('own', 'before').draft.origins.brew_quantity).toEqual(OWN);
    expect(water('measured', 'before').draft.origins.brew_quantity).toEqual(
      MEASURED,
    );
    for (const by of ['own', 'measured'] as const) {
      expect(water(by, 'done').corrected.brew_quantity.by).toBe(by);
    }
  });

  it('gives the clock the brew time, and leaves none that was taken over behind', () => {
    const prefilled = entryWith({
      draft: draftWith({ brew_time: 28 }, { brew_time: TAKEN }),
    });
    const typed = (content: FieldContent) =>
      enter(prefilled, { field: 'brew_time', content, by: 'own' }, NOTHING_YET);

    const { entry, time } = typed({ brew_time: 30 });
    expect(time).toEqual({ seconds: 30, milliseconds: 0 });
    expect(entry.draft.values.brew_time).toBe(0);
    // Else the reset of a typed time would bring it to light again.
    expect(shownValues(withoutShot(entry), {}).from.brew_time).toBe('empty');
    expect(typed('emptied').time).toEqual({ seconds: 0, milliseconds: 0 });
  });

  it('is always the draft for a unit, which nobody measures', () => {
    const { entry } = enter(
      entryWith(),
      {
        field: 'brew_beverage_quantity',
        content: {
          brew_beverage_quantity: 36,
          brew_beverage_quantity_type: ML,
        },
        by: 'own',
      },
      { phase: 'done', measured: { beverage: 36.4 } },
    );

    expect(entry.corrected).toEqual({
      brew_beverage_quantity: correctedTo({ brew_beverage_quantity: 36 }),
    });
    expect(entry.draft.values.brew_beverage_quantity_type).toBe(ML);
    expect(entry.draft.origins.brew_beverage_quantity).toBeUndefined();
  });

  it('keeps no milliseconds of the time that stood there before', () => {
    const prefilled = entryWith({
      draft: draftWith(
        { coffee_blooming_time: 38, coffee_blooming_time_milliseconds: 400 },
        { coffee_blooming_time: TAKEN },
      ),
    });
    const typed = { coffee_blooming_time: 40 };
    const bloomOf = ({ stored }: PlayedBrew) => [
      stored.coffee_blooming_time,
      stored.coffee_blooming_time_milliseconds,
    ];

    const before = new PlayedBrew(prefilled);
    expect(bloomOf(before.types('coffee_blooming_time', typed))).toEqual([
      40, 0,
    ]);
    const inTheShot = new PlayedBrew(prefilled)
      .starts()
      .measures({ bloom: { seconds: 35, milliseconds: 700 } });
    expect(bloomOf(inTheShot)).toEqual([35, 700]);
    expect(bloomOf(inTheShot.types('coffee_blooming_time', typed))).toEqual([
      40, 0,
    ]);
  });

  it('changes no entry in place', () => {
    for (const phase of ['before', 'done'] as const) {
      const entry = entryWith();
      const before = structuredClone(entry);

      for (const field of DRAFT_FIELDS) {
        enter(
          entry,
          { field, content: CONTENT[field], by: 'own' },
          { phase, measured: {} },
        );
      }

      expect(entry).toEqual(before);
    }
  });
});

describe('what a brew shows', () => {
  it('is what the scale measures, and the amount that was typed again after a reset', () => {
    const brew = new PlayedBrew().types('brew_beverage_quantity', {
      brew_beverage_quantity: 40,
    });

    brew.starts();
    expect(brew.shows('brew_beverage_quantity')).toEqual([40, 'own']);
    brew.measures({ beverage: 36.4 });
    expect(brew.shows('brew_beverage_quantity')).toEqual([36.4, 'measured']);
    brew.stops().resets();
    expect(brew.shows('brew_beverage_quantity')).toEqual([40, 'own']);
  });

  it('is an amount corrected after the shot, until the scale counts on or the shot goes', () => {
    const corrected = () =>
      new PlayedBrew()
        .types('brew_beverage_quantity', { brew_beverage_quantity: 40 })
        .starts()
        .measures({ beverage: 36.4 })
        .stops()
        .types('brew_beverage_quantity', { brew_beverage_quantity: 36.2 });
    const shown = (brew: PlayedBrew) => brew.shows('brew_beverage_quantity');

    expect(shown(corrected())).toEqual([36.2, 'corrected']);
    expect(shown(corrected().resumes())).toEqual([36.4, 'measured']);
    expect(shown(corrected().resets())).toEqual([40, 'own']);
    expect(shown(corrected().resets().undoes())).toEqual([36.2, 'corrected']);
  });

  it('takes a result as corrected also where the shot has measured none', () => {
    const brew = new PlayedBrew()
      .starts()
      .stops()
      .types('coffee_blooming_time', { coffee_blooming_time: 40 })
      .takes('brew_quantity', { brew_quantity: 221 });

    expect(brew.shows('coffee_blooming_time')).toEqual([40, 'corrected']);
    expect(brew.shows('brew_quantity')).toEqual([221, 'corrected']);
    // The shot has weighed nothing, so nothing counts on.
    expect(brew.resumes().shows('brew_quantity')).toEqual([221, 'corrected']);

    brew.stops().resets();
    expect(brew.shows('coffee_blooming_time')).toEqual([0, 'empty']);
    expect(brew.shows('brew_quantity')).toEqual([0, 'empty']);
    // The next brew offers the key for it again, as nobody has entered one.
    expect(brew.entry.draft.origins.coffee_blooming_time).toBeUndefined();
  });

  it('keeps the bloom that was typed when only the scale counts on', () => {
    const brew = new PlayedBrew()
      .starts()
      .measures({ water: 221, bloom: { seconds: 38, milliseconds: 0 } })
      .stops()
      .types('coffee_blooming_time', { coffee_blooming_time: 40 })
      .types('brew_quantity', { brew_quantity: 230 })
      .resumes();

    expect(brew.shows('coffee_blooming_time')).toEqual([40, 'corrected']);
    expect(brew.shows('brew_quantity')).toEqual([221, 'measured']);
  });

  it('is what somebody corrects once more, also while the brew goes on', () => {
    const brew = new PlayedBrew()
      .starts()
      .stops()
      .types('tds', { tds: 9.1 })
      .types('brew_quantity', { brew_quantity: 221 })
      .resumes();

    brew.types('tds', { tds: 9.4 }).types('brew_quantity', 'emptied');

    // In the draft the first correction would cover them.
    expect(brew.shows('tds')).toEqual([9.4, 'corrected']);
    expect(brew.shows('brew_quantity')).toEqual([0, 'empty']);
    expect(brew.stops().resets().shows('tds')).toEqual([0, 'empty']);
  });

  it('loses the TDS with a reset and has it back with its undo', () => {
    const brew = new PlayedBrew()
      .starts()
      .stops()
      .types('tds', { tds: 9.1 })
      .resets();

    expect(brew.shows('tds')).toEqual([0, 'empty']);
    expect(brew.undoes().shows('tds')).toEqual([9.1, 'corrected']);
  });

  it('keeps grind size, dose and temperature of after the shot for the next try', () => {
    const brew = new PlayedBrew()
      .starts()
      .stops()
      .types('grind_size', { grind_size: '13.5' })
      .types('grind_weight', { grind_weight: 18.5 })
      .types('brew_temperature', { brew_temperature: 92 })
      .resets();

    expect(brew.shows('grind_size')).toEqual(['13.5', 'own']);
    expect(brew.shows('grind_weight')).toEqual([18.5, 'own']);
    expect(brew.shows('brew_temperature')).toEqual([92, 'own']);
  });

  it('is the temperature corrected where the machine has told another one', () => {
    const brew = new PlayedBrew()
      .types('brew_temperature', { brew_temperature: 90 })
      .starts()
      .measures({ temperature: 93.4 });
    expect(brew.shows('brew_temperature')).toEqual([93.4, 'measured']);

    brew.stops().types('brew_temperature', { brew_temperature: 92 });
    expect(brew.shows('brew_temperature')).toEqual([92, 'corrected']);
    expect(brew.resets().shows('brew_temperature')).toEqual([90, 'own']);
  });

  it('is the first drip as it was set in the shot, over that of a splash', () => {
    const brew = new PlayedBrew()
      .starts()
      .measures({ firstDrip: { seconds: 4, milliseconds: 200 } })
      .types('coffee_first_drip_time', { coffee_first_drip_time: 7 });

    expect(brew.shows('coffee_first_drip_time')).toEqual([7, 'corrected']);
    expect(brew.stops().stored).toEqual(
      jasmine.objectContaining({
        coffee_first_drip_time: 7,
        coffee_first_drip_time_milliseconds: 0,
      }),
    );
  });

  it('is the water that was poured, while the water that was typed stays the target', () => {
    const brew = new PlayedBrew()
      .types('brew_quantity', { brew_quantity: 250 })
      .starts()
      .measures({ water: 247.3 })
      .stops();

    expect(brew.entry.draft.values.brew_quantity).toBe(250);
    expect(brew.shows('brew_quantity')).toEqual([247.3, 'measured']);
    expect(brew.stored.brew_quantity).toBe(247.3);
  });

  it('keeps a bloom that was taken over until one is measured', () => {
    const brew = new PlayedBrew(
      entryWith({
        draft: draftWith(
          { coffee_blooming_time: 30 },
          { coffee_blooming_time: TAKEN },
        ),
      }),
    ).starts();

    expect(brew.shows('coffee_blooming_time')).toEqual([30, 'prefilled']);
    expect(brew.stored.coffee_blooming_time).toBe(30);
    brew.measures({ bloom: { seconds: 35, milliseconds: 0 } });
    expect(brew.shows('coffee_blooming_time')).toEqual([35, 'measured']);
  });

  it('keeps an amount typed in the shot where nothing weighs', () => {
    const brew = new PlayedBrew()
      .starts()
      .types('brew_beverage_quantity', { brew_beverage_quantity: 34 })
      .stops();

    expect(brew.shows('brew_beverage_quantity')).toEqual([34, 'own']);
  });

  it('is empty where somebody has cleared the field, also over what was measured', () => {
    for (const field of DRAFT_FIELDS) {
      const typed = new PlayedBrew().types(field, CONTENT[field]);
      expect(typed.types(field, 'emptied').shows(field))
        .withContext(field)
        .toEqual([EMPTY_VALUES[DRAFT_KEYS[field][0]], 'empty']);
    }

    const measured = new PlayedBrew()
      .types('brew_quantity', { brew_quantity: 250 })
      .starts()
      .measures({
        water: 247.3,
        firstDrip: { seconds: 4, milliseconds: 0 },
        time: { seconds: 150, milliseconds: 0 },
      })
      .stops();
    for (const field of [
      'brew_quantity',
      'coffee_first_drip_time',
      'brew_time',
    ] as const) {
      measured.types(field, 'emptied');
      expect(measured.shows(field)).withContext(field).toEqual([0, 'empty']);
    }
    expect(measured.stored.brew_quantity).toBe(0);
  });

  it('is 0 where somebody has typed 0 or the scale shows it, not nothing', () => {
    const brew = new PlayedBrew()
      .types('grind_weight', { grind_weight: 0 })
      .takes('bean_weight_in', { bean_weight_in: 0 });
    expect(brew.shows('grind_weight')).toEqual([0, 'own']);
    expect(brew.shows('bean_weight_in')).toEqual([0, 'device']);

    brew.starts().measures({ beverage: 0 }).stops().types('tds', { tds: 0 });
    expect(brew.shows('brew_beverage_quantity')).toEqual([0, 'measured']);
    expect(brew.shows('tds')).toEqual([0, 'corrected']);
    expect(brew.stored.tds).toBe(0);
  });

  describe('of its time', () => {
    const TAKEN_TIME = entryWith({
      draft: draftWith({ brew_time: 28 }, { brew_time: TAKEN }),
    });
    const timeOf = (brew: PlayedBrew) => brew.shows('brew_time');
    const hasRun = (entry?: BrewEntry) =>
      new PlayedBrew(entry)
        .starts()
        .measures({ time: { seconds: 27, milliseconds: 0 } })
        .stops();

    it('is nothing or what was taken over as long as the clock stands at 0', () => {
      expect(timeOf(new PlayedBrew())).toEqual([0, 'empty']);
      expect(timeOf(new PlayedBrew(TAKEN_TIME))).toEqual([28, 'prefilled']);
    });

    it('is the clock from its first moment on', () => {
      const cleared = new PlayedBrew().types('brew_time', 'emptied');

      for (const brew of [new PlayedBrew(TAKEN_TIME), cleared]) {
        expect(timeOf(brew.starts())).toEqual([0, 'measured']);
        expect(brew.stored.brew_time).toBe(0);
      }
    });

    it('is the 0 that somebody has typed, but nothing once it is cleared', () => {
      for (const brew of [new PlayedBrew(TAKEN_TIME), hasRun()]) {
        expect(timeOf(brew.types('brew_time', { brew_time: 0 }))).toEqual([
          0,
          'measured',
        ]);
        expect(timeOf(brew.types('brew_time', 'emptied'))).toEqual([
          0,
          'empty',
        ]);
      }
    });

    it('is what was taken over again once its shot is reset', () => {
      expect(timeOf(hasRun(TAKEN_TIME))).toEqual([27, 'measured']);
      expect(timeOf(hasRun(TAKEN_TIME).resets())).toEqual([28, 'prefilled']);
    });

    it('goes with a reset, whoever has entered it, and comes back with the undo', () => {
      for (const [content, before] of [
        [{ brew_time: 30 }, [30, 'measured']],
        [{ brew_time: 0 }, [0, 'measured']],
        ['emptied', [0, 'empty']],
      ] as const) {
        const brew = hasRun().types('brew_time', content).resets();

        expect(timeOf(brew)).toEqual([0, 'empty']);
        expect(timeOf(brew.undoes())).toEqual([...before]);
      }
    });
  });

  it('is empty for a text or a choice without anything in it, whoever has made it so', () => {
    const brew = new PlayedBrew()
      .types('note', { note: '' })
      .types('method_of_preparation_tool', { method_of_preparation_tools: [] });

    expect(brew.shows('note')).toEqual(['', 'empty']);
    expect(brew.shows('method_of_preparation_tool')).toEqual([[], 'empty']);
  });

  it('tells where a value comes from, and nothing of one the form began with', () => {
    const { from } = shownValues(
      entryWith({
        draft: draftWith(
          {
            bean: 'kenya',
            grind_size: '14',
            grind_weight: 18,
            brew_temperature: 93,
          },
          { grind_size: TAKEN, grind_weight: OWN, brew_temperature: MEASURED },
        ),
      }),
      {},
    );

    expect(
      pick(from, [
        'bean_type',
        'grind_size',
        'grind_weight',
        'brew_temperature',
        'note',
      ]),
    ).toEqual({
      bean_type: 'prefilled',
      grind_size: 'prefilled',
      grind_weight: 'own',
      brew_temperature: 'device',
      note: 'empty',
    });
  });

  it('has the unit of an amount as it was chosen, whatever has measured the amount', () => {
    const brew = new PlayedBrew()
      .types('brew_quantity', { brew_quantity_type: ML })
      .starts()
      .measures({ water: 247.3 });

    expect(brew.stored).toEqual(
      jasmine.objectContaining({
        brew_quantity: 247.3,
        brew_quantity_type: ML,
      }),
    );
    expect(brew.stops().resets().shows('brew_quantity')).toEqual([0, 'empty']);
  });
});

describe('a stored brew that is opened', () => {
  const STORED = {
    config: { uuid: 'stored', unix_timestamp: 1_700_000_000 },
    ...EMPTY_VALUES,
    ...(Object.assign({}, ...Object.values(CONTENT)) as DraftValues),
    brew_quantity_type: ML,
    flow_profile: 'brews/stored_flow_profile.json',
  };

  function opened(brew: object = STORED): PlayedBrew {
    const { values, corrected, measured } = storedLayers(brew);
    return new PlayedBrew(
      entryWith({
        draft: { entry: 'edit', values, origins: {} },
        corrected,
        stored: brew as BrewEntry['stored'],
      }),
    )
      .measures(measured)
      .stops();
  }

  it('shows all that is stored', () => {
    const brew = opened();

    expect(brew.stored).toEqual(valuesOfBrew(STORED));
    expect(brew.shows('brew_time')).toEqual([28, 'measured']);
    expect(brew.shows('tds')).toEqual([9.1, 'corrected']);
    expect(brew.shows('grind_size')).toEqual(['14', 'prefilled']);
  });

  it('loses what was measured and the TDS once it is recorded anew, and has them back with "Undo"', () => {
    const brew = opened().resets();

    for (const field of DRAFT_FIELDS) {
      const goes = [
        'brew_time',
        'coffee_blooming_time',
        'coffee_first_drip_time',
        'brew_quantity',
        'brew_beverage_quantity',
        'tds',
      ].includes(field);
      expect(brew.shows(field)[1])
        .withContext(field)
        .toBe(goes ? 'empty' : 'prefilled');
    }
    expect(brew.entry.stored.flow_profile).toBe('');
    // The entry in the storage is as it was.
    expect(STORED.flow_profile).toBe('brews/stored_flow_profile.json');

    brew.undoes();
    expect(brew.stored).toEqual(valuesOfBrew(STORED));
    expect(brew.entry.stored.flow_profile).toBe(STORED.flow_profile);
  });

  it('says from then on that it is recorded anew, also where it never had a curve', () => {
    for (const stored of [STORED, { ...STORED, flow_profile: '' }]) {
      const brew = opened(stored);
      const { entry } = brew;
      expect(entry.recordedAnew).toBeUndefined();

      expect(brew.resets().entry.recordedAnew).toBeTrue();
      expect(brew.undoes().entry).toEqual(entry);
      expect(brew.resets().starts().stops().entry.recordedAnew).toBeTrue();
    }
    const fresh = new PlayedBrew().starts().stops().resets();
    expect(Object.keys(fresh.entry)).not.toContain('recordedAnew');
  });

  it('shows nothing where a value is missing or was stored as 0', () => {
    const none = { brew_time: 0, brew_quantity: 0, tds: 0, grind_weight: 0 };

    for (const brew of [{ config: { uuid: 'old' } }, none]) {
      expect(storedLayers(brew).measured).toEqual({});
      expect(storedLayers(brew).corrected).toEqual({});
      for (const field of Object.keys(none) as (keyof typeof none)[]) {
        expect(opened(brew).shows(field)).toEqual([0, 'empty']);
      }
    }
  });

  it('reads an amount and a time that an older version has stored as text', () => {
    const brew = opened({
      brew_quantity: '250,5',
      brew_time: '150',
      tds: '1.3',
    });

    expect(brew.shows('brew_quantity')[0]).toBe(250.5);
    expect(brew.shows('brew_time')[0]).toBe(150);
    expect(brew.shows('tds')[0]).toBe(1.3);
  });
});

describe('a choice corrected once the brew has started', () => {
  /** An espresso from the Niche, whose values were all taken over. */
  const BREW = draftWith(
    {
      bean: 'kenya',
      method_of_preparation: 'espresso',
      mill: 'niche',
      grind_size: '14',
      grind_weight: 18,
    },
    { grind_size: TAKEN, grind_weight: TAKEN },
  );
  const SOURCES: PreparationSources = {
    index: () =>
      prefillIndex(
        [LATER, ON_DF64].map((brew) => ({ ...EMPTY_VALUES, ...brew })),
      ),
    openMill: (uuid) => ({ config: { uuid, unix_timestamp: 1 }, burrs: [] }),
    shows: () => true,
    fills: () => true,
    milliseconds: true,
  };
  const { draft } = new PlayedBrew(entryWith({ draft: BREW }))
    .starts()
    .stops().entry;

  it('is followed by nothing, so there is nothing to tell of', () => {
    for (const corrected of [
      changeBean(draft, { bean: 'brazil' }, SOURCES),
      changePreparation(draft, 'v60', SOURCES),
      changeMill(draft, { mill: 'df64' }, SOURCES),
    ]) {
      expect(pick(corrected.values, ['grind_size', 'grind_weight'])).toEqual({
        grind_size: '14',
        grind_weight: 18,
      });
      expect(corrected.change.fields).toEqual([]);
    }
  });

  it('marks a grind size that belongs to another grinder', () => {
    const corrected = changeMill(draft, { mill: 'df64' }, SOURCES);

    expect(otherGrinder(corrected, SOURCES)).toEqual({
      mill: 'niche',
      mill_burr: undefined,
    });
    // Nobody has typed it, and the mark does not say so.
    expect(
      shownValues(entryWith({ draft: corrected }), {}).from.grind_size,
    ).toBe('prefilled');
    expect(
      otherGrinder(changeMill(corrected, { mill: 'niche' }, SOURCES), SOURCES),
    ).toBeUndefined();
  });

  it('leaves the grind size of a stored brew what it was, marked', () => {
    const { values } = storedLayers(LATER);
    const draft: BrewDraft = { entry: 'edit', values, origins: {} };
    const entry = entryWith({
      draft: changeMill(draft, { mill: 'df64' }, SOURCES),
    });

    expect(shownValues(entry, {}).values.grind_size).toBe('13');
    expect(shownValues(entry, {}).from.grind_size).toBe('prefilled');
    expect(otherGrinder(entry.draft, SOURCES)?.mill).toBe('niche');
  });

  describe('leaves to the next brew after a reset', () => {
    const GRIND = {
      grind_size: '14',
      mill_speed: 900,
      mill_timer: 12,
      mill_timer_milliseconds: 300,
    };
    const NO_GRIND = {
      grind_size: '',
      mill_speed: 0,
      mill_timer: 0,
      mill_timer_milliseconds: 0,
    };

    /** A brew on the Niche with these grind settings that has run. */
    function hasRun(
      origin: Origin | undefined,
      entry: BrewDraft['entry'] = 'new',
    ): PlayedBrew {
      const { values, origins } = BREW;
      const draft: BrewDraft = {
        entry,
        values: { ...values, ...GRIND },
        origins: origin
          ? {
              ...origins,
              grind_size: origin,
              mill_speed: origin,
              mill_timer: origin,
            }
          : {},
      };
      return new PlayedBrew(entryWith({ draft })).starts().stops();
    }

    const chooses = (
      brew: PlayedBrew,
      choose: (draft: BrewDraft) => BrewDraft,
    ) => {
      brew.entry = { ...brew.entry, draft: choose(brew.entry.draft) };
      return brew;
    };
    const onDf64 = (brew: PlayedBrew) =>
      chooses(brew, (draft) => changeMill(draft, { mill: 'df64' }, SOURCES));
    const grindIn = ({ entry }: PlayedBrew) =>
      pick(entry.draft.values, Object.keys(GRIND));

    it('no grind setting that was taken over for another grinder, but all else', () => {
      const brew = onDf64(hasRun(TAKEN));
      const { entry } = brew;
      expect(grindIn(brew)).toEqual(GRIND);

      brew.resets();

      expect(grindIn(brew)).toEqual(NO_GRIND);
      expect(brew.shows('grind_size')).toEqual(['', 'empty']);
      expect(brew.shows('grind_weight')).toEqual([18, 'prefilled']);
      expect(brew.entry.draft.values.mill).toBe('df64');
      expect(brew.undoes().entry).toEqual(entry);
    });

    it('a grind size to be filled by the next choice, as before the start', () => {
      const { draft } = onDf64(hasRun(TAKEN)).resets().entry;

      for (const chosen of [
        changeBean(draft, { bean: 'brazil' }, SOURCES),
        changeMill(draft, { mill: 'df64' }, SOURCES),
      ]) {
        expect(chosen.values.grind_size).toBe('40');
        expect(chosen.origins.grind_size?.kind).toBe('prefilled');
      }
    });

    it('a grind size that was typed, still marked with its grinder', () => {
      const brew = hasRun(TAKEN).types('grind_size', { grind_size: '13.5' });

      onDf64(brew).resets();

      expect(brew.shows('grind_size')).toEqual(['13.5', 'own']);
      expect(otherGrinder(brew.entry.draft, SOURCES)?.mill).toBe('niche');
      expect(brew.shows('mill_speed')).toEqual([0, 'empty']);
    });

    it('speed and timer beside another method, but no grind size', () => {
      const brew = chooses(hasRun(TAKEN), (draft) =>
        changePreparation(draft, 'v60', SOURCES),
      ).resets();

      expect(grindIn(brew)).toEqual({ ...GRIND, grind_size: '' });
    });

    it('speed and timer that it repeats, and all that a stored brew has', () => {
      expect(grindIn(onDf64(hasRun(TAKEN, 'repeat')).resets())).toEqual({
        ...GRIND,
        grind_size: '',
      });
      expect(grindIn(onDf64(hasRun(undefined, 'edit')).resets())).toEqual(
        GRIND,
      );
    });

    it('all of it where the first grinder was chosen again', () => {
      const brew = chooses(onDf64(hasRun(TAKEN)), (draft) =>
        changeMill(draft, { mill: 'niche' }, SOURCES),
      ).resets();

      expect(grindIn(brew)).toEqual(GRIND);
    });

    it('nothing of it either where a scale begins the next one', () => {
      expect(grindIn(onDf64(hasRun(TAKEN)).starts())).toEqual(NO_GRIND);
    });
  });

  it('is followed again after a reset, but not with its undo', () => {
    const brew = new PlayedBrew(entryWith({ draft: BREW }))
      .starts()
      .stops()
      .resets();
    const grindAfterBean = () =>
      changeBean(brew.entry.draft, { bean: 'brazil' }, SOURCES).values
        .grind_size;

    expect(grindAfterBean()).toBe('13');
    brew.undoes();
    expect(grindAfterBean()).toBe('14');
  });
});

describe('a brew that begins', () => {
  it('leaves nothing of a shot that lay there, as a scale can start it, too', () => {
    const stored = { flow_profile: 'brews/old.json' } as BrewEntry['stored'];
    const { METICULOUS } = PreparationDeviceType;

    const entry = started(
      entryWith({
        corrected: { tds: correctedTo({ tds: 9 }) },
        machine: {
          type: METICULOUS,
          params: { chosenProfileId: 'a', shotId: 7, shotTimestamp: 100 },
        },
        stored,
      }),
    );

    expect(entry.corrected).toEqual({});
    expect(entry.machine.params).toEqual({ chosenProfileId: 'a' });
    expect(entry.stored.flow_profile).toBe('');
    expect(entry.draft.brewed).toBeTrue();
  });
});

describe('whether a brew was begun', () => {
  const OPENED = entryWith({
    draft: draftWith(
      { bean: 'kenya', grind_size: '14', grind_weight: 18, brew_time: 28 },
      { grind_size: TAKEN, grind_weight: TAKEN, brew_time: TAKEN },
    ),
    machine: {
      type: PreparationDeviceType.SANREMO_YOU,
      params: { selectedMode: 'P1', stopAtWeight: 36 },
    },
  });
  const isBegunWith = (changes: Partial<BrewEntry>) =>
    new PlayedBrew({ ...asOpened(OPENED), ...changes }).isBegunSince(
      asOpened(OPENED),
    );
  const isBegunAfter = (field: DraftField, content: FieldContent) =>
    new PlayedBrew(OPENED).types(field, content).isBegunSince(asOpened(OPENED));

  it('is so with another value', () => {
    expect(isBegunWith({})).toBeFalse();
    expect(isBegunAfter('note', { note: 'sweet' })).toBeTrue();
    expect(isBegunAfter('grind_weight', 'emptied')).toBeTrue();
  });

  it('is so with another choice at the machine or anything else around the draft', () => {
    const { machine } = OPENED;

    for (const changes of [
      {
        machine: {
          ...machine,
          params: { ...machine.params, stopAtWeight: 40 },
        },
      },
      { machine: undefined },
      { webhookGrams: 40 },
      { oneOfTwoCups: true },
      { at: 1_700_000_000 },
      { reference: { kind: 'imported' } },
      { photos: { config: { uuid: 'brew' }, attachments: ['photo.jpg'] } },
    ] satisfies Partial<BrewEntry>[]) {
      expect(isBegunWith(changes))
        .withContext(JSON.stringify(changes))
        .toBeTrue();
    }
  });

  it('is not so with the value that stood there, or an empty one typed as 0', () => {
    expect(isBegunAfter('grind_size', { grind_size: '14' })).toBeFalse();
    expect(isBegunAfter('brew_quantity', { brew_quantity: 0 })).toBeFalse();
  });

  it('sees a photo that came into the one list of the entry', () => {
    const brew = new PlayedBrew();
    const { photos } = brew.entry;
    const opened = asOpened(brew.entry);

    expect(brew.entry.photos).toBe(photos);
    photos.attachments.push('photo.jpg');
    expect(brew.isBegunSince(opened)).toBeTrue();
    photos.attachments.pop();
    expect(brew.isBegunSince(opened)).toBeFalse();
  });

  it('counts neither the place nor who was left out', () => {
    expect(
      isBegunWith({
        place: { latitude: 1, longitude: 2 } as BrewEntry['place'],
        leftOut: [{ of: 'bean_type', name: 'Kiambu AA' }],
      }),
    ).toBeFalse();
  });

  it('counts no answer of the machine that both have', () => {
    const answered = {
      ...OPENED,
      machine: { ...OPENED.machine, params: { selectedMode: 'P1' } },
    };

    expect(
      new PlayedBrew(answered).isBegunSince(asOpened(answered)),
    ).toBeFalse();
  });

  it('is so with a time that somebody typed or cleared', () => {
    expect(isBegunAfter('brew_time', { brew_time: 240 })).toBeTrue();
    expect(isBegunAfter('brew_time', 'emptied')).toBeTrue();
    expect(isBegunAfter('brew_time', { brew_time: 28 }))
      .withContext('the one that was taken over')
      .toBeFalse();
  });

  it('is so with a shot, also one that was thrown away', () => {
    const brew = new PlayedBrew(OPENED).starts();
    expect(brew.isBegunSince(asOpened(OPENED))).toBeTrue();
    expect(brew.stops().resets().isBegunSince(asOpened(OPENED))).toBeTrue();
  });

  it('is not so with an undo that has no shot', () => {
    const undo = { before: OPENED, after: OPENED };

    expect(
      isBegun(OPENED, asOpened(OPENED), { measured: {}, undo }),
    ).toBeFalse();
  });

  describe('of a stored one', () => {
    const STORED = {
      brew_time: 28,
      brew_time_milliseconds: 500,
      brew_beverage_quantity: 36,
      tds: 9.1,
      flow_profile: 'brews/stored_flow_profile.json',
    };

    function opened(stored: Partial<typeof STORED> = STORED): PlayedBrew {
      const { values, corrected, measured } = storedLayers(stored);
      return new PlayedBrew(
        entryWith({
          draft: { entry: 'edit', values, origins: {} },
          corrected,
          stored: stored as BrewEntry['stored'],
        }),
      )
        .measures(measured)
        .stops();
    }
    const isBegunNow = (brew: PlayedBrew, stored = STORED) =>
      brew.isBegunSince(asOpened(opened(stored).entry));

    it('is so with another result', () => {
      expect(isBegunNow(opened())).toBeFalse();
      for (const [field, content] of [
        ['brew_time', { brew_time: 30 }],
        ['brew_time', 'emptied'],
        ['brew_beverage_quantity', { brew_beverage_quantity: 37 }],
        ['brew_beverage_quantity', 'emptied'],
        ['tds', { tds: 9.4 }],
        ['coffee_blooming_time', { coffee_blooming_time: 40 }],
      ] as const) {
        expect(isBegunNow(opened().types(field, content)))
          .withContext(field)
          .toBeTrue();
      }
    });

    it('is not so with a result that was typed back, or cleared where there was none', () => {
      const back = opened()
        .types('brew_beverage_quantity', { brew_beverage_quantity: 37 })
        .types('brew_beverage_quantity', { brew_beverage_quantity: 36 })
        .types('coffee_blooming_time', { coffee_blooming_time: 40 })
        .types('coffee_blooming_time', 'emptied')
        .types('brew_time', { brew_time: 30 })
        .types('brew_time', { brew_time: 28, brew_time_milliseconds: 500 });

      expect(isBegunNow(back)).toBeFalse();
    });

    it('is so once it is recorded anew, also where the new shot has measured the same', () => {
      const { measured } = storedLayers(STORED);
      for (const stored of [STORED, { ...STORED, flow_profile: '' }]) {
        const again = opened(stored).resets();
        expect(isBegunNow(again, stored)).toBeTrue();

        again.starts().measures(measured).stops().types('tds', { tds: 9.1 });

        expect(again.stored).toEqual(opened(stored).stored);
        expect(isBegunNow(again, stored)).toBeTrue();
      }
    });

    it('is so without its curve, where it has nothing else to lose', () => {
      const curveAlone = { flow_profile: STORED.flow_profile };
      const { entry } = opened(curveAlone).resets();

      expect(
        isBegun(entry, opened(curveAlone).entry, { measured: {} }),
      ).toBeTrue();
    });
  });
});

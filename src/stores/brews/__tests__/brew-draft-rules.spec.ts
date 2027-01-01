import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { BurrMill } from '../../mills/burr-rules';
import {
  BrewDraft,
  DRAFT_FIELDS,
  DraftField,
  DraftValues,
  EMPTY_VALUES,
} from '../brew-draft';
import {
  brewToStartFrom,
  draftFrom,
  DraftPreparation,
  DraftStart,
  emptied,
  emptiedOnSave,
  filledFields,
  isEmpty,
  lastBrewWith,
  PrefillSwitches,
  SavedForm,
  startsFromEarlierBrew,
  takenFields,
  takenMachine,
  valuesOfBrew,
  writeValues,
} from '../brew-draft-rules';
import { prefillIndex } from '../brew-prefill-index';
import { MEASURED_BREW_FIELDS } from '../brew-visibility-rules';
import { FoundBrew } from '../prefill-rules';

type Lists = Record<DraftField, boolean>;

/** A list of switches in which only `on` are switched on. */
function list(...on: DraftField[]): Lists {
  return Object.fromEntries(
    DRAFT_FIELDS.map((field) => [field, on.includes(field)]),
  ) as Lists;
}
const EVERYTHING = list(...DRAFT_FIELDS);

function switches(
  fields: {
    prefills?: boolean;
    repeats?: boolean;
    inForm?: Lists;
    prefill?: Lists;
    repeat?: Lists;
  } = {},
): PrefillSwitches {
  return {
    manage_parameters: {
      ...(fields.inForm ?? EVERYTHING),
      set_last_coffee_brew: fields.prefills ?? false,
    },
    default_last_coffee_parameters: fields.prefill ?? EVERYTHING,
    repeat_coffee_parameters: {
      ...(fields.repeat ?? EVERYTHING),
      repeat_coffee_active: fields.repeats ?? false,
    },
  };
}

function preparation(
  own: boolean,
  fields: Parameters<typeof switches>[0] = {},
): DraftPreparation {
  return { ...switches(fields), use_custom_parameters: own, tools: [] };
}

describe('startsFromEarlierBrew', () => {
  for (const [settings, method, expected] of [
    [false, false, false],
    [true, false, true],
    [false, true, true],
    [true, true, true],
  ]) {
    it(`is ${expected} with ${settings} in the settings and ${method} at the preparation`, () => {
      // Whether the preparation has fields of its own makes no difference.
      for (const own of [true, false]) {
        expect(
          startsFromEarlierBrew(
            preparation(own, { prefills: method }),
            switches({ prefills: settings }),
          ),
        ).toBe(expected);
      }
    });
  }
});

describe('the brew a new one starts from', () => {
  const brewWith = (method_of_preparation: string, unix_timestamp: number) => ({
    config: { uuid: method_of_preparation, unix_timestamp },
    method_of_preparation,
  });
  const INDEX = prefillIndex([brewWith('v60', 1), brewWith('espresso', 2)]);

  /** What is found from "New brew" when "V60" stands first and `on` prefill. */
  function found(
    on: readonly string[],
    settings = switches(),
    archived?: string,
  ): FoundBrew | undefined {
    const preparations = ['v60', 'espresso'].map((uuid) => ({
      ...preparation(true, { prefills: on.includes(uuid) }),
      config: { uuid },
      finished: uuid === archived,
    }));
    return brewToStartFrom(() => INDEX, 'v60', settings, preparations);
  }

  const startedFrom = (...choice: Parameters<typeof found>) =>
    methodOf(found(...choice));

  function methodOf(brew: FoundBrew | undefined): string | undefined {
    return brew && valuesOfBrew(brew.brew).method_of_preparation;
  }

  it('is the last one while the settings prefill, whatever its preparation says', () => {
    const settings = switches({ prefills: true });

    expect(startedFrom([], settings)).toBe('espresso');
    expect(startedFrom(['v60'], settings, 'espresso')).toBe('espresso');
  });

  it('is the last one when its preparation prefills, whichever stands first', () => {
    expect(startedFrom(['espresso'])).toBe('espresso');
    expect(startedFrom(['espresso', 'v60'])).toBe('espresso');
  });

  it('is the last one with the first preparation when only this one prefills', () => {
    expect(startedFrom(['v60'])).toBe('v60');
    expect(startedFrom(['v60', 'espresso'], switches(), 'espresso')).toBe(
      'v60',
    );
  });

  it('is not one whose preparation would not come along', () => {
    const settings = switches({
      prefill: { ...EVERYTHING, method_of_preparation: false },
    });

    expect(startedFrom(['espresso', 'v60'], settings)).toBe('v60');
    expect(startedFrom(['espresso'], settings)).toBeUndefined();
  });

  it('is none without a brew', () => {
    const none = () => prefillIndex([]);

    expect(
      brewToStartFrom(none, 'v60', switches({ prefills: true }), []),
    ).toBeUndefined();
  });

  it('is none while nothing prefills, without a look at the brews', () => {
    const index = jasmine.createSpy('index').and.returnValue(INDEX);
    const v60 = {
      ...preparation(true),
      config: { uuid: 'v60' },
      finished: false,
    };

    expect(brewToStartFrom(index, 'v60', switches(), [v60])).toBeUndefined();
    expect(lastBrewWith(index, v60, switches())).toBeUndefined();
    expect(index).not.toHaveBeenCalled();
  });

  it('is the last one with the preparation from "Brew" at it, when that prefills', () => {
    const v60 = (prefills: boolean) => ({
      ...preparation(false, { prefills }),
      config: { uuid: 'v60' },
    });
    const inGeneral = switches({ prefills: true });

    expect(methodOf(lastBrewWith(() => INDEX, v60(true), switches()))).toBe(
      'v60',
    );
    expect(methodOf(lastBrewWith(() => INDEX, v60(false), inGeneral))).toBe(
      'v60',
    );
  });

  it('says whether it is the last of all or the last with the preparation', () => {
    const inGeneral = switches({ prefills: true });
    const v60 = { ...preparation(false), config: { uuid: 'v60' } };

    expect(found([], inGeneral)?.rule).toBe('last-brew');
    expect(found(['espresso'])?.rule).toBe('last-brew');
    expect(found(['v60'])?.rule).toBe('preparation');
    expect(lastBrewWith(() => INDEX, v60, inGeneral)?.rule).toBe('preparation');
  });
});

describe('takenFields', () => {
  const OF_PREPARATION = list('note');
  const OF_SETTINGS = list('grind_size');

  /** Which list decides about a new brew: that of the preparation or of the settings. */
  function listFor(entry: 'new' | 'repeat', own: boolean, on: boolean) {
    const takes = takenFields(
      entry,
      preparation(own, {
        prefills: on,
        repeats: on,
        prefill: OF_PREPARATION,
        repeat: OF_PREPARATION,
      }),
      switches({ prefill: OF_SETTINGS, repeat: OF_SETTINGS }),
    );
    expect(takes('note')).not.toBe(takes('grind_size'));
    return takes('note') ? 'preparation' : 'settings';
  }

  for (const entry of ['new', 'repeat'] as const) {
    it(`asks the preparation only when it has fields of its own and is switched on itself (${entry})`, () => {
      expect(listFor(entry, true, true)).toBe('preparation');
      expect(listFor(entry, true, false)).toBe('settings');
      expect(listFor(entry, false, true)).toBe('settings');
      expect(listFor(entry, false, false)).toBe('settings');
    });
  }

  it('keeps the lists of prefilling and repeating apart', () => {
    const settings = switches({
      prefill: list('water'),
      repeat: list('vessel'),
    });

    const fresh = takenFields('new', preparation(false), settings);
    const repeated = takenFields('repeat', preparation(false), settings);

    expect([fresh('water'), fresh('vessel')]).toEqual([true, false]);
    expect([repeated('water'), repeated('vessel')]).toEqual([false, true]);
  });

  it('takes nothing that is not in the form of the preparation', () => {
    const takes = takenFields(
      'new',
      preparation(true, { inForm: list('note') }),
      switches(),
    );

    expect([takes('note'), takes('grind_size')]).toEqual([true, false]);
  });
});

describe('filledFields', () => {
  const fills = (
    entry: 'new' | 'repeat',
    method: Parameters<typeof switches>[0],
    global: Parameters<typeof switches>[0],
    own = true,
  ) => filledFields(entry, preparation(own, method), switches(global));

  it('are none of a new brew while nothing prefills it', () => {
    const none = fills('new', {}, {});

    expect(DRAFT_FIELDS.filter(none)).toEqual([]);
  });

  it('are those a new brew takes over, by the preparation or in general', () => {
    const byMethod = { prefills: true, prefill: list('note') };
    const inGeneral = { prefills: true, prefill: list('water') };

    expect(DRAFT_FIELDS.filter(fills('new', byMethod, {}))).toEqual(['note']);
    expect(DRAFT_FIELDS.filter(fills('new', {}, inGeneral))).toEqual(['water']);
  });

  it('follow the list of the settings while a preparation that prefills has no fields of its own', () => {
    const method = { prefills: true, prefill: list('note') };
    const global = { prefill: list('water') };

    expect(DRAFT_FIELDS.filter(fills('new', method, global, false))).toEqual([
      'water',
    ]);
  });

  it('are those that are repeated in a repeated brew, prefilled or not', () => {
    const repeated = fills('repeat', {}, { repeat: list('grind_size') });

    expect(DRAFT_FIELDS.filter(repeated)).toEqual(['grind_size']);
  });
});

describe('valuesOfBrew', () => {
  it('fills in what a brew of an older version lacks', () => {
    expect(
      valuesOfBrew({
        grind_size: 14,
        note: null,
        grind_weight: 18,
        config: { uuid: 'old' },
      }),
    ).toEqual({ ...EMPTY_VALUES, grind_size: '14', grind_weight: 18 });
  });

  it('reads a number that an older version has stored as a text', () => {
    const values = valuesOfBrew({
      grind_weight: '18,5',
      brew_time: '185',
      tds: '',
      rating: null,
      brew_quantity: 'about 250',
      // Those of texts stay texts.
      grind_size: '14',
    });

    expect(values).toEqual({
      ...EMPTY_VALUES,
      grind_weight: 18.5,
      brew_time: 185,
      grind_size: '14',
    });
  });
});

describe('takenMachine', () => {
  const { METICULOUS, XENIA } = PreparationDeviceType;

  it('leaves the imported shot with its brew and takes the rest', () => {
    const machine = {
      type: METICULOUS,
      params: { chosenProfileId: 'own', shotId: 'a1', shotTimestamp: 100 },
    };

    expect(takenMachine(machine)).toEqual({
      type: METICULOUS,
      params: { chosenProfileId: 'own' },
    });
    expect(machine.params.shotId).toBe('a1');
  });

  // The form gives a brew new settings only where it finds none.
  it('makes up no settings for a brew that was stored without', () => {
    for (const params of [undefined, null]) {
      expect(takenMachine({ type: XENIA, params })).toEqual({
        type: XENIA,
        params,
      });
    }
  });
});

describe('writeValues', () => {
  it('leaves no parts at a brew of one bean', () => {
    const brew: Partial<DraftValues> = {
      bean: 'a',
      bean_parts: [
        { bean: 'a', grind_weight: 9 },
        { bean: 'b', grind_weight: 9 },
      ],
    };

    writeValues(brew, { bean: 'b', bean_parts: undefined });

    expect(brew.bean).toBe('b');
    expect('bean_parts' in brew).toBeFalse();
  });
});

describe('isEmpty', () => {
  it('goes by the amount, not by its unit', () => {
    const unit = { brew_quantity_type: 'ML' as BREW_QUANTITY_TYPES_ENUM };

    expect(isEmpty('brew_quantity', { brew_quantity: 0, ...unit })).toBeTrue();
    expect(
      isEmpty('brew_quantity', { brew_quantity: 250, ...unit }),
    ).toBeFalse();
  });

  it('counts milliseconds alone as a time', () => {
    expect(
      isEmpty('brew_time', { brew_time: 0, brew_time_milliseconds: 400 }),
    ).toBeFalse();
    expect(isEmpty('brew_time', {})).toBeTrue();
  });

  it('knows an empty text, list and bean', () => {
    expect(isEmpty('note', { note: '' })).toBeTrue();
    expect(
      isEmpty('method_of_preparation_tool', {
        method_of_preparation_tools: [],
      }),
    ).toBeTrue();
    expect(
      isEmpty('bean_type', { bean: 'kenya', bean_parts: undefined }),
    ).toBeFalse();
  });
});

/** A grinder with two sets of burrs, the original ones named like it. */
function grinder(uuid: string): BurrMill {
  return {
    config: { uuid, unix_timestamp: 1 },
    burrs: [uuid, 'ssp'].map((burr) => ({
      config: { uuid: burr, unix_timestamp: 1 },
      name: burr,
      archived: false,
    })),
  };
}

describe('draftFrom', () => {
  const FIRST = {
    ...EMPTY_VALUES,
    bean: 'brazil',
    method_of_preparation: 'aeropress',
    mill: 'comandante',
  };
  const LAST = {
    config: { uuid: 'last', unix_timestamp: 1_700_000_000_000 },
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size: '14',
    grind_weight: 18,
    vessel: 'mug',
    brew_time: 28,
    brew_time_milliseconds: 500,
  };

  function start(fields: Partial<DraftStart> = {}): DraftStart {
    return {
      entry: 'new',
      rule: 'last-brew',
      index: () => prefillIndex([LAST]),
      values: FIRST,
      preparation: preparation(false),
      settings: switches(),
      milliseconds: true,
      openBean: () => true,
      openPreparation: () => preparation(false),
      openMill: grinder,
      vesselOf: (method) => `vessel of ${method}`,
      ...fields,
    };
  }

  it('tells which brew a value comes from, and when it was made', () => {
    const { values, origins } = draftFrom(LAST, start());

    expect(values.grind_size).toBe('14');
    expect(origins.grind_size).toEqual({
      kind: 'prefilled',
      rule: 'last-brew',
      brew: 'last',
      at: 1_700_000_000,
    });
    expect(draftFrom(LAST, start({ entry: 'repeat' })).origins.mill).toEqual(
      jasmine.objectContaining({ rule: 'repeated', brew: 'last' }),
    );
  });

  it('tells how the brew was found, not that it is the last of all', () => {
    const { origins } = draftFrom(LAST, start({ rule: 'preparation' }));

    expect(origins.grind_size).toEqual(
      jasmine.objectContaining({ rule: 'preparation', brew: 'last' }),
    );
  });

  it('gives a new brew the burrs that are in its grinder and a repeated one its own', () => {
    const onSsp = { ...LAST, mill_burr: 'ssp' };
    const burrOf = (entry: DraftStart['entry'], brew: object) =>
      draftFrom(brew, start({ entry, index: () => prefillIndex([brew]) }))
        .values.mill_burr;

    for (const [brew, own] of [
      [onSsp, 'ssp'],
      [LAST, 'niche'],
    ] as const) {
      expect(burrOf('new', brew)).toBe('niche');
      expect(burrOf('repeat', brew)).toBe(own);
    }
  });

  it('gives no origin to a field that is empty or keeps what it had', () => {
    const { values, origins } = draftFrom(
      LAST,
      start({
        openBean: () => false,
        openMill: () => undefined,
        openPreparation: () => undefined,
      }),
    );

    expect(values.bean).toBe('brazil');
    expect(values.mill).toBe('comandante');
    expect(values.method_of_preparation).toBe('aeropress');
    for (const field of [
      'bean_type',
      'mill',
      'method_of_preparation',
      'note',
      'brew_quantity',
    ] as const) {
      expect(origins[field]).withContext(field).toBeUndefined();
    }
  });

  it('takes the vessel of the preparation the brew gets, not that of the last brew', () => {
    const { values, origins } = draftFrom(LAST, start());

    expect(values.vessel).toBe('vessel of espresso');
    expect(origins.vessel).toEqual({
      kind: 'prefilled',
      rule: 'vessel-of-preparation',
    });
    expect(
      draftFrom(LAST, start({ openPreparation: () => undefined })).values
        .vessel,
    ).toBe('vessel of aeropress');
  });

  it('lets the settings alone say whether the preparation comes along', () => {
    const settings = switches({
      prefill: { ...EVERYTHING, method_of_preparation: false },
    });
    const own = preparation(true, { prefills: true });

    expect(
      draftFrom(LAST, start({ settings, openPreparation: () => own })).values
        .method_of_preparation,
    ).toBe('aeropress');
    expect(
      draftFrom(LAST, start({ settings, entry: 'repeat' })).values
        .method_of_preparation,
    ).toBe('espresso');
  });

  it('follows the own list of the preparation it brings along', () => {
    const own = preparation(true, { prefills: true, prefill: list('note') });

    const { values } = draftFrom(
      { ...LAST, note: 'fruity' },
      start({ openPreparation: () => own }),
    );

    expect([values.note, values.grind_size]).toEqual(['fruity', '']);
  });

  it('takes a field along whatever is switched on when it always comes', () => {
    const { values } = draftFrom(
      LAST,
      start({
        entry: 'repeat',
        settings: switches({ repeat: list('grind_size') }),
        always: new Set<DraftField>(['mill', 'bean_type']),
      }),
    );

    expect(values).toEqual({
      ...FIRST,
      method_of_preparation: 'espresso',
      bean: 'kenya',
      mill: 'niche',
      mill_burr: 'niche',
      grind_size: '14',
      bean_parts: undefined,
    });
  });

  describe('from a brew on another grinder', () => {
    const NICHE = {
      ...LAST,
      mill_speed: 900,
      mill_feed: 60,
      mill_timer: 12,
      mill_timer_milliseconds: 500,
    };
    /** Older, but on the grinder the new brew has. */
    const COMANDANTE = {
      ...LAST,
      config: { uuid: 'older', unix_timestamp: 1_600_000_000 },
      mill: 'comandante',
      grind_size: '22',
      mill_timer: 20,
      mill_timer_milliseconds: 100,
    };
    const ARCHIVED: Partial<DraftStart> = {
      openMill: (uuid) => (uuid === 'niche' ? undefined : grinder(uuid)),
    };
    const from = (fields: Partial<DraftStart>, ...older: object[]) =>
      draftFrom(
        NICHE,
        start({ index: () => prefillIndex([NICHE, ...older]), ...fields }),
      );
    const grindOf = ({ values }: BrewDraft) => [
      values.grind_size,
      values.mill_speed,
      values.mill_feed,
      values.mill_timer,
      values.mill_timer_milliseconds,
    ];

    it('takes the grind settings along with the grinder', () => {
      expect(grindOf(from({}, COMANDANTE))).toEqual(['14', 900, 60, 12, 500]);
    });

    it('takes those last used with the grinder it has when that one is archived', () => {
      const { values, origins } = from(ARCHIVED, COMANDANTE);

      expect(grindOf({ entry: 'new', values, origins })).toEqual([
        '22',
        0,
        0,
        20,
        100,
      ]);
      expect(origins.grind_size).toEqual({
        kind: 'prefilled',
        rule: 'group-mill-preparation',
        brew: 'older',
        at: 1_600_000_000,
      });
      expect(origins.mill_speed).toBeUndefined();
    });

    it('takes none when that grinder has none yet', () => {
      const draft = from(ARCHIVED);

      expect(grindOf(draft)).toEqual(['', 0, 0, 0, 0]);
      expect(draft.origins.grind_size).toBeUndefined();
    });

    it('keeps them all without a grinder', () => {
      const values = { ...FIRST, mill: '' };

      expect(grindOf(from({ ...ARCHIVED, values }, COMANDANTE))).toEqual([
        '14',
        900,
        60,
        12,
        500,
      ]);
    });

    it('keeps speed, feed and timer of the brew it repeats, but not the grind size', () => {
      const repeated: Partial<DraftStart> = { ...ARCHIVED, entry: 'repeat' };

      expect(grindOf(from(repeated, COMANDANTE))).toEqual([
        '22',
        900,
        60,
        12,
        500,
      ]);
      expect(grindOf(from(repeated))).toEqual(['', 900, 60, 12, 500]);
    });

    it('goes by the grinder also when that is not to come along', () => {
      const settings = switches({ prefill: { ...EVERYTHING, mill: false } });
      const kept = (mill: string) =>
        from({ settings, values: { ...FIRST, mill } }, COMANDANTE).values;

      expect(kept('niche').grind_size).toBe('14');
      expect(kept('comandante').grind_size).toBe('22');
    });

    it('leaves the milliseconds of the other timer where the app shows none', () => {
      const draft = from({ ...ARCHIVED, milliseconds: false }, COMANDANTE);

      expect(grindOf(draft)).toEqual(['22', 0, 0, 20, 0]);
    });

    it('asks no stored brew for a repeated one that keeps its burrs', () => {
      const index = jasmine.createSpy('index');

      expect(from({ entry: 'repeat', index }).values.grind_size).toBe('14');
      expect(index).not.toHaveBeenCalled();
    });
  });

  it('leaves the milliseconds where the app shows none', () => {
    const { values } = draftFrom(LAST, start({ milliseconds: false }));

    expect([values.brew_time, values.brew_time_milliseconds]).toEqual([28, 0]);
  });

  describe('from a brew of several beans', () => {
    const MIXED = {
      ...LAST,
      bean_parts: [
        { bean: 'kenya', grind_weight: 12 },
        { bean: 'brazil', grind_weight: 6 },
      ],
    };

    it('takes every bean with its weight while all are open', () => {
      const { values } = draftFrom(MIXED, start());

      expect(values.bean_parts).toEqual(MIXED.bean_parts);
      expect(values.grind_weight).toBe(18);
    });

    it('takes the first open bean with the whole dose when one is not', () => {
      const { values } = draftFrom(
        MIXED,
        start({ openBean: (uuid) => uuid === 'brazil' }),
      );

      expect(values.bean).toBe('brazil');
      expect(values.bean_parts).toBeUndefined();
      expect(values.grind_weight).toBe(18);
    });
  });

  it('changes neither the brew nor the start', () => {
    const brew = structuredClone(LAST);
    const values = structuredClone(FIRST);

    draftFrom(brew, start({ values }));

    expect(brew).toEqual(LAST);
    expect(values).toEqual(FIRST);
  });
});

describe('emptied', () => {
  it('leaves the unit and hands out a value of its own', () => {
    expect(emptied('brew_quantity')).toEqual({ brew_quantity: 0 });
    expect(emptied('brew_time')).toEqual({
      brew_time: 0,
      brew_time_milliseconds: 0,
    });
    expect(emptied('method_of_preparation_tool')).not.toBe(
      emptied('method_of_preparation_tool'),
    );
    expect(
      emptied('method_of_preparation_tool').method_of_preparation_tools,
    ).not.toBe(EMPTY_VALUES.method_of_preparation_tools);
  });
});

describe('emptiedOnSave', () => {
  const GRINDER = {
    has_timer: true,
    has_adjustable_speed: true,
    has_adjustable_feed: true,
  };

  function emptiedBy(
    shown: readonly DraftField[],
    measured: readonly DraftField[] = [],
    brew: Partial<DraftValues> = {},
    mill: SavedForm['mill'] = GRINDER,
  ): string[] {
    return Object.keys(
      emptiedOnSave(
        { ...EMPTY_VALUES, ...brew },
        { parameters: list(...shown), mill, measured: new Set(measured) },
      ),
    );
  }

  it('empties every field that is not in the form but bean, preparation and grinder', () => {
    expect(emptiedBy(DRAFT_FIELDS)).toEqual([]);

    const emptiedKeys = emptiedBy([]);
    for (const kept of ['bean', 'method_of_preparation', 'mill', 'mill_burr']) {
      expect(emptiedKeys).not.toContain(kept);
    }
    expect(emptiedKeys).toEqual(
      jasmine.arrayContaining(['grind_size', 'note', 'vessel', 'tds']),
    );
  });

  for (const field of MEASURED_BREW_FIELDS) {
    it(`keeps ${field} that timer or device measured, also when its field is off`, () => {
      expect(emptiedBy([], [field])).not.toContain(field);
      expect(emptiedBy([])).toContain(field);
      expect(emptiedBy([field])).not.toContain(field);
    });
  }

  it('empties a hidden field that nothing measured', () => {
    expect(emptiedBy([], MEASURED_BREW_FIELDS)).toContain('note');
    expect(emptiedBy(['note'])).not.toContain('note');
  });

  it('empties speed, feed and timer of a grinder that has none, also when they are shown', () => {
    const plain = {
      has_timer: false,
      has_adjustable_speed: false,
      has_adjustable_feed: false,
    };

    expect(emptiedBy(DRAFT_FIELDS, [], {}, plain)).toEqual([
      'mill_speed',
      'mill_feed',
      'mill_timer',
      'mill_timer_milliseconds',
    ]);
  });

  it('empties the bean feed of a grinder that does not say that it has one', () => {
    const { has_adjustable_feed: _unknown, ...old } = GRINDER;

    expect(emptiedBy(DRAFT_FIELDS, [], { mill_feed: 60 }, old)).toEqual([
      'mill_feed',
    ]);
    expect(emptiedBy(DRAFT_FIELDS, [], { mill_feed: 60 })).toEqual([]);
  });

  it('keeps the weights of several beans, which belong to its parts', () => {
    const parts = [
      { bean: 'a', grind_weight: 9 },
      { bean: 'b', grind_weight: 9 },
    ];

    expect(emptiedBy([], [], { bean_parts: parts })).not.toContain(
      'grind_weight',
    );
    expect(emptiedBy([])).toContain('grind_weight');
  });
});

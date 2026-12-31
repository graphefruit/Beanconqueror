import moment from 'moment';

import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import {
  cardGroups,
  cardLevelKeys,
  cardLevelMoveAll,
  cardLevelMovedAll,
  cardLevelsBack,
  cardLevelSections,
  moveCardValue,
  setCardLevel,
} from '../../core/card-level-rules';
import {
  BREW_CARD_LABELS,
  BrewCardField,
  brewCardLabel,
  brewCardNoteShown,
  brewCardParamLabel,
  brewCardParams,
  brewCardPatch,
  brewCardPreviewBrew,
  BrewCardSets,
  brewCardSource,
  brewLevelFields,
  brewLevelLabels,
  brewWhen,
  CardParam,
  templateIsEspresso,
} from '../brew-card-rules';
import { BREW_ORDER_FIELDS } from '../brew-field-order-rules';
import { brewFieldRows } from '../brew-field-rows-rules';

const all = () => true;
/** Every field in the form. */
const form = {
  manage_parameters: Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, true]),
  ),
};
/** The form without `off`. */
const formWithout = (...off: string[]) => ({
  manage_parameters: Object.fromEntries(
    BREW_ORDER_FIELDS.map((key) => [key, !off.includes(key)]),
  ),
});

/**
 * Standard as the card showed it before the views: the switches `visible`
 * of the sets `inForm`, no values of detailed below.
 */
function brewCardFields(
  visible: (param: CardParam) => boolean,
  has: (field: BrewCardField) => boolean,
  inForm: { manage_parameters: object },
  espresso: boolean,
): { short: BrewCardField[]; more: BrewCardField[] } {
  const switches = new Proxy(
    {},
    { get: (_, param) => visible(param as CardParam) },
  );
  return brewLevelFields(
    {
      ...inForm,
      visible_list_view_parameters: switches,
      card_view: { detailed: [] },
    },
    'standard',
    has,
    espresso,
  );
}

/** For rows that are asked for the card alone. */
const NOTHING_TAKEN = { fresh: [], repeated: [] };

describe('brew-card-rules', () => {
  it('shows compact and six chosen values besides closed and four more open, in the order of the card', () => {
    expect(brewCardFields(all, all, form, false)).toEqual({
      // The ratio stands with dose and quantity, the yield with the TDS; neither is chosen itself.
      short: [
        'rating',
        'grind_weight',
        'quantity',
        'ratio',
        'brew_time',
        'grind_size',
        'brew_temperature',
        'tds',
        'ey',
        'mill',
      ],
      more: [
        'coffee_first_drip_time',
        'coffee_blooming_time',
        'other_quantity',
        'bean_weight_in',
      ],
    });
  });

  it('leaves out a field switched off and moves the next one up', () => {
    const off = new Set(['rating', 'brew_time', 'tds']);
    const { short, more } = brewCardFields(
      (param) => !off.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual([
      'grind_weight',
      'quantity',
      'ratio',
      'grind_size',
      'brew_temperature',
      'mill',
      'coffee_first_drip_time',
      'coffee_blooming_time',
      'other_quantity',
    ]);
    // The extraction yield is switched with the TDS.
    expect(more).toEqual([
      'bean_weight_in',
      'mill_timer',
      'water',
      'pressure_profile',
    ]);
  });

  it('keeps the place of a value without one in standard, and leaves it out in detailed', () => {
    const empty = new Set<BrewCardField>(['rating', 'ratio', 'grind_size']);
    const has = (field: BrewCardField) => !empty.has(field);
    const { short } = brewCardFields(all, has, form, false);
    expect(short).toEqual([
      'rating',
      'grind_weight',
      'quantity',
      'ratio',
      'brew_time',
      'grind_size',
      'brew_temperature',
      'tds',
      'ey',
      'mill',
    ]);
    const detailed = brewLevelFields(
      { ...form, visible_list_view_parameters: {} },
      'detailed',
      has,
      false,
    ).short;
    expect(detailed).not.toContain('rating');
    expect(detailed).not.toContain('ratio');
    expect(detailed).not.toContain('grind_size');
  });

  it('shows dose and quantity only when they are chosen, as every other value', () => {
    const { short, more } = brewCardFields(() => false, all, form, false);
    expect(short).toEqual([]);
    expect(more).toEqual([]);
  });

  it('shows the ratio only with both dose and quantity on the card', () => {
    const chosen = new Set(['grind_weight', 'brew_time']);
    const { short } = brewCardFields(
      (param) => chosen.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual(['grind_weight', 'brew_time']);
  });

  it('shows the six values a user chose, whatever their place in the card', () => {
    const chosen = new Set([
      'water',
      'vessel',
      'mill_timer',
      'coffee_type',
      'brew_temperature_time',
      'bean_age_by_brew_date',
    ]);
    const { short, more } = brewCardFields(
      (param) => chosen.has(param),
      all,
      form,
      false,
    );
    expect(short).toEqual([
      'mill_timer',
      'water',
      'vessel',
      'coffee_type',
      'bean_age_by_brew_date',
      'brew_temperature_time',
    ]);
    expect(more).toEqual([]);
  });

  it('takes the quantity of an espresso from its beverage and the other from the water', () => {
    const chosen = new Set(['brew_beverage_quantity']);
    expect(
      brewCardFields((param) => chosen.has(param), all, form, true).short,
    ).toEqual(['quantity']);
    expect(
      brewCardFields((param) => chosen.has(param), all, form, false).short,
    ).toEqual(['other_quantity']);
  });

  it('offers a switch for every chosen value, without the water of an espresso', () => {
    expect(brewCardParams(false)).toContain('brew_quantity');
    expect(brewCardParams(false)).toContain('grind_weight');
    expect(brewCardParams(true)).not.toContain('brew_quantity');
    expect(brewCardParams(true)).toContain('brew_beverage_quantity');
    expect(new Set(brewCardParams(false)).size).toBe(
      brewCardParams(false).length,
    );
  });

  it('shows no value of a field that is not in the form, and moves the next one up', () => {
    const { short, more } = brewCardFields(
      all,
      all,
      formWithout('grind_weight', 'rating'),
      false,
    );
    // Without the dose there is no ratio and no yield either.
    expect(short).toEqual([
      'quantity',
      'brew_time',
      'grind_size',
      'brew_temperature',
      'tds',
      'mill',
      'coffee_first_drip_time',
      'coffee_blooming_time',
    ]);
    expect(more).toEqual([
      'other_quantity',
      'bean_weight_in',
      'mill_timer',
      'water',
    ]);
  });

  it('shows the value again once its field is back in the form', () => {
    expect(
      brewCardFields(all, all, formWithout('rating'), false).short,
    ).not.toContain('rating');
    expect(brewCardFields(all, all, form, false).short).toContain('rating');
  });

  it('takes the beverage of an espresso from its field and shows no water amount', () => {
    const espresso = brewCardFields(all, all, form, true);
    expect(espresso.short).toContain('quantity');
    expect([...espresso.short, ...espresso.more]).not.toContain(
      'other_quantity',
    );
    const noBeverage = brewCardFields(
      all,
      all,
      formWithout('brew_beverage_quantity'),
      true,
    );
    expect(noBeverage.short).not.toContain('quantity');
    expect(noBeverage.short).not.toContain('ratio');
    expect(noBeverage.short).not.toContain('ey');
  });

  it('shows the bean age only with the bean in the form', () => {
    const shown = (sets: { manage_parameters: object }) => {
      const { short, more } = brewCardFields(
        (param) => param === 'bean_age_by_brew_date',
        (field) => field === 'bean_age_by_brew_date',
        sets,
        false,
      );
      return [...short, ...more];
    };
    expect(shown(form)).toEqual(['bean_age_by_brew_date']);
    expect(shown(formWithout('bean_type'))).toEqual([]);
  });

  it('reads the fields of an older method that lacks newer switches as not in the form', () => {
    // A method stored before water, vessel and dose in were fields.
    const older = { manage_parameters: { ...formWithout().manage_parameters } };
    for (const key of ['water', 'vessel', 'bean_weight_in']) {
      delete (older.manage_parameters as Record<string, boolean>)[key];
    }
    const { short, more } = brewCardFields(
      (param) => ['water', 'vessel', 'bean_weight_in'].includes(param),
      all,
      older,
      false,
    );
    expect([...short, ...more]).toEqual([]);
  });

  it('shows the note only while it is switched on and in the form', () => {
    expect(brewCardNoteShown(true, form)).toBeTrue();
    expect(brewCardNoteShown(false, form)).toBeFalse();
    expect(brewCardNoteShown(true, formWithout('note'))).toBeFalse();
  });

  it('names every value', () => {
    expect(
      Object.values(BREW_CARD_LABELS).every((key) => key !== ''),
    ).toBeTrue();
  });

  it('names the quantity of an espresso as its beverage and the other as water', () => {
    expect(brewCardLabel('quantity', false)).toBe('BREW_DATA_BREW_QUANTITY');
    expect(brewCardLabel('quantity', true)).toBe(
      'BREW_DATA_BREW_BEVERAGE_QUANTITY',
    );
    expect(brewCardLabel('other_quantity', true)).toBe(
      'BREW_DATA_BREW_QUANTITY',
    );
    expect(brewCardLabel('rating', true)).toBe('BREW_DATA_RATING');
  });

  describe('views', () => {
    /** The card switches of today: the values of standard. */
    const STANDARD = [
      'rating',
      'grind_weight',
      'brew_quantity',
      'brew_time',
      'grind_size',
      'brew_temperature',
      'tds',
    ];
    const sets = (
      changes: Partial<BrewCardSets> = {},
      on: readonly string[] = STANDARD,
    ): BrewCardSets => ({
      ...form,
      visible_list_view_parameters: Object.fromEntries(
        brewCardParams(false).map((param) => [param, on.includes(param)]),
      ),
      ...changes,
    });

    /**
     * Cases of the card switches of before the views: standard shows compact
     * and six values besides, the values out of the form taking no place.
     */
    const TODAY: readonly {
      name: string;
      on: string[];
      empty: BrewCardField[];
      off: string[];
      espresso: boolean;
      shown: { short: BrewCardField[]; more: BrewCardField[] };
    }[] = [
      {
        name: 'seven of a filter brew',
        on: [
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'brew_temperature',
          'tds',
        ],
        empty: [],
        off: [],
        espresso: false,
        shown: {
          short: [
            'rating',
            'grind_weight',
            'quantity',
            'ratio',
            'brew_time',
            'grind_size',
            'brew_temperature',
            'tds',
            'ey',
          ],
          more: [],
        },
      },
      {
        name: 'an espresso with both quantities chosen',
        on: [
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_beverage_quantity',
          'brew_time',
          'tds',
          'mill',
        ],
        empty: [],
        off: [],
        espresso: true,
        shown: {
          short: [
            'rating',
            'grind_weight',
            'quantity',
            'ratio',
            'brew_time',
            'tds',
            'ey',
            'mill',
          ],
          more: [],
        },
      },
      {
        name: 'eleven, two without a value at their places',
        on: [
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'brew_temperature',
          'tds',
          'mill',
          'water',
          'vessel',
          'coffee_type',
        ],
        empty: ['rating', 'tds'],
        off: [],
        espresso: false,
        shown: {
          short: [
            'rating',
            'grind_weight',
            'quantity',
            'ratio',
            'brew_time',
            'grind_size',
            'brew_temperature',
            'tds',
            'ey',
            'mill',
          ],
          more: ['water', 'vessel', 'coffee_type'],
        },
      },
      {
        name: 'fields out of the form',
        on: [
          'rating',
          'grind_weight',
          'brew_quantity',
          'brew_time',
          'grind_size',
          'brew_temperature',
          'tds',
          'mill',
          'water',
        ],
        empty: [],
        off: ['grind_weight', 'mill', 'bean_type'],
        espresso: false,
        shown: {
          short: [
            'rating',
            'quantity',
            'brew_time',
            'grind_size',
            'brew_temperature',
            'tds',
            'water',
          ],
          more: [],
        },
      },
      {
        name: 'the bean age and the other quantity',
        on: [
          'bean_age_by_brew_date',
          'brew_beverage_quantity',
          'tds',
          'brew_temperature_time',
        ],
        empty: [],
        off: [],
        espresso: false,
        shown: {
          short: [
            'tds',
            'ey',
            'other_quantity',
            'bean_age_by_brew_date',
            'brew_temperature_time',
          ],
          more: [],
        },
      },
    ];

    for (const { name, on, empty, off, espresso, shown } of TODAY) {
      it(`shows in standard the chosen values, compact and six besides: ${name}`, () => {
        const has = (field: BrewCardField) => !empty.includes(field);
        const inForm = formWithout(...off);
        expect(
          brewCardFields((param) => on.includes(param), has, inForm, espresso),
        ).toEqual(shown);
        const chosen = sets({ ...inForm, card_view: { detailed: [] } }, on);
        expect(brewLevelFields(chosen, 'standard', has, espresso)).toEqual(
          shown,
        );
      });
    }

    it('shows dose and quantity in compact as delivered, open the rest of standard with the ratio', () => {
      expect(brewLevelFields(sets(), 'compact', all, false)).toEqual({
        short: ['grind_weight', 'quantity'],
        more: [
          'rating',
          'ratio',
          'brew_time',
          'grind_size',
          'brew_temperature',
          'tds',
          'ey',
        ],
      });
      expect(brewLevelFields(sets({}, STANDARD), 'compact', all, true)).toEqual(
        {
          short: ['grind_weight'],
          more: [
            'rating',
            'brew_time',
            'grind_size',
            'brew_temperature',
            'tds',
            'ey',
          ],
        },
      );
    });

    it('reads the compact quantity as the beverage of an espresso, also when the template was changed for filter', () => {
      // Written by the editor of the template, which serves filter.
      const filter = brewCardSource(
        sets({ card_view: { compact: ['grind_weight'] } }),
        false,
      );
      const stored = sets({
        card_view: brewCardPatch(
          setCardLevel(filter, 'brew_quantity', 'compact'),
        ).card_view,
      });
      expect(stored.card_view?.compact).toEqual([
        'grind_weight',
        'brew_quantity',
      ]);
      const espresso = sets({ card_view: stored.card_view }, [
        ...STANDARD,
        'brew_beverage_quantity',
      ]);
      expect(brewLevelFields(espresso, 'compact', all, true).short).toEqual([
        'grind_weight',
        'quantity',
      ]);
      // An espresso writes the quantity back as stored.
      const back = setCardLevel(
        brewCardSource(espresso, true),
        'brew_beverage_quantity',
        'standard',
      );
      expect(brewCardPatch(back, true).card_view?.compact).toEqual([
        'grind_weight',
      ]);
      const own = setCardLevel(
        brewCardSource(
          sets({ card_view: { compact: ['grind_weight'] } }, [
            ...STANDARD,
            'brew_beverage_quantity',
          ]),
          true,
        ),
        'brew_beverage_quantity',
        'compact',
      );
      expect(brewCardPatch(own, true).card_view?.compact).toEqual([
        'grind_weight',
        'brew_quantity',
      ]);
    });

    it('keeps the places of compact for a dose or quantity the brew lacks', () => {
      const lacks = (field: BrewCardField) => field !== 'quantity';
      expect(brewLevelFields(sets(), 'compact', lacks, false).short).toEqual([
        'grind_weight',
        'quantity',
      ]);
    });

    it('leaves compact empty as delivered without dose and quantity on the card', () => {
      const without = sets(
        {},
        STANDARD.filter(
          (param) => param !== 'grind_weight' && param !== 'brew_quantity',
        ),
      );
      expect(brewLevelFields(without, 'compact', all, false).short).toEqual([]);
    });

    it('never shows ratio or yield in compact, even with their values in it', () => {
      const compact = sets({
        card_view: { compact: ['grind_weight', 'brew_quantity'] },
      });
      expect(brewLevelFields(compact, 'compact', all, false).short).toEqual([
        'grind_weight',
        'quantity',
      ]);
    });

    it('opens standard with the values of detailed, as delivered all in the form', () => {
      expect(brewLevelFields(sets(), 'standard', all, false).more).toEqual([
        'mill',
        'coffee_first_drip_time',
        'coffee_blooming_time',
        'other_quantity',
      ]);
      const noMill = sets({
        manage_parameters: formWithout('mill').manage_parameters,
      });
      expect(brewLevelFields(noMill, 'standard', all, false).more).toEqual([
        'coffee_first_drip_time',
        'coffee_blooming_time',
        'other_quantity',
        'bean_weight_in',
      ]);
    });

    it('shows all values in the form in detailed as delivered, and nothing more open', () => {
      const detailed = brewLevelFields(
        sets({ manage_parameters: formWithout('water').manage_parameters }),
        'detailed',
        all,
        false,
      );
      expect(detailed.short.length).toBe(22);
      expect(detailed.short).not.toContain('water');
      expect(detailed.more).toEqual([]);
    });

    it('shows the values in the own order, ratio after the last value it comes from', () => {
      const own = sets({
        card_view: { order: ['brew_time', 'brew_quantity', 'rating'] },
      });
      expect(brewLevelFields(own, 'standard', all, false).short).toEqual([
        'brew_time',
        'quantity',
        'rating',
        'grind_weight',
        'ratio',
        'grind_size',
        'brew_temperature',
        'tds',
        'ey',
      ]);
    });

    it('lists a value out of the form in its group and counts it', () => {
      const source = brewCardSource(
        sets({
          manage_parameters: formWithout('grind_size').manage_parameters,
        }),
        false,
      );
      const [compact, standard] = cardLevelSections(source);
      expect(compact.rows.map((row) => row.key)).toEqual([
        'grind_weight',
        'brew_quantity',
      ]);
      expect(standard.rows).toContain({
        key: 'grind_size',
        inForm: false,
        placed: false,
      });
      // Its five rows; compact has its own room beside the six.
      expect(standard.count).toBe(standard.rows.length);
      expect(standard.count).toBe(5);
      expect(standard.max).toBe(6);
      expect(standard.full).toBeFalse();
    });

    it('needs the bean in the form for the bean age', () => {
      const source = brewCardSource(
        sets({ manage_parameters: formWithout('bean_type').manage_parameters }),
        false,
      );
      const rows = cardLevelSections(source).flatMap((section) => section.rows);
      expect(rows).toContain({
        key: 'bean_age_by_brew_date',
        inForm: false,
        placed: false,
      });
    });

    it('reads a method without card switches as an empty standard', () => {
      const source = brewCardSource(
        { ...form, visible_list_view_parameters: undefined },
        false,
      );
      expect(cardLevelSections(source)[1].count).toBe(0);
    });

    it('shows ratio and yield on an open compact card once all their values show', () => {
      const compact = sets({
        card_view: { compact: ['grind_weight', 'brew_quantity'] },
      });
      // The rating stands in the head and counts not among the four.
      expect(brewLevelFields(compact, 'compact', all, false)).toEqual({
        short: ['grind_weight', 'quantity'],
        more: [
          'rating',
          'ratio',
          'brew_time',
          'grind_size',
          'brew_temperature',
          'tds',
          'ey',
        ],
      });
    });

    it('reads in a filter brew unchanged what an espresso wrote into the template', () => {
      // The brew quantity, a value only the filter brew shows, not chosen.
      const chosen = STANDARD.filter((param) => param !== 'brew_quantity');
      const template = sets({}, chosen);
      const filterBefore = brewLevelFields(template, 'detailed', all, false);
      const off = setCardLevel(brewCardSource(template, true), 'water', 'none');
      expect(off?.view.detailed).toContain('brew_quantity');
      const after = sets({ card_view: off?.view }, chosen);
      expect(brewLevelFields(after, 'detailed', all, false).short).toEqual(
        filterBefore.short.filter((field) => field !== 'water'),
      );
      const moved = moveCardValue(brewCardSource(after, true), 'tds', -1);
      const order = moved?.view.order ?? [];
      expect([...order].sort()).toEqual([...brewCardParams(false)].sort());
      expect(
        brewLevelFields(
          sets({ card_view: moved?.view }, chosen),
          'standard',
          all,
          false,
        ).short,
      ).toEqual([
        'rating',
        'grind_weight',
        'brew_time',
        'grind_size',
        'tds',
        'ey',
        'brew_temperature',
      ]);
    });

    it('stores changes in the sets of the method or the template', () => {
      const source = brewCardSource(sets(), false);
      expect(brewCardPatch(setCardLevel(source, 'water', 'none'))).toEqual({
        card_view: {
          detailed: brewCardParams(false).filter(
            (param) => !STANDARD.includes(param) && param !== 'water',
          ),
        },
      });
      // Standard holds five of its own: room for one of compact.
      expect(brewCardPatch(cardLevelMoveAll(source, 'compact'))).toEqual({
        card_view: { compact: ['brew_quantity'] },
      });
      expect(brewCardPatch(setCardLevel(source, 'tds', 'detailed'))).toEqual({
        visible_list_view_parameters: { tds: false },
      });
      expect(
        brewCardPatch(
          moveCardValue(source, 'brew_time', -1),
        ).card_view?.order?.slice(0, 4),
      ).toEqual(['brew_time', 'grind_weight', 'brew_quantity', 'rating']);
    });
  });

  describe('editor of the views', () => {
    const brewCardSections = (sets: BrewCardSets, espresso: boolean) =>
      cardLevelSections(brewCardSource(sets, espresso));
    const keysOf = (sections: ReturnType<typeof brewCardSections>) =>
      sections.flatMap((section) => section.rows.map((row) => row.key));

    it('lists every value a user chooses, without the water of an espresso', () => {
      const sets: BrewCardSets = {
        ...form,
        visible_list_view_parameters: { rating: true, grind_weight: true },
      };
      const filter = keysOf(brewCardSections(sets, false));
      expect(filter).toContain('brew_quantity');
      expect(filter).toContain('bean_age_by_brew_date');
      expect(keysOf(brewCardSections(sets, true))).not.toContain(
        'brew_quantity',
      );
      expect(
        brewCardSections(sets, false)[0].rows.map((row) => row.key),
      ).toEqual(['grind_weight']);
    });

    it('neither counts nor moves the water of an espresso or a temperature time not listed', () => {
      const sets: BrewCardSets = {
        ...formWithout('brew_temperature_time', 'grind_size'),
        visible_list_view_parameters: {
          rating: true,
          brew_quantity: true,
          brew_temperature_time: true,
          grind_size: true,
        },
      };
      // Rating and the grind size, out of the form but listed.
      expect(brewCardSections(sets, true)[1].count).toBe(2);
      expect(
        cardLevelMoveAll(brewCardSource(sets, true), 'standard')?.standard,
      ).toEqual({ rating: false, grind_size: false });
    });

    it('lists the temperature time only while the form records it', () => {
      const sets = (on: boolean): BrewCardSets => ({
        manage_parameters: { brew_temperature_time: on },
        visible_list_view_parameters: {},
      });
      expect(keysOf(brewCardSections(sets(false), false))).not.toContain(
        'brew_temperature_time',
      );
      expect(keysOf(brewCardSections(sets(true), false))).toContain(
        'brew_temperature_time',
      );
    });

    it('names a value by its switch, the quantities of an espresso swapped', () => {
      expect(brewCardParamLabel('grind_weight', false)).toBe(
        'BREW_CARD_GRIND_WEIGHT',
      );
      expect(brewCardParamLabel('brew_beverage_quantity', true)).toBe(
        brewCardLabel('quantity', true),
      );
      expect(brewCardParamLabel('brew_quantity', true)).toBe(
        brewCardLabel('other_quantity', true),
      );
      expect(brewCardParamLabel('note', false)).toBe('note');
    });
  });

  describe('brew of the preview', () => {
    const brew = (at: number) => ({ config: { unix_timestamp: at } });
    const used = (at: number) =>
      ({
        brews: 1,
        grindWeight: 0,
        quantity: 0,
        beans: new Set(),
        lastBrew: brew(at),
      }) as const;
    const usage = new Map([
      ['v60', used(10)],
      ['chemex', used(30)],
      ['kalita', used(20)],
      ['espresso', used(40)],
    ]);
    const method = (
      uuid: string,
      use_custom_parameters: boolean,
      finished = false,
    ) => ({ config: { uuid }, use_custom_parameters, finished });
    const methods = [
      method('v60', false),
      method('chemex', false, true),
      method('kalita', false),
      method('espresso', true),
    ];

    it('takes the last brew of the method', () => {
      expect(brewCardPreviewBrew('v60', methods, usage)).toEqual(brew(10));
      expect(brewCardPreviewBrew('none', methods, usage)).toBeUndefined();
    });

    it('takes for the template the last brew of the current methods that follow it', () => {
      expect(brewCardPreviewBrew(undefined, methods, usage)).toEqual(brew(20));
      expect(
        brewCardPreviewBrew(undefined, [method('espresso', true)], usage),
      ).toBeUndefined();
    });
  });

  describe('brewWhen', () => {
    const now = moment('2026-12-06T20:00:00');
    const words: Record<string, string> = {
      TODAY: 'Heute',
      YESTERDAY: 'Gestern',
    };
    const t = (key: string) => words[key];
    const at = (text: string) => moment(text).unix();

    it('says today and yesterday by the day, not by 24 hours', () => {
      expect(
        brewWhen(at('2026-12-06T08:14:00'), 'DD.MM.YYYY', t, 'de', now),
      ).toEqual({
        date: 'Heute',
        time: '08:14',
      });
      expect(
        brewWhen(at('2026-12-05T23:59:00'), 'DD.MM.YYYY', t, 'de', now).date,
      ).toBe('Gestern');
    });

    it('writes an older day in the format of the settings', () => {
      expect(
        brewWhen(at('2026-12-04T17:05:00'), 'DD.MM.YYYY', t, 'de', now),
      ).toEqual({ date: '04.12.2026', time: '17:05' });
    });

    it('writes the time with 24 hours in every language', () => {
      const evening = at('2026-12-04T17:05:00');
      expect(brewWhen(evening, 'MM/DD/YYYY', t, 'en', now).time).toBe('17:05');
      expect(brewWhen(evening, 'DD.MM.YYYY', t, 'ko', now).time).toBe('17:05');
      expect(
        brewWhen(at('2026-12-04T08:14:00'), 'MM/DD/YYYY', t, 'en', now).time,
      ).toBe('08:14');
    });
  });
});

describe('brewLevelLabels', () => {
  const chosen = (on: readonly string[]): BrewCardSets => ({
    ...form,
    visible_list_view_parameters: Object.fromEntries(
      [...brewCardParams(false), 'brew_quantity'].map((param) => [
        param,
        on.includes(param),
      ]),
    ),
  });

  it('names the values of a view without the ratio, which takes no place', () => {
    const sets = chosen(['rating', 'grind_weight', 'brew_quantity']);
    expect(brewLevelFields(sets, 'standard', all, false).short).toContain(
      'ratio',
    );
    expect(brewLevelLabels(sets, 'standard', false)).toEqual([
      'BREW_DATA_RATING',
      'BREW_CARD_GRIND_WEIGHT',
      'BREW_DATA_BREW_QUANTITY',
    ]);
    expect(brewLevelLabels(sets, 'compact', false)).toEqual([
      'BREW_CARD_GRIND_WEIGHT',
      'BREW_DATA_BREW_QUANTITY',
    ]);
  });

  it('names the quantity of an espresso as its beverage', () => {
    const sets = chosen(['grind_weight', 'brew_beverage_quantity']);
    expect(brewLevelLabels(sets, 'standard', true)).toEqual([
      'BREW_CARD_GRIND_WEIGHT',
      'BREW_DATA_BREW_BEVERAGE_QUANTITY',
    ]);
  });
});

describe('templateIsEspresso', () => {
  const method = (
    style_type: PREPARATION_STYLE_TYPE,
    values: { use_custom_parameters?: boolean; finished?: boolean } = {},
  ) => ({ style_type, ...values });

  it('serves espresso when every current method that follows it is one', () => {
    expect(
      templateIsEspresso([
        method(PREPARATION_STYLE_TYPE.ESPRESSO),
        method(PREPARATION_STYLE_TYPE.POUR_OVER, {
          use_custom_parameters: true,
        }),
        method(PREPARATION_STYLE_TYPE.POUR_OVER, { finished: true }),
      ]),
    ).toBeTrue();
  });

  it('serves filter as soon as one other method follows it, or none does', () => {
    expect(
      templateIsEspresso([
        method(PREPARATION_STYLE_TYPE.ESPRESSO),
        method(PREPARATION_STYLE_TYPE.POUR_OVER),
      ]),
    ).toBeFalse();
    expect(templateIsEspresso([])).toBeFalse();
  });
});

describe('a card as shipped, as an existing user has it', () => {
  /**
   * The shipped switches: eleven values on the card, TDS and the pressure
   * profile among them though the form does not record them; here the
   * grind setting is off in the form too.
   */
  function shipped(): Preparation {
    const method = new Preparation();
    method.manage_parameters.grind_size = false;
    return method;
  }
  const on = (method: Preparation, espresso: boolean) => {
    const source = brewCardSource(method, espresso);
    return source.keys.filter(
      (key) => source.listed(key) && source.standard(key),
    );
  };

  it('counts in each view exactly the rows it lists, of a lever machine with fields out of the form', () => {
    // A Flair with own fields: brew time, grinder, first drip and the
    // pressure profile out of the form, on the card as shipped.
    const flair = new Preparation();
    flair.type = PREPARATION_TYPES.FLAIR;
    flair.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    flair.use_custom_parameters = true;
    Object.assign(flair.manage_parameters, {
      brew_time: false,
      mill: false,
      coffee_first_drip_time: false,
      pressure_profile: false,
    });
    const source = brewCardSource(flair, true);
    for (const section of cardLevelSections(source)) {
      expect(section.count)
        .withContext(section.group)
        .toBe(section.rows.length);
    }
    const standard = cardLevelSections(source)[1];
    expect(standard.rows.filter((row) => !row.inForm).length).toBe(5);

    const down = cardLevelMoveAll(source, 'standard');
    const after = cardLevelSections(
      brewCardSource(
        {
          ...flair,
          visible_list_view_parameters: {
            ...flair.visible_list_view_parameters,
            ...down?.standard,
          },
        },
        true,
      ),
    );
    expect(after[1].rows).toEqual([]);
    expect(after[1].count).toBe(0);
    for (const section of after) {
      expect(section.count)
        .withContext(section.group)
        .toBe(section.rows.length);
    }
  });

  for (const espresso of [false, true]) {
    describe(espresso ? 'of an espresso' : 'of a filter brew', () => {
      it('lets every value on the card go off it, also one out of the form', () => {
        const method = shipped();
        const source = brewCardSource(method, espresso);
        expect(on(method, espresso)).toContain('tds');
        expect(on(method, espresso)).toContain('grind_size');
        for (const key of on(method, espresso)) {
          expect(setCardLevel(source, key, 'detailed')).toBeDefined();
          expect(setCardLevel(source, key, 'none')).toBeDefined();
        }
        // The field list never locks a switch that is on.
        for (const row of brewFieldRows(method, espresso, NOTHING_TAKEN)) {
          if (row.card?.on) {
            expect(row.card.locked).withContext(row.key).toBeFalse();
          }
        }
      });

      it('changes nothing stored when read', () => {
        const method = shipped();
        const before = JSON.stringify(method);
        const source = brewCardSource(method, espresso);
        cardLevelSections(source);
        cardLevelKeys(source, 'standard', source.inForm);
        brewFieldRows(method, espresso, NOTHING_TAKEN);
        expect(JSON.stringify(method)).toBe(before);
      });

      it('shows every value in the form it has on the card, over the limit too', () => {
        const method = shipped();
        const source = brewCardSource(method, espresso);
        const shown = on(method, espresso).filter(source.inForm);
        expect(cardLevelSections(source)[1].count).toBeGreaterThan(6);
        const { short, more } = cardLevelKeys(
          source,
          'standard',
          source.inForm,
        );
        // Closed the two of compact and six besides, open the rest of them first.
        const closed = 8;
        expect(short).toEqual(shown.slice(0, closed));
        expect(more.slice(0, Math.max(shown.length - closed, 0))).toEqual(
          shown.slice(closed),
        );
      });

      it('stops only adding to a view over its limit', () => {
        const method = shipped();
        const source = brewCardSource(method, espresso);
        const [compact, standard] = cardLevelSections(source);
        const detailed = cardLevelSections(source)[2].rows[0].key;
        expect(setCardLevel(source, detailed, 'standard')).toBeUndefined();
        expect(
          setCardLevel(source, compact.rows[0].key, 'standard'),
        ).toBeUndefined();
        // Out of the full view and within it, a value still moves.
        expect(
          setCardLevel(source, standard.rows[0].key, 'detailed'),
        ).toBeDefined();
        expect(moveCardValue(source, standard.rows[1].key, -1)).toBeDefined();
        // "All one level down" and its "Undo" bring every value back.
        const moved = cardLevelMovedAll(source, 'standard');
        expect(moved).toEqual(standard.rows.map((row) => row.key));
        const down = cardLevelMoveAll(source, 'standard');
        const after = brewCardSource(
          {
            ...method,
            visible_list_view_parameters: {
              ...method.visible_list_view_parameters,
              ...down?.standard,
            },
          },
          espresso,
        );
        const back = cardLevelsBack(after, source, moved);
        expect(back?.standard).toEqual(
          Object.fromEntries(moved.map((key) => [key, true])),
        );
        const groups = cardGroups(source);
        expect(moved.every((key) => groups.get(key) === 'standard')).toBeTrue();
      });
    });
  }
});

import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import { DRAFT_FIELDS, DraftField, EMPTY_VALUES } from '../brew-draft';
import { draftFrom, DraftPreparation, DraftStart } from '../brew-draft-rules';
import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  DEFAULT_BREW_FIELD_ORDER,
  movedBrewFields,
  newInstallBrewOrder,
  writtenBrewOrder,
} from '../brew-field-order-rules';
import { brewFieldRows } from '../brew-field-rows-rules';
import {
  CardFacts,
  cardsOf,
  fieldGroups,
  FieldMethod,
  fieldsAt,
  FieldSettings,
  shownFields,
} from '../brew-field-rules';
import {
  BREW_FIELDS,
  BrewCard,
  BrewFieldKey,
  FieldPlace,
} from '../brew-fields';
import { prefillIndex } from '../brew-prefill-index';
import { takeOver } from '../brew-takeover-rules';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** Switches and order of the fields, all switched on but `off`; nobody has sorted them. */
function fields(
  off: readonly BrewOrderField[] = [],
  order: readonly BrewOrderField[] = DEFAULT_BREW_FIELD_ORDER,
) {
  return {
    manage_parameters: Object.fromEntries(
      BREW_ORDER_FIELDS.map((field) => [field, !off.includes(field)]),
    ) as unknown as IManageBrewParameter,
    brew_order: writtenBrewOrder(order),
  };
}

/** A method that follows the settings, or one with fields of its own. */
function method(
  style_type: PREPARATION_STYLE_TYPE,
  own?: FieldSettings,
): FieldMethod {
  return {
    ...(own ?? fields(BREW_ORDER_FIELDS)),
    style_type,
    use_custom_parameters: own !== undefined,
  };
}

describe('shownFields', () => {
  const ALL_OFF = fields(BREW_ORDER_FIELDS);

  it('has bean and method with everything switched off, as no brew is without them', () => {
    expect(shownFields(ALL_OFF, method(ESPRESSO))).toEqual([
      'bean_type',
      'method_of_preparation',
    ]);
    // An older version could switch them off, too.
    expect(shownFields(fields(), method(ESPRESSO, ALL_OFF))).toEqual([
      'bean_type',
      'method_of_preparation',
    ]);
  });

  it('has the water of every brew but an espresso, whatever is switched on', () => {
    for (const own of [undefined, fields()]) {
      expect(shownFields(fields(), method(ESPRESSO, own))).not.toContain(
        'brew_quantity',
      );
      expect(shownFields(fields(), method(POUR_OVER, own))).toContain(
        'brew_quantity',
      );
    }
  });

  it('has the first drip of an espresso, and of a filter only with fields of its own', () => {
    const drip = ['coffee_first_drip_time', 'calculated_coffee_brew_time'];
    const drips = (of: FieldMethod) =>
      shownFields(fields(), of).filter((key) => drip.includes(key)).length;

    expect(drips(method(ESPRESSO))).toBe(2);
    expect(drips(method(POUR_OVER))).toBe(0);
    expect(drips(method(POUR_OVER, fields()))).toBe(2);
  });

  it('has speed and timer where the grinder has them, and while none is chosen', () => {
    const shown = (mill?: { timer: boolean; speed: boolean }) =>
      shownFields(
        fields(),
        method(ESPRESSO),
        mill && {
          has_timer: mill.timer,
          has_adjustable_speed: mill.speed,
        },
      ).filter((key) => key === 'mill_speed' || key === 'mill_timer');

    expect(shown()).toEqual(['mill_speed', 'mill_timer']);
    expect(shown({ timer: true, speed: false })).toEqual(['mill_timer']);
    expect(shown({ timer: false, speed: true })).toEqual(['mill_speed']);
    expect(shown({ timer: false, speed: false })).toEqual([]);
  });

  it('has the bean feed only where the grinder says that it can be set', () => {
    const shown = (mill?: { has_adjustable_feed?: boolean }) =>
      shownFields(
        fields(),
        method(ESPRESSO),
        mill && { has_timer: true, has_adjustable_speed: true, ...mill },
      ).includes('mill_feed');

    expect(shown({ has_adjustable_feed: true })).toBeTrue();
    expect(shown({ has_adjustable_feed: false })).toBeFalse();
    expect(shown({})).toBeFalse();
    expect(shown()).toBeFalse();
  });

  it('works out only what the fields of the brew allow', () => {
    const computed = (
      style: PREPARATION_STYLE_TYPE,
      ...off: BrewOrderField[]
    ) =>
      shownFields(fields(off), method(style)).filter(
        (key) => BREW_FIELDS[key].kind === 'computed',
      );
    const [YIELD, RATIO, LITER, TIME] = [
      'calculated_extraction_yield',
      'brew_ratio',
      'grams_per_liter',
      'calculated_coffee_brew_time',
    ] as const;

    expect(computed(ESPRESSO)).toEqual([RATIO, TIME, LITER, YIELD]);
    expect(computed(ESPRESSO, 'brew_time')).toEqual([RATIO, LITER, YIELD]);
    expect(computed(ESPRESSO, 'tds')).toEqual([RATIO, TIME, LITER]);
    expect(computed(ESPRESSO, 'grind_weight')).toEqual([TIME]);
    expect(computed(ESPRESSO, 'brew_beverage_quantity')).toEqual([TIME]);

    expect(computed(POUR_OVER)).toEqual([RATIO, LITER, YIELD]);
    expect(computed(POUR_OVER, 'brew_quantity')).toEqual([RATIO, YIELD]);
    expect(computed(POUR_OVER, 'brew_beverage_quantity')).toEqual([
      RATIO,
      LITER,
    ]);
    expect(
      computed(POUR_OVER, 'brew_quantity', 'brew_beverage_quantity'),
    ).toEqual([]);
  });

  it('goes by the order of the settings, or of a method with fields of its own', () => {
    const settings = fields([], ['tds', 'note', 'bean_type']);
    const own = fields([], ['rating', 'brew_time']);

    expect(shownFields(settings, method(POUR_OVER)).slice(0, 4)).toEqual([
      'tds',
      'calculated_extraction_yield',
      'note',
      'bean_type',
    ]);
    expect(shownFields(settings, method(POUR_OVER, own)).slice(0, 3)).toEqual([
      'rating',
      'brew_time',
      'calculated_coffee_brew_time',
    ]);
  });

  it('goes by the list as long as nobody has sorted the fields', () => {
    const AS_DRAWN: readonly BrewFieldKey[] = [
      'bean_type',
      'method_of_preparation',
      'mill',
      'grind_size',
      'grind_weight',
      'target_weight',
      'brew_temperature',
      'pressure_profile',
      'bean_weight_in',
      'mill_speed',
      'mill_timer',
      'water',
      'method_of_preparation_tool',
      'vessel',
      'brew_beverage_quantity',
      'brew_time',
      'brew_ratio',
      'coffee_first_drip_time',
      'calculated_coffee_brew_time',
      'grams_per_liter',
      'coffee_blooming_time',
      'tds',
      'calculated_extraction_yield',
      'brew_temperature_time',
      'rating',
      'note',
      'coffee_type',
      'coffee_concentration',
      'attachments',
      'set_custom_brew_time',
    ];
    // What 8.x has stored by itself, and what a new installation begins with.
    for (const brew_order of [
      new OrderBrewParameter(),
      newInstallBrewOrder(),
    ]) {
      const unsorted = { ...fields(), brew_order };

      expect(shownFields(unsorted, method(ESPRESSO))).toEqual([...AS_DRAWN]);
      expect(shownFields(fields(), method(ESPRESSO, unsorted))).toEqual([
        ...AS_DRAWN,
      ]);
    }
  });

  it('goes by the whole order of the user once somebody has moved a field', () => {
    const moved = movedBrewFields(DEFAULT_BREW_FIELD_ORDER, 0, 1);

    expect(
      shownFields(fields([], moved), method(ESPRESSO)).filter(
        (key) => BREW_FIELDS[key].kind !== 'computed',
      ),
    ).toEqual(
      // No grinder is chosen that has a bean feed.
      moved.filter((key) => key !== 'brew_quantity' && key !== 'mill_feed'),
    );
  });

  it('goes by the settings for a method that was deleted', () => {
    expect(shownFields(fields(['tds']), undefined)).toEqual(
      shownFields(fields(['tds']), method(POUR_OVER)),
    );
  });
});

describe('where the fields of a brew stand', () => {
  const BEFORE: CardFacts = {
    done: false,
    stored: false,
    severalBeans: false,
    grindInWords: false,
    firstRecipe: false,
    leadsToAmount: true,
    timeSet: false,
    filled: new Set(),
    hasValue: () => false,
  };
  const DONE: CardFacts = { ...BEFORE, done: true, filled: new Set(['graph']) };
  const FILTER = shownFields(fields(), method(POUR_OVER));
  const SHOT = shownFields(fields(), method(ESPRESSO));

  /** Every place that has a field, with its fields. */
  function places(
    shown: readonly BrewFieldKey[],
    facts: CardFacts,
  ): Partial<Record<FieldPlace, BrewFieldKey[]>> {
    const inCards = cardsOf(shown, facts).map(
      ({ card, fields: inCard }): [FieldPlace, BrewFieldKey[]] => [
        card,
        [...inCard],
      ],
    );
    const inHead = (['plate', 'menu', 'title'] as const).map(
      (place): [FieldPlace, BrewFieldKey[]] => [
        place,
        fieldsAt(place, shown, facts),
      ],
    );
    return Object.fromEntries(
      [...inHead, ...inCards].filter(([, keys]) => keys.length > 0),
    );
  }

  const EQUIPMENT: BrewFieldKey[] = [
    'water',
    'method_of_preparation_tool',
    'vessel',
  ];
  const GRINDING: BrewFieldKey[] = [
    'bean_weight_in',
    'mill_speed',
    'mill_timer',
  ];
  const RATING: BrewFieldKey[] = [
    'rating',
    'note',
    'coffee_type',
    'coffee_concentration',
    'attachments',
  ];

  it('is fixed for a filter before and after its shot', () => {
    expect(places(FILTER, BEFORE)).toEqual({
      plate: [
        'bean_type',
        'method_of_preparation',
        'mill',
        'grind_size',
        'grind_weight',
        'brew_quantity',
        'target_weight',
        'brew_temperature',
        'brew_ratio',
      ],
      menu: ['set_custom_brew_time'],
      brewing: ['pressure_profile'],
      grinding: GRINDING,
      equipment: EQUIPMENT,
      result: [
        'brew_beverage_quantity',
        'brew_time',
        'coffee_blooming_time',
        'tds',
        'brew_temperature_time',
      ],
      rating: RATING,
    });
    expect(places(FILTER, DONE)).toEqual({
      plate: [
        'bean_type',
        'grind_weight',
        'brew_quantity',
        'brew_time',
        'brew_ratio',
      ],
      title: ['set_custom_brew_time'],
      rating: RATING,
      graph: [
        'brew_beverage_quantity',
        'grams_per_liter',
        'coffee_blooming_time',
        'tds',
        'calculated_extraction_yield',
        'brew_temperature_time',
      ],
      recipe: [
        'method_of_preparation',
        'mill',
        'grind_size',
        'target_weight',
        'brew_temperature',
      ],
      brewing: ['pressure_profile'],
      grinding: GRINDING,
      equipment: EQUIPMENT,
    });
  });

  it('is the result for what is to come of an espresso, with an empty box for its ratio', () => {
    expect(places(SHOT, BEFORE).result).toEqual([
      'brew_beverage_quantity',
      'brew_time',
      'brew_ratio',
      'coffee_first_drip_time',
      'coffee_blooming_time',
      'tds',
      'brew_temperature_time',
    ]);
  });

  it('is there for any other value that is worked out once there is one, and after the shot', () => {
    const OTHERS = [
      'calculated_coffee_brew_time',
      'grams_per_liter',
      'calculated_extraction_yield',
    ] as const;
    const inResult = (facts: CardFacts, card: BrewCard) =>
      OTHERS.filter((key) => places(SHOT, facts)[card].includes(key));

    expect(inResult(BEFORE, 'result')).toEqual([]);
    for (const worked of OTHERS) {
      const facts = {
        ...BEFORE,
        hasValue: (key: BrewFieldKey) => key === worked,
      };

      expect(inResult(facts, 'result')).toEqual([worked]);
    }
    expect(inResult(DONE, 'graph')).toEqual([...OTHERS]);
    expect(inResult({ ...DONE, filled: new Set() }, 'result')).toEqual([
      ...OTHERS,
    ]);
  });

  it('is the plate for the beverage of an espresso once its shot is over', () => {
    expect(places(SHOT, DONE).plate).toEqual([
      'bean_type',
      'grind_weight',
      'brew_beverage_quantity',
      'brew_time',
      'brew_ratio',
    ]);
    expect(places(SHOT, DONE).graph).toContain('coffee_first_drip_time');
  });

  it('is the plate for the beverage of a filter as well where its water is not asked for', () => {
    const shown = shownFields(fields(['brew_quantity']), method(POUR_OVER));

    expect(places(shown, DONE).plate).toContain('brew_beverage_quantity');
    expect(places(shown, DONE).graph).not.toContain('brew_beverage_quantity');
  });

  it('is the card of the beans for the weights of several, with their sum on the plate', () => {
    for (const facts of [BEFORE, DONE]) {
      const { plate, beans, grinding } = places(SHOT, {
        ...facts,
        severalBeans: true,
      });

      expect(beans).toEqual(['grind_weight', 'bean_weight_in']);
      expect(plate).toContain('grind_weight');
      expect(grinding).toEqual(['mill_speed', 'mill_timer']);
    }
  });

  it('is a card of its own for a grind size in words, until the shot is over', () => {
    const inWords = { grindInWords: true };

    expect(places(SHOT, { ...BEFORE, ...inWords }).grindInWords).toEqual([
      'grind_size',
    ]);
    expect(places(SHOT, { ...DONE, ...inWords }).grindInWords).toBeUndefined();
    expect(places(SHOT, { ...DONE, ...inWords }).recipe).toContain(
      'grind_size',
    );
  });

  it('is a card for what the plate has no room for beside the boxes of a first recipe', () => {
    const first = places(FILTER, {
      ...BEFORE,
      firstRecipe: true,
      grindInWords: true,
    });

    expect(first.recipe).toEqual(['brew_temperature', 'brew_ratio']);
    expect(first.grindInWords).toBeUndefined();
    expect(first.plate).toEqual([
      'bean_type',
      'method_of_preparation',
      'mill',
      'grind_size',
      'grind_weight',
      'brew_quantity',
      'target_weight',
    ]);
  });

  describe('of the ratio', () => {
    /** Where it stands, with the fields that are switched off. */
    const placesOfRatio = (
      style: PREPARATION_STYLE_TYPE,
      facts: Partial<CardFacts>,
      ...off: BrewOrderField[]
    ) =>
      Object.entries(
        places(shownFields(fields(off), method(style)), {
          ...BEFORE,
          ...facts,
        }),
      )
        .filter(([, keys]) => keys.includes('brew_ratio'))
        .map(([place]) => place);

    it('is the plate for the one the brew leads to, and the result for what has come of it', () => {
      expect(placesOfRatio(ESPRESSO, {})).toEqual(['plate', 'result']);
      // What was poured is what the recipe asks for.
      expect(placesOfRatio(POUR_OVER, {})).toEqual(['plate']);
      expect(placesOfRatio(POUR_OVER, {}, 'brew_quantity')).toEqual([
        'plate',
        'result',
      ]);
    });

    it('is the result alone where nothing on the plate is led to', () => {
      const leadsToAmount = false;

      for (const firstRecipe of [false, true]) {
        const facts = { leadsToAmount, firstRecipe };

        expect(placesOfRatio(ESPRESSO, facts)).toEqual(['result']);
        expect(placesOfRatio(POUR_OVER, facts, 'brew_quantity')).toEqual([
          'result',
        ]);
      }
    });

    it('is the recipe while the plate asks for the first one', () => {
      expect(placesOfRatio(POUR_OVER, { firstRecipe: true })).toEqual([
        'recipe',
      ]);
      expect(placesOfRatio(ESPRESSO, { firstRecipe: true })).toEqual([
        'recipe',
        'result',
      ]);
    });

    it('is the plate alone once the shot is over', () => {
      for (const style of [ESPRESSO, POUR_OVER]) {
        for (const leadsToAmount of [true, false]) {
          const facts = { done: true, leadsToAmount, firstRecipe: true };

          expect(placesOfRatio(style, facts)).toEqual(['plate']);
        }
      }
    });
  });

  it('is the result for a time of day once somebody has set one', () => {
    const facts = { ...BEFORE, timeSet: true };

    expect(places(SHOT, facts).result).toContain('set_custom_brew_time');
    expect(places(SHOT, facts).menu).toBeUndefined();
    expect(places(SHOT, { ...DONE, timeSet: true }).title).toEqual([
      'set_custom_brew_time',
    ]);
  });

  it('is one for each field, whatever the brew is like, but for a dose and a ratio that mean two things', () => {
    const FLAGS = [
      'done',
      'stored',
      'severalBeans',
      'grindInWords',
      'firstRecipe',
      'leadsToAmount',
      'timeSet',
    ] as const;
    const COMES_WITH_A_VALUE: readonly BrewFieldKey[] = [
      'calculated_coffee_brew_time',
      'grams_per_liter',
      'calculated_extraction_yield',
    ];
    for (let bits = 0; bits < 2 ** (FLAGS.length + 2); bits++) {
      const isOn = (at: number) => !!(bits & (1 << at));
      const hasValue = isOn(FLAGS.length);
      const facts: CardFacts = {
        ...BEFORE,
        ...Object.fromEntries(FLAGS.map((flag, at) => [flag, isOn(at)])),
        filled: new Set<BrewCard>(isOn(FLAGS.length + 1) ? ['graph'] : []),
        hasValue: () => hasValue,
      };
      for (const shown of [FILTER, SHOT]) {
        const all = Object.values(places(shown, facts)).flat();
        const timesOf = (key: BrewFieldKey) => {
          if (!facts.done && !hasValue && COMES_WITH_A_VALUE.includes(key)) {
            return 0;
          }
          const isTwice =
            (key === 'grind_weight' && facts.severalBeans) ||
            (key === 'brew_ratio' &&
              shown === SHOT &&
              !facts.done &&
              facts.leadsToAmount);
          return isTwice ? 2 : 1;
        };

        expect(
          shown.map((key) => [key, all.filter((one) => one === key).length]),
        )
          .withContext(JSON.stringify(facts))
          .toEqual(shown.map((key) => [key, timesOf(key)]));
      }
    }
  });
});

describe('cardsOf', () => {
  const NOTHING: CardFacts = {
    done: false,
    stored: false,
    severalBeans: false,
    grindInWords: false,
    firstRecipe: false,
    leadsToAmount: true,
    timeSet: false,
    filled: new Set(),
    hasValue: () => false,
  };
  const EVERYTHING = shownFields(fields(), method(ESPRESSO));
  const FILLED = new Set<BrewCard>([
    'changed',
    'offer',
    'brewing',
    'measuring',
    'graph',
    'adjust',
  ]);
  const cards = (facts: Partial<CardFacts>, shown = EVERYTHING) =>
    cardsOf(shown, { ...NOTHING, ...facts }).map(({ card }) => card);

  it('stand in one order until the shot is over and in another one then', () => {
    const facts = { filled: FILLED, severalBeans: true, grindInWords: true };

    expect(cards(facts)).toEqual([
      'changed',
      'offer',
      'grindInWords',
      'beans',
      'brewing',
      'measuring',
      'grinding',
      'equipment',
      'result',
      'rating',
      'adjust',
    ]);
    expect(cards({ ...facts, done: true })).toEqual([
      'changed',
      'rating',
      'graph',
      'recipe',
      'beans',
      'brewing',
      'measuring',
      'grinding',
      'equipment',
      'adjust',
    ]);
    expect(cards({ filled: FILLED, firstRecipe: true }).slice(0, 4)).toEqual([
      'changed',
      'offer',
      'recipe',
      'brewing',
    ]);
  });

  it('are only there with something in them', () => {
    const bare = shownFields(fields(BREW_ORDER_FIELDS), method(ESPRESSO));

    expect(cards({}, bare)).toEqual([]);
    expect(cards({ done: true }, bare)).toEqual(['recipe']);
    // The line of a machine stands in its card also without a field.
    expect(cards({ filled: new Set<BrewCard>(['brewing']) }, bare)).toEqual([
      'brewing',
    ]);
    expect(cards({ severalBeans: true }, bare)).toEqual(['beans']);
  });

  it('are only there with a value where they have nothing but one that is worked out', () => {
    const others = BREW_ORDER_FIELDS.filter(
      (key) => key !== 'grind_weight' && key !== 'brew_quantity',
    );
    const recipe = shownFields(fields(others), method(POUR_OVER));

    expect(cards({}, recipe)).toEqual([]);
    expect(cards({ hasValue: () => true }, recipe)).toEqual(['result']);
  });

  it('call the results by that name where the shot has left no curve', () => {
    const without = cards({ done: true });

    expect(without.slice(0, 2)).toEqual(['rating', 'result']);
    expect(without).not.toContain('graph');
  });

  it('have nothing of the devices in a stored brew', () => {
    const facts = { done: true, filled: FILLED };

    expect(cards(facts)).toContain('measuring');
    expect(cards({ ...facts, stored: true })).not.toContain('measuring');
  });

  it('keep the order of the user inside each card', () => {
    const shown = shownFields(
      fields(
        [],
        ['note', 'vessel', 'tds', 'mill_speed', 'rating', 'water', 'brew_time'],
      ),
      method(ESPRESSO),
    );
    const inCard = (card: BrewCard, done: boolean) =>
      cardsOf(shown, { ...NOTHING, done, hasValue: () => true }).find(
        (each) => each.card === card,
      ).fields;

    expect(inCard('equipment', false)).toEqual([
      'vessel',
      'water',
      'method_of_preparation_tool',
    ]);
    expect(inCard('grinding', true)[0]).toBe('mill_speed');
    expect(inCard('rating', false).slice(0, 2)).toEqual(['note', 'rating']);
    expect(inCard('result', false).slice(0, 4)).toEqual([
      'tds',
      'calculated_extraction_yield',
      'brew_time',
      'calculated_coffee_brew_time',
    ]);
  });
});

describe('fieldGroups', () => {
  const sets = (settings: ReturnType<typeof fields>) => ({
    ...settings,
    default_last_coffee_parameters: {},
    visible_list_view_parameters: {},
    repeat_coffee_parameters: {},
  });
  function groups(
    of: FieldMethod,
    settings = fields(),
    mill?: { has_timer: boolean; has_adjustable_speed: boolean },
  ) {
    const own = of.use_custom_parameters ? of : settings;
    return fieldGroups(
      brewFieldRows(
        sets(own as typeof settings),
        of.style_type === ESPRESSO,
        takeOver(undefined, new Settings()),
      ),
      shownFields(settings, of, mill),
      own.brew_order,
    );
  }
  const headings = (...of: Parameters<typeof groups>) =>
    groups(...of).map(({ card, rows }) => [card, rows.map(({ key }) => key)]);

  it('have the headings of the form, with the fields as they follow each other there', () => {
    expect(headings(method(POUR_OVER))).toEqual([
      [
        'grinding',
        [
          'mill',
          'grind_size',
          'grind_weight',
          'bean_weight_in',
          'mill_speed',
          'mill_timer',
        ],
      ],
      ['brewing', ['brew_quantity', 'brew_temperature', 'pressure_profile']],
      ['equipment', ['water', 'method_of_preparation_tool', 'vessel']],
      [
        'measuring',
        [
          'brew_time',
          'coffee_first_drip_time',
          'coffee_blooming_time',
          'brew_temperature_time',
        ],
      ],
      ['result', ['brew_beverage_quantity', 'tds']],
      [
        'rating',
        [
          'rating',
          'note',
          'coffee_type',
          'coffee_concentration',
          'attachments',
          'set_custom_brew_time',
        ],
      ],
    ]);
  });

  it('go by the order of the user, or of a method with fields of its own', () => {
    const sorted = fields([], ['vessel', 'tds', 'water', 'mill_timer', 'mill']);

    for (const [of, settings] of [
      [method(POUR_OVER), sorted],
      [method(POUR_OVER, sorted), fields()],
    ] as const) {
      const rows = new Map(
        headings(of, settings) as [BrewCard, BrewFieldKey[]][],
      );

      expect(rows.get('equipment')).toEqual([
        'vessel',
        'water',
        'method_of_preparation_tool',
      ]);
      expect(rows.get('grinding').slice(0, 2)).toEqual(['mill_timer', 'mill']);
      expect(rows.get('result')).toEqual(['tds', 'brew_beverage_quantity']);
    }
  });

  it('leave out what cannot be switched: bean, method and the water of an espresso', () => {
    const keys = groups(method(ESPRESSO)).flatMap(({ rows }) =>
      rows.map(({ key }) => key),
    );

    for (const key of [
      'bean_type',
      'method_of_preparation',
      'brew_quantity',
    ] as const) {
      expect(keys).not.toContain(key);
    }
  });

  it('say what the form has, not only what is switched on', () => {
    const inForm = (...of: Parameters<typeof groups>) =>
      groups(...of)
        .flatMap(({ rows }) => rows)
        .filter((row) => row.inForm)
        .map(({ key }) => key);

    expect(inForm(method(POUR_OVER))).not.toContain('coffee_first_drip_time');
    expect(inForm(method(POUR_OVER, fields()))).toContain(
      'coffee_first_drip_time',
    );
    expect(
      inForm(method(ESPRESSO), fields(), {
        has_timer: false,
        has_adjustable_speed: true,
      }),
    ).not.toContain('mill_timer');
    expect(inForm(method(ESPRESSO), fields(['tds']))).not.toContain('tds');
  });
});

describe('a brew that starts from an earlier one', () => {
  /** An earlier brew with a value in every field that a brew can hide. */
  const EARLIER = {
    config: { uuid: 'earlier', unix_timestamp: 10 },
    bean: 'kenya',
    method_of_preparation: 'v60',
    mill: 'plain',
    grind_size: '24',
    grind_weight: 15,
    mill_speed: 900,
    mill_timer: 12,
    brew_quantity: 250,
    coffee_first_drip_time: 7,
  };
  const SETTINGS = {
    ...fields(),
    default_last_coffee_parameters: Object.fromEntries(
      DRAFT_FIELDS.map((field) => [field, true]),
    ),
    repeat_coffee_parameters: {},
  } as unknown as DraftStart['settings'] & ReturnType<typeof fields>;
  const METHODS = {
    v60: method(POUR_OVER),
    espresso: method(ESPRESSO),
    chemex: method(POUR_OVER, fields()),
  };
  const preparationOf = (uuid: string) =>
    ({
      ...SETTINGS,
      ...METHODS[uuid as keyof typeof METHODS],
      tools: [],
    }) as unknown as DraftPreparation;
  const MILLS = {
    plain: { has_timer: false, has_adjustable_speed: false },
    df64: { has_timer: false, has_adjustable_speed: true },
  };

  /** A brew with `uuid` as its method, which the earlier one does not bring along. */
  function started(
    uuid: keyof typeof METHODS,
    earlier: object = EARLIER,
    more: Partial<DraftStart> = {},
  ) {
    return draftFrom(earlier, {
      entry: 'new',
      values: { ...EMPTY_VALUES, method_of_preparation: uuid },
      preparation: preparationOf(uuid),
      settings: {
        ...SETTINGS,
        default_last_coffee_parameters: {
          ...SETTINGS.default_last_coffee_parameters,
          method_of_preparation: false,
        },
      },
      index: () => prefillIndex([earlier]),
      milliseconds: true,
      openBean: () => true,
      openPreparation: preparationOf,
      openMill: (mill) =>
        mill ? { config: { uuid: mill, unix_timestamp: 1 } } : undefined,
      shows: (field, { method_of_preparation, mill }) =>
        shownFields(
          SETTINGS,
          METHODS[method_of_preparation as keyof typeof METHODS],
          MILLS[mill as keyof typeof MILLS],
        ).includes(field),
      ...more,
    });
  }

  it('takes no water into an espresso, neither from a filter nor from an espresso that has one', () => {
    const espresso = { ...EARLIER, method_of_preparation: 'espresso' };

    for (const earlier of [EARLIER, espresso]) {
      const { values, origins } = started('espresso', earlier);

      expect(values.brew_quantity).toBe(0);
      expect(origins.brew_quantity).toBeUndefined();
      expect(values.coffee_first_drip_time).toBe(7);
      expect(values.grind_weight).toBe(15);
    }
  });

  it('takes no first drip into a filter that follows the settings', () => {
    expect(started('v60').values.coffee_first_drip_time).toBe(0);
    expect(started('v60').values.brew_quantity).toBe(250);
    expect(started('chemex').values.coffee_first_drip_time).toBe(7);
  });

  it('goes by the grinder and the method that it gets', () => {
    const onDf64 = { ...EARLIER, mill: 'df64' };

    expect(started('v60').values.mill_speed).toBe(0);
    expect(started('v60', onDf64).values.mill_speed).toBe(900);
    expect(started('v60', onDf64).values.mill_timer).toBe(0);
    // Here the earlier brew brings its method along.
    expect(
      started(
        'espresso',
        { ...EARLIER, method_of_preparation: 'chemex' },
        { settings: SETTINGS },
      ).values,
    ).toEqual(
      jasmine.objectContaining({
        method_of_preparation: 'chemex',
        brew_quantity: 250,
        coffee_first_drip_time: 7,
      }),
    );
  });

  it('takes a hidden grinder along where the grinder always comes', () => {
    const { values } = started('v60', EARLIER, {
      always: new Set<DraftField>(['mill']),
      shows: (field) => field !== 'mill',
    });

    expect(values.mill).toBe('plain');
  });

  it('takes all that is switched on where nobody says what is shown', () => {
    const { values } = started('espresso', EARLIER, { shows: undefined });

    expect([values.brew_quantity, values.mill_timer]).toEqual([250, 12]);
  });
});

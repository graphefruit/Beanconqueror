import { Bean } from '../../../classes/bean/bean';
import { BeanListViewParameter } from '../../../classes/parameter/beanListViewParameter';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  bagFrozenDate,
  beanCardValue,
  beanLevelKeys,
  beanLevelLabels,
  beanRemaining,
  beanSubline,
  beanTraits,
  costText,
  portionLines,
  RemainingLevel,
  remainingText,
  SELF_ROASTED_KEY,
  THAWED_KEY,
} from '../bean-card-rules';
import { BEAN_CARD_KEYS, BeanCardKey } from '../bean-field-rows-rules';

const BOTH = new Set<BeanCardKey>(['roaster', 'country']);

function origin(changes: Partial<IBeanInformation> = {}): IBeanInformation {
  return {
    country: '',
    region: '',
    farm: '',
    farmer: '',
    elevation: '',
    harvest_time: '',
    variety: '',
    processing: '',
    certification: '',
    percentage: 0,
    purchasing_price: 0,
    fob_price: 0,
    ...changes,
  };
}

describe('bean-card-rules', () => {
  describe('beanRemaining', () => {
    const cases: [string, number, number, RemainingLevel | undefined][] = [
      ['full bag', 250, 0, 4],
      ['just used', 250, 1, 4],
      ['three quarters', 250, 62.5, 3],
      ['a little over half', 250, 120, 3],
      ['half', 250, 125, 2],
      ['a quarter', 250, 187.5, 1],
      ['a rest of a gram', 250, 249, 1],
      ['empty', 250, 250, 0],
      ['used more than the bag', 250, 300, 0],
      ['without a weight', 0, 40, undefined],
      ['with a weight that is no number', Number.NaN, 0, undefined],
    ];
    for (const [name, weight, grams, level] of cases) {
      it(`gives the bar of a ${name} ${level ?? 'unknown'}`, () => {
        expect(
          beanRemaining({ weight }, { brews: grams > 0 ? 2 : 0, grams }).level,
        ).toBe(level);
      });
    }

    it('counts the brews the rest is enough for by the mean dose', () => {
      // 36 g in two brews: 18 g each; 214 g left are 11 brews.
      expect(beanRemaining({ weight: 250 }, { brews: 2, grams: 36 })).toEqual({
        level: 4,
        grams: 214,
        brews: 11,
      });
    });

    it('counts no brews without a brew or without a dose', () => {
      expect(beanRemaining({ weight: 250 }, { brews: 0, grams: 0 }).brews).toBe(
        undefined,
      );
      // Brews of several beans whose share is gone, or without a weight.
      expect(beanRemaining({ weight: 250 }, { brews: 3, grams: 0 }).brews).toBe(
        undefined,
      );
    });

    it('counts no brews for an empty bag', () => {
      expect(beanRemaining({ weight: 250 }, { brews: 10, grams: 260 })).toEqual(
        { level: 0, grams: 0, brews: 0 },
      );
    });

    it('knows nothing of a bean without a weight', () => {
      expect(beanRemaining({ weight: 0 }, { brews: 2, grams: 36 })).toEqual({
        level: undefined,
        grams: 0,
        brews: undefined,
      });
    });
  });

  describe('beanSubline', () => {
    const bean = (changes: Record<string, unknown> = {}) => ({
      roaster: 'The Barn',
      bean_information: [{ country: 'Kenia' }],
      bean_roast_information: { bean_uuid: '' },
      frozenDate: '',
      unfrozenDate: '',
      frozenId: '',
      ...changes,
    });

    it('names roaster and country', () => {
      expect(beanSubline(bean(), BOTH)).toEqual([
        { text: 'The Barn' },
        { text: 'Kenia' },
      ]);
    });

    it('names a self roasted bean instead of its roaster', () => {
      expect(
        beanSubline(
          bean({ bean_roast_information: { bean_uuid: 'green-1' } }),
          BOTH,
        ),
      ).toEqual([{ key: SELF_ROASTED_KEY }, { text: 'Kenia' }]);
    });

    it('names every country of a blend once, in their order', () => {
      expect(
        beanSubline(
          bean({
            roaster: '',
            bean_information: [
              { country: 'Brasilien' },
              { country: ' ' },
              { country: 'Kenia' },
              { country: 'Brasilien' },
              {},
            ],
          }),
          BOTH,
        ),
      ).toEqual([{ text: 'Brasilien, Kenia' }]);
    });

    it('is empty for a bean without roaster and country, also of stored beans without varieties', () => {
      expect(
        beanSubline(bean({ roaster: '', bean_information: undefined }), BOTH),
      ).toEqual([]);
    });

    it('says a frozen bean is frozen, with its frozen id', () => {
      expect(
        beanSubline(
          bean({ frozenDate: '2026-12-01T10:00:00.000Z', frozenId: 'KO1' }),
          BOTH,
        ),
      ).toEqual([{ key: 'FROZEN_BEANS' }, { text: 'KO1' }]);
      expect(
        beanSubline(bean({ frozenDate: '2026-12-01T10:00:00.000Z' }), BOTH),
      ).toEqual([{ key: 'FROZEN_BEANS' }]);
    });

    it('names only what the card shows', () => {
      expect(beanSubline(bean(), new Set(['country']))).toEqual([
        { text: 'Kenia' },
      ]);
      expect(beanSubline(bean(), new Set(['roaster']))).toEqual([
        { text: 'The Barn' },
      ]);
      expect(
        beanSubline(
          bean({ frozenDate: '2026-12-01T10:00:00.000Z' }),
          new Set(),
        ),
      ).toEqual([{ key: 'FROZEN_BEANS' }]);
    });
  });

  describe('beanLevelKeys', () => {
    function chosen(keys: readonly BeanCardKey[]): IBeanParameter {
      const set = new BeanListViewParameter();
      for (const key of BEAN_CARD_KEYS) {
        set[key] = keys.includes(key);
      }
      return set;
    }
    /** Closed in standard, as the card showed it before the views. */
    function beanCardKeys(visible: IBeanParameter, bean: Bean): BeanCardKey[] {
      return beanLevelKeys(
        {
          bean_visible_list_view_parameters: visible,
          bean_manage_parameters: chosen([]),
        },
        bean,
        'standard',
      ).short;
    }
    function filled(): Bean {
      const bean = new Bean();
      bean.roaster = 'The Barn';
      bean.weight = 250;
      bean.rating = 4;
      bean.roastingDate = '2026-12-01T10:00:00.000Z';
      bean.cost = 12;
      bean.aromatics = 'Cherry';
      bean.bean_information = [origin({ country: 'Kenia', region: 'Nyeri' })];
      return bean;
    }

    it('shows the chosen values in the order of the card', () => {
      expect(
        beanCardKeys(chosen(['rating', 'cost', 'roaster']), filled()),
      ).toEqual(['roaster', 'rating', 'cost']);
    });

    it('leaves out a chosen value the bean has not', () => {
      const bean = filled();
      bean.rating = 0;
      bean.roastingDate = '';
      expect(
        beanCardKeys(chosen(['rating', 'roastingDate', 'weight']), bean),
      ).toEqual(['weight']);
    });

    it('shows the first six with a value of a stored choice of more', () => {
      // A new bean is a single origin: the mix has a value.
      const keys = beanCardKeys(new BeanListViewParameter(), filled());
      expect(keys).toEqual([
        'roaster',
        'weight',
        'rating',
        'roastingDate',
        'beanMix',
        'cost',
      ]);
    });

    it('shows the age in compact, open the rest of standard and then detailed', () => {
      const settings = {
        bean_visible_list_view_parameters: chosen([
          'roaster',
          'rating',
          'roastingDate',
          'cost',
        ]),
        bean_manage_parameters: chosen(['aromatics']),
      };
      expect(beanLevelKeys(settings, filled(), 'compact')).toEqual({
        short: ['roastingDate'],
        more: ['roaster', 'rating', 'cost'],
      });
      // Weight and roaster are always in the form.
      expect(beanLevelKeys(settings, filled(), 'standard')).toEqual({
        short: ['roaster', 'rating', 'roastingDate', 'cost'],
        more: ['weight', 'aromatics'],
      });
      expect(beanLevelKeys(settings, filled(), 'detailed').short).toEqual([
        'roaster',
        'weight',
        'rating',
        'roastingDate',
        'cost',
        'aromatics',
      ]);
    });

    it('keeps the fixed places first in an own order of the others', () => {
      const settings = {
        bean_visible_list_view_parameters: chosen([
          'cost',
          'aromatics',
          'rating',
        ]),
        bean_manage_parameters: chosen([]),
        bean_card_view: { order: ['aromatics', 'rating'] },
      };
      expect(beanLevelKeys(settings, filled(), 'standard').short).toEqual([
        'rating',
        'aromatics',
        'cost',
      ]);
    });

    it('names the values of each view by their labels on the card', () => {
      const settings = {
        bean_visible_list_view_parameters: chosen([
          'roaster',
          'rating',
          'roastingDate',
        ]),
        bean_manage_parameters: chosen(['aromatics']),
      };
      expect(beanLevelLabels(settings, 'compact')).toEqual([
        'BEAN_SORT_BEAN_AGE',
      ]);
      expect(beanLevelLabels(settings, 'standard')).toEqual([
        'BEAN_DATA_ROASTER',
        'BREW_DATA_RATING',
        'BEAN_SORT_BEAN_AGE',
      ]);
    });

    it('shows the first six of a stored choice of more, and standard for a damaged view', () => {
      const settings = {
        bean_visible_list_view_parameters: new BeanListViewParameter(),
        bean_manage_parameters: chosen([]),
        bean_card_view: { compact: 'rating', detailed: 7, order: null },
      } as unknown as Parameters<typeof beanLevelKeys>[0];
      const keys = beanLevelKeys(settings, filled(), 'standard');
      expect(keys.short).toEqual(
        beanCardKeys(new BeanListViewParameter(), filled()),
      );
      expect(keys.short.length).toBe(6);
      expect(beanLevelKeys(settings, filled(), 'compact').short).toEqual([
        'roastingDate',
      ]);
    });

    it('names neither roaster nor country of a frozen bag', () => {
      const bean = filled();
      bean.frozenDate = '2026-12-01T10:00:00.000Z';
      expect(beanCardKeys(chosen(['roaster', 'country']), bean)).toEqual([]);
    });
  });

  describe('beanCardValue', () => {
    it('gives the text, the key or the date of a value', () => {
      const bean = new Bean();
      bean.aromatics = ' Cherry ';
      bean.beanMix = 'BLEND' as Bean['beanMix'];
      bean.bean_roasting_type = 'FILTER' as Bean['bean_roasting_type'];
      bean.roast = 'CUSTOM_ROAST' as Bean['roast'];
      bean.roast_custom = 'Nordic';
      bean.buyDate = '2026-11-01T10:00:00.000Z';
      bean.roast_range = 3;
      expect(beanCardValue(bean, 'aromatics')).toEqual({ text: 'Cherry' });
      expect(beanCardValue(bean, 'beanMix')).toEqual({ key: 'BEAN_MIX_BLEND' });
      expect(beanCardValue(bean, 'bean_roasting_type')).toEqual({
        key: 'BEAN_ROASTING_TYPE_FILTER',
      });
      expect(beanCardValue(bean, 'roast')).toEqual({ text: 'Nordic' });
      expect(beanCardValue(bean, 'buyDate')).toEqual({
        date: '2026-11-01T10:00:00.000Z',
      });
      expect(beanCardValue(bean, 'roast_range')).toEqual({ text: '3' });
    });

    it('gives a named roast by its name', () => {
      const bean = new Bean();
      bean.roast = 'CITY_ROAST' as Bean['roast'];
      expect(beanCardValue(bean, 'roast')).toEqual({ text: 'City roast' });
    });

    it('gives nothing for an unknown or empty value', () => {
      const bean = new Bean();
      bean.beanMix = 'UNKNOWN' as Bean['beanMix'];
      bean.bean_information = [origin()];
      for (const key of BEAN_CARD_KEYS) {
        expect(beanCardValue(bean, key)).withContext(key).toBeUndefined();
      }
    });

    it('names each value of the origins of a blend once', () => {
      const bean = new Bean();
      bean.bean_information = [
        origin({ variety: 'SL28' }),
        origin({ variety: ' SL28 ' }),
        origin({ variety: 'Batian' }),
      ];
      expect(beanCardValue(bean, 'variety')).toEqual({ text: 'SL28, Batian' });
    });

    it('gives the cost as an amount, not as a stored text', () => {
      const bean = new Bean();
      bean.cost = 11.75;
      expect(beanCardValue(bean, 'cost')).toEqual({ cost: 11.75 });
    });
  });

  describe('costText', () => {
    it('writes the cost in the language of the app with the currency symbol', () => {
      expect(costText(11.75, 'de', 'EUR')).toBe('11,75\u00a0€');
      expect(costText(3.335, 'de', 'EUR')).toBe('3,34\u00a0€');
      expect(costText(1250, 'de', 'EUR')).toBe('1.250\u00a0€');
      expect(costText(11.75, 'en', 'USD')).toBe('11.75\u00a0$');
      expect(costText(11.75, 'zh_TW', 'TWD')).toBe('11.75\u00a0NT$');
    });

    it('names a currency without a symbol by its code', () => {
      expect(costText(2, 'de', 'XYZ')).toBe('2\u00a0XYZ');
    });
  });

  describe('beanTraits', () => {
    it('lists decaffeinated before thawed, only what applies', () => {
      const thawed = {
        frozenDate: '2026-11-01T10:00:00.000Z',
        unfrozenDate: '2026-12-01T10:00:00.000Z',
      };
      expect(beanTraits({ decaffeinated: true, ...thawed })).toEqual([
        'BEAN_DATA_DECAFFEINATED',
        THAWED_KEY,
      ]);
      expect(
        beanTraits({ decaffeinated: false, frozenDate: '', unfrozenDate: '' }),
      ).toEqual([]);
      expect(
        beanTraits({
          decaffeinated: true,
          frozenDate: '2026-11-01T10:00:00.000Z',
          unfrozenDate: '',
        }),
      ).toEqual(['BEAN_DATA_DECAFFEINATED']);
    });
  });
});

describe('remainingText', () => {
  it('words the rest of a bag as brews, as grams, or as empty', () => {
    expect(remainingText({ level: 3, grams: 214, brews: 11 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_BREWS_OTHER',
      params: { count: 11 },
    });
    expect(remainingText({ level: 1, grams: 20, brews: 1 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_BREWS_ONE',
      params: { count: 1 },
    });
    expect(
      remainingText({ level: 4, grams: 250.5, brews: undefined }, 'de'),
    ).toEqual({
      key: 'BEAN_CARD_REMAINING_GRAMS',
      params: { grams: '250,5' },
    });
    expect(remainingText({ level: 0, grams: 0, brews: 0 }, 'en')).toEqual({
      key: 'BEAN_CARD_REMAINING_EMPTY',
      params: {},
    });
    expect(
      remainingText({ level: undefined, grams: 0, brews: undefined }, 'en'),
    ).toBeUndefined();
  });
});

describe('portionLines', () => {
  function portion(frozenId: string, at: number, weight = 25) {
    return {
      frozenId,
      weight,
      frozenDate: '2026-11-24T10:00:00.000Z',
      config: { uuid: `u-${frozenId}`, unix_timestamp: at },
    };
  }

  it('numbers the portions in the order they were made, whatever the list order', () => {
    const lines = portionLines([
      portion('B', 20),
      portion('A', 10),
      portion('C', 20),
    ]);

    expect(
      lines.map((line) => [line.portion.frozenId, line.number, line.grams]),
    ).toEqual([
      ['A', 1, 25],
      ['B', 2, 25],
      ['C', 3, 25],
    ]);
  });

  it('gives no grams to a portion without a weight', () => {
    expect(portionLines([portion('A', 1, 0)])[0].grams).toBe(0);
  });
});

describe('bagFrozenDate', () => {
  const day = (frozenDate: string) => ({
    frozenId: '',
    weight: 0,
    frozenDate,
    config: { uuid: frozenDate, unix_timestamp: 0 },
  });

  it('names the day the portions share', () => {
    expect(bagFrozenDate([day('2026-11-24'), day('2026-11-24')])).toBe(
      '2026-11-24',
    );
  });

  it('names no day when the portions were frozen on different days or none is known', () => {
    expect(
      bagFrozenDate([day('2026-11-24'), day('2026-11-25')]),
    ).toBeUndefined();
    expect(bagFrozenDate([day(''), day('')])).toBeUndefined();
  });
});

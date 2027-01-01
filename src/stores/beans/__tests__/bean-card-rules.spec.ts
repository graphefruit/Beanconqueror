import { Bean } from '../../../classes/bean/bean';
import { BeanListViewParameter } from '../../../classes/parameter/beanListViewParameter';
import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  bagCardValue,
  bagDay,
  bagFrozenDate,
  beanBrewsLeft,
  beanCardValue,
  beanLevelKeys,
  beanLevelLabels,
  beanLine,
  beanOrigin,
  beanPickRow,
  beanRemaining,
  beanSubline,
  DECAF_SHORT_KEY,
  portionDifferingKeys,
  portionLines,
  portionsCost,
  portionsNote,
  portionsRest,
  portionsUsage,
  RemainingLevel,
  SELF_ROASTED_KEY,
  signOf,
  THAWED_KEY,
  withStates,
} from '../bean-card-rules';
import { BEAN_CARD_KEYS, BeanCardKey } from '../bean-field-rows-rules';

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
    // Rounded to the nearest quarter: four only for a bag not yet opened,
    // one for any rest, none only for an empty bag.
    const cases: [string, number, number, RemainingLevel | undefined][] = [
      ['full bag', 250, 0, 4],
      ['just opened', 250, 1, 3],
      ['seven eighths left', 250, 31.25, 3],
      ['three quarters', 250, 62.5, 3],
      ['a little over half', 250, 120, 2],
      ['half', 250, 125, 2],
      ['a quarter', 250, 187.5, 1],
      ['an eighth left', 250, 220, 1],
      ['a rest of a gram', 250, 249, 1],
      ['empty', 250, 250, 0],
      ['used more than the bag', 250, 300, 0],
      ['without a weight', 0, 40, undefined],
      ['with a weight that is no number', Number.NaN, 0, undefined],
    ];
    for (const [name, weight, grams, level] of cases) {
      it(`rounds the rest of a ${name} to ${level ?? 'unknown'}`, () => {
        expect(beanRemaining({ weight }, { grams }).level).toBe(level);
      });
    }

    it('gives the share that is left, a sliver for any rest', () => {
      const share = (grams: number) =>
        beanRemaining({ weight: 250 }, { grams }).share;
      expect(share(18)).toBe(0.928);
      expect(share(0)).toBe(1);
      expect(share(125)).toBe(0.5);
      expect(share(240)).toBe(0.04);
      // A rest of a gram still shows.
      expect(share(249)).toBe(0.025);
      expect(share(300)).toBe(0);
    });

    it('marks a bag with a quarter or less left as low, an empty one too', () => {
      const low = (grams: number) =>
        beanRemaining({ weight: 250 }, { grams }).low;
      expect(low(0)).toBe(false);
      expect(low(187)).toBe(false);
      expect(low(187.5)).toBe(true);
      expect(low(249)).toBe(true);
      expect(low(250)).toBe(true);
      expect(beanRemaining({ weight: 0 }, { grams: 0 }).low).toBe(false);
    });

    it('gives the grams left, never below 0', () => {
      expect(beanRemaining({ weight: 250 }, { grams: 36 })).toEqual({
        level: 3,
        share: 0.856,
        grams: 214,
        low: false,
      });
      expect(beanRemaining({ weight: 250 }, { grams: 260 }).grams).toBe(0);
    });

    it('calls a bag empty whose doses add up to it in floating point', () => {
      // 13 doses of 18.2 g and one of 13.4 g are 249.99999999999994 g.
      const doses = [...Array<number>(13).fill(18.2), 13.4];
      const grams = doses.reduce((sum, dose) => sum + dose, 0);
      expect(beanRemaining({ weight: 250 }, { grams })).toEqual({
        level: 0,
        share: 0,
        grams: 0,
        low: true,
      });
      // The rest of a bag is said to a tenth of a gram.
      expect(beanRemaining({ weight: 250 }, { grams: 36.44 }).grams).toBe(
        213.6,
      );
      expect(
        portionsRest([{ weight: 60 }, { weight: 60 }], () => grams / 10).grams,
      ).toBe(70);
    });

    it('knows nothing of a bean without a weight', () => {
      expect(beanRemaining({ weight: 0 }, { grams: 36 })).toEqual({
        level: undefined,
        share: undefined,
        grams: 0,
        low: false,
      });
    });
  });

  describe('withStates', () => {
    const roasted = { bean_roast_information: { bean_uuid: 'green-1' } };
    const frozen = { frozenDate: '2026-11-01', unfrozenDate: '' };

    it('adds the states that the line does not name', () => {
      expect(withStates(frozen, [{ text: 'K1-3' }])).toEqual([
        { key: 'FROZEN_BEANS' },
        { text: 'K1-3' },
      ]);
      expect(withStates({ ...frozen, ...roasted }, [])).toEqual([
        { key: 'FROZEN_BEANS' },
        { key: SELF_ROASTED_KEY },
      ]);
    });

    it('names no state twice, and none that is over', () => {
      const line = [{ key: 'FROZEN_BEANS' }, { key: SELF_ROASTED_KEY }];
      expect(withStates({ ...frozen, ...roasted }, line)).toEqual(line);
      expect(withStates({ ...frozen, unfrozenDate: '2026-12-01' }, [])).toEqual(
        [],
      );
      expect(withStates({ frozenDate: '', unfrozenDate: '' }, [])).toEqual([]);
    });
  });

  it('leads each state with its sign and nothing else', () => {
    expect(
      [
        { key: 'FROZEN_BEANS' },
        { key: 'BEAN_CARD_THAWED' },
        { key: SELF_ROASTED_KEY },
        { key: 'ARCHIVED' },
        { text: 'The Barn' },
      ].map(signOf),
    ).toEqual(['frozen', 'thawed', 'selfRoasted', undefined, undefined]);
  });

  describe('beanBrewsLeft', () => {
    it('counts the whole brews the rest is enough for at the mean dose of the brews so far', () => {
      // 213 g left after 37 g in two brews: 18.5 g each, enough for 11.
      expect(beanBrewsLeft(213, { brews: 2, grams: 37 })).toBe(11);
      expect(beanBrewsLeft(18.5, { brews: 2, grams: 37 })).toBe(1);
      expect(beanBrewsLeft(10, { brews: 2, grams: 37 })).toBe(0);
      expect(beanBrewsLeft(0.3, { brews: 1, grams: 0.1 })).toBe(3);
    });

    it('knows nothing without brews, without doses or without a rest', () => {
      expect(beanBrewsLeft(213, { brews: 0, grams: 0 })).toBeUndefined();
      expect(beanBrewsLeft(213, { brews: 3, grams: 0 })).toBeUndefined();
      expect(beanBrewsLeft(0, { brews: 3, grams: 54 })).toBeUndefined();
    });
  });

  describe('portionsRest', () => {
    it('adds up what is left of each portion, a portion without a weight as none', () => {
      const used = new Map([['b', 10]]);
      expect(
        portionsRest(
          [
            { uuid: 'a', weight: 60 },
            { uuid: 'b', weight: 60 },
            { uuid: 'c', weight: 0 },
          ],
          (portion) => used.get(portion.uuid) ?? 0,
        ),
      ).toEqual({ count: 3, grams: 110, weight: 120 });
    });
  });

  describe('beanSubline', () => {
    const ALL = new Set<BeanCardKey>(['roaster', 'country', 'roast']);
    const bean = (changes: Record<string, unknown> = {}) => ({
      roaster: 'The Barn',
      bean_information: [{ country: 'Kenia' }],
      bean_roast_information: { bean_uuid: '' },
      frozenDate: '',
      unfrozenDate: '',
      frozenId: '',
      decaffeinated: false,
      roast: 'CITY_ROAST' as Bean['roast'],
      roast_custom: '',
      ...changes,
    });
    const THAWED = {
      frozenDate: '2026-11-01T10:00:00.000Z',
      unfrozenDate: '2026-12-01T10:00:00.000Z',
    };

    it('names roaster, roast type and country', () => {
      expect(beanSubline(bean(), ALL, true)).toEqual({
        facts: [],
        others: [
          { text: 'The Barn' },
          { text: 'City roast' },
          { text: 'Kenia' },
        ],
      });
    });

    it('leaves the roast type to its cell', () => {
      expect(beanSubline(bean(), ALL, false).others).toEqual([
        { text: 'The Barn' },
        { text: 'Kenia' },
      ]);
    });

    it('names a self roasted bean instead of its roaster', () => {
      expect(
        beanSubline(
          bean({ bean_roast_information: { bean_uuid: 'green-1' } }),
          new Set(['roaster']),
          true,
        ).others,
      ).toEqual([{ key: SELF_ROASTED_KEY }]);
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
          new Set(['roaster', 'country']),
          true,
        ).others,
      ).toEqual([{ text: 'Brasilien, Kenia' }]);
    });

    it('is empty for a bean without its values, also of stored beans without varieties', () => {
      expect(
        beanSubline(
          bean({
            roaster: '',
            bean_information: undefined,
            roast: '',
          }),
          ALL,
          true,
        ),
      ).toEqual({ facts: [], others: [] });
    });

    it('puts thawed and decaffeinated first, decaffeinated with a short form', () => {
      expect(
        beanSubline(bean({ decaffeinated: true, ...THAWED }), new Set(), true)
          .facts,
      ).toEqual([
        { key: THAWED_KEY },
        { key: 'BEAN_DATA_DECAFFEINATED', short: DECAF_SHORT_KEY },
      ]);
    });

    it('keeps the frozen id of a thawed bean after "thawed"', () => {
      expect(
        beanSubline(bean({ ...THAWED, frozenId: 'KO1' }), new Set(), true)
          .facts,
      ).toEqual([{ key: THAWED_KEY }, { text: 'KO1' }]);
    });

    it('says a frozen bean is frozen, with its frozen id and its roast type only', () => {
      const frozen = { frozenDate: '2026-12-01T10:00:00.000Z' };
      expect(
        beanSubline(
          bean({ ...frozen, frozenId: 'KO1', decaffeinated: true }),
          ALL,
          true,
        ),
      ).toEqual({
        facts: [{ key: 'FROZEN_BEANS' }, { text: 'KO1' }],
        others: [{ text: 'City roast' }],
      });
      expect(beanSubline(bean(frozen), new Set(), true)).toEqual({
        facts: [{ key: 'FROZEN_BEANS' }],
        others: [],
      });
    });

    it('names only what the card shows', () => {
      expect(beanSubline(bean(), new Set(['country']), true).others).toEqual([
        { text: 'Kenia' },
      ]);
      expect(beanSubline(bean(), new Set(['roaster']), true).others).toEqual([
        { text: 'The Barn' },
      ]);
    });
  });

  describe('beanLine', () => {
    const ALL = new Set<BeanCardKey>(['roaster', 'country', 'roast']);
    const bean = (changes: Record<string, unknown> = {}) => ({
      roaster: 'The Barn',
      bean_information: [{ country: 'Kenia' }],
      bean_roast_information: { bean_uuid: '' },
      frozenDate: '',
      unfrozenDate: '',
      frozenId: '',
      decaffeinated: false,
      roast: 'CITY_ROAST' as Bean['roast'],
      roast_custom: '',
      ...changes,
    });

    it('lets the roaster yield, only with something after it', () => {
      expect(beanLine(bean(), ALL)).toEqual([
        { text: 'The Barn', yields: true },
        { text: 'City roast' },
        { text: 'Kenia' },
      ]);
      expect(beanLine(bean(), new Set(['roaster']))).toEqual([
        { text: 'The Barn' },
      ]);
    });

    it('lets nothing yield for a bean without a roaster', () => {
      expect(beanLine(bean({ roaster: '' }), ALL)).toEqual([
        { text: 'City roast' },
        { text: 'Kenia' },
      ]);
    });

    it('puts the age after the facts in compact', () => {
      expect(
        beanLine(bean({ decaffeinated: true }), new Set(), {
          age: '26 Tage alt',
        }),
      ).toEqual([
        { key: 'BEAN_DATA_DECAFFEINATED', short: DECAF_SHORT_KEY },
        { text: '26 Tage alt' },
      ]);
    });

    it('names a frozen bag in compact frozen and since when, without its id or age', () => {
      const frozen = bean({
        frozenDate: '2026-10-09T10:00:00.000Z',
        frozenId: 'KO1',
      });
      expect(
        beanLine(
          frozen,
          new Set(),
          { age: '7 Tage alt', since: 'seit 9. Okt.' },
          true,
        ),
      ).toEqual([{ key: 'FROZEN_BEANS' }, { text: 'seit 9. Okt.' }]);
    });

    it('names a bean frozen on its own in compact frozen with its id, without its age', () => {
      const frozen = bean({
        frozenDate: '2026-10-09T10:00:00.000Z',
        frozenId: 'KO1',
      });
      const compact = { age: '7 Tage alt', since: 'seit 9. Okt.' };
      expect(beanLine(frozen, new Set(), compact)).toEqual([
        { key: 'FROZEN_BEANS' },
        { text: 'KO1' },
      ]);
      // An old bean frozen without an id says only that it is frozen.
      expect(
        beanLine(
          bean({ frozenDate: '2024-03-02T10:00:00.000Z' }),
          new Set(),
          compact,
        ),
      ).toEqual([{ key: 'FROZEN_BEANS' }]);
    });

    it('names no id of one portion on the card of a bag of several', () => {
      const thawed = bean({
        frozenDate: '2026-10-09T10:00:00.000Z',
        unfrozenDate: '2026-12-01T10:00:00.000Z',
        frozenId: 'ZP1',
      });
      expect(beanLine(thawed, new Set(), { age: '40 Tage alt' }, true)).toEqual(
        [{ key: 'BEAN_CARD_THAWED' }, { text: '40 Tage alt' }],
      );
      const frozen = bean({
        frozenDate: '2026-10-09T10:00:00.000Z',
        frozenId: 'ZP1',
      });
      expect(beanLine(frozen, new Set(['roast']), undefined, true)).toEqual([
        { key: 'FROZEN_BEANS' },
        { text: 'City roast' },
      ]);
      // A single portion keeps its id.
      expect(beanLine(thawed, new Set(), { age: '40 Tage alt' })).toEqual([
        { key: 'BEAN_CARD_THAWED' },
        { text: 'ZP1' },
        { text: '40 Tage alt' },
      ]);
    });
  });

  describe('beanOrigin', () => {
    const ORIGIN: readonly BeanCardKey[] = [
      'country',
      'region',
      'variety',
      'processing',
    ];

    it('names country, region, variety and processing of one origin in one line, as far as recorded', () => {
      const bean = {
        bean_information: [
          origin({
            country: 'Kenia',
            region: 'Kiambu',
            variety: 'SL28, SL34',
            processing: 'Gewaschen',
          }),
        ],
      };
      expect(beanOrigin(bean, ORIGIN)).toBe(
        'Kenia · Kiambu · SL28, SL34 · Gewaschen',
      );
      expect(beanOrigin(bean, ['country', 'processing'])).toBe(
        'Kenia · Gewaschen',
      );
      expect(
        beanOrigin(
          { bean_information: [origin({ country: 'Kenia' })] },
          ORIGIN,
        ),
      ).toBe('Kenia');
    });

    it('names each sort of a blend with its share', () => {
      const bean = {
        bean_information: [
          origin({ country: 'Brasilien', region: 'Cerrado', percentage: 60 }),
          origin({ country: 'Indien', percentage: '40' as unknown as number }),
        ],
      };
      expect(beanOrigin(bean, ORIGIN)).toBe('60 % Brasilien, 40 % Indien');
      // Without shares, the countries.
      expect(
        beanOrigin(
          {
            bean_information: [
              origin({ country: 'Brasilien' }),
              origin({ country: 'Indien' }),
            ],
          },
          ORIGIN,
        ),
      ).toBe('Brasilien, Indien');
    });

    it('is empty without a recorded value, also for stored beans without origins', () => {
      expect(beanOrigin({ bean_information: [origin()] }, ORIGIN)).toBe('');
      expect(beanOrigin({}, ORIGIN)).toBe('');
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

    it('shows the own aromas in detailed by default, though no form field records them', () => {
      const bean = filled();
      bean.cupped_flavor = {
        predefined_flavors: { '4': true },
        custom_flavors: [],
      };
      const settings = {
        bean_visible_list_view_parameters: new BeanListViewParameter(),
        bean_manage_parameters: new BeanManageParameter(),
      };
      const detailed = beanLevelKeys(settings, bean, 'detailed');
      expect([...detailed.short, ...detailed.more]).toContain('cupped_flavor');
      expect(beanLevelKeys(settings, bean, 'standard').short).not.toContain(
        'cupped_flavor',
      );
    });

    it('shows the chosen values in the order of the card', () => {
      expect(
        beanCardKeys(chosen(['rating', 'cost', 'roaster']), filled()),
      ).toEqual(['roaster', 'rating', 'cost']);
    });

    it('leaves out a chosen value the bean has not, but for its weight and roast date', () => {
      const bean = filled();
      bean.rating = 0;
      bean.roastingDate = '';
      bean.weight = 0;
      const settings = {
        bean_visible_list_view_parameters: chosen([
          'rating',
          'roastingDate',
          'cost',
        ]),
        bean_manage_parameters: chosen([]),
      };
      expect(beanLevelKeys(settings, bean, 'standard').short).toEqual([
        'roastingDate',
        'cost',
      ]);
      expect(beanLevelKeys(settings, bean, 'detailed').short).toEqual([
        'roaster',
        'weight',
        'cost',
      ]);
    });

    it('shows compact and six besides of the values as delivered', () => {
      const bean = filled();
      bean.roast = 'CITY_ROAST' as Bean['roast'];
      bean.bean_roasting_type = 'FILTER' as Bean['bean_roasting_type'];
      const keys = beanCardKeys(new BeanListViewParameter(), bean);
      expect(keys).toEqual([
        'roaster',
        'weight',
        'rating',
        'roastingDate',
        'roast',
        'bean_roasting_type',
        'beanMix',
        'cost',
      ]);
    });

    it('shows the rest and the age in compact as delivered; open, the rating takes none of the four further places', () => {
      const bean = filled();
      bean.roast = 'CITY_ROAST' as Bean['roast'];
      bean.bean_roasting_type = 'FILTER' as Bean['bean_roasting_type'];
      const keys = beanLevelKeys(
        {
          bean_visible_list_view_parameters: new BeanListViewParameter(),
          bean_manage_parameters: new BeanListViewParameter(),
        },
        bean,
        'compact',
      );
      expect(keys.short).toEqual(['weight', 'roastingDate']);
      expect(keys.more).toEqual([
        'roaster',
        'rating',
        'roast',
        'bean_roasting_type',
        'beanMix',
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

    it('shows compact and six besides of a stored choice of more, and standard for a damaged view', () => {
      const settings = {
        bean_visible_list_view_parameters: new BeanListViewParameter(),
        bean_manage_parameters: chosen([]),
        bean_card_view: { compact: 'rating', detailed: 7, order: null },
      } as unknown as Parameters<typeof beanLevelKeys>[0];
      const bean = filled();
      bean.roast = 'CITY_ROAST' as Bean['roast'];
      bean.bean_roasting_type = 'FILTER' as Bean['bean_roasting_type'];
      const keys = beanLevelKeys(settings, bean, 'standard');
      expect(keys.short).toEqual(
        beanCardKeys(new BeanListViewParameter(), bean),
      );
      expect(keys.short.length).toBe(8);
      expect(beanLevelKeys(settings, filled(), 'compact').short).toEqual([
        'weight',
        'roastingDate',
      ]);
    });

    it('names neither roaster nor country of a frozen bag', () => {
      const bean = filled();
      bean.frozenDate = '2026-12-01T10:00:00.000Z';
      const settings = {
        bean_visible_list_view_parameters: chosen(['roaster', 'country']),
        bean_manage_parameters: chosen([]),
      };
      expect(beanLevelKeys(settings, bean, 'detailed').short).toEqual([
        'weight',
        'roastingDate',
      ]);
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

    it('gives a roast of older data that is no longer a name as stored, never "undefined"', () => {
      const bean = new Bean();
      bean.roast = 'VIENNA_ROAST' as Bean['roast'];
      expect(beanCardValue(bean, 'roast')).toEqual({ text: 'VIENNA_ROAST' });
      expect(
        beanSubline(bean, new Set<BeanCardKey>(['roast']), true).others,
      ).toEqual([{ text: 'VIENNA_ROAST' }]);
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

  it('takes the numbers of the whole bag, so a portion keeps its number after another thawed', () => {
    // A thawed first and one second for B and C: the bag says C before B.
    const numbers = new Map([
      ['u-A', 1],
      ['u-C', 2],
      ['u-B', 3],
    ]);
    const lines = portionLines([portion('B', 20), portion('C', 20)], numbers);

    expect(lines.map((line) => [line.portion.frozenId, line.number])).toEqual([
      ['C', 2],
      ['B', 3],
    ]);
  });

  it('gives no grams to a portion without a weight', () => {
    expect(portionLines([portion('A', 1, 0)])[0].grams).toBe(0);
  });

  it('gives each portion what its brews left of it', () => {
    const used = new Map([['u-A', 18]]);
    const lines = portionLines(
      [portion('A', 10, 60), portion('B', 20, 60)],
      new Map(),
      (one) => used.get(one.config.uuid) ?? 0,
    );

    expect(lines.map((line) => line.grams)).toEqual([42, 60]);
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

describe('bagDay', () => {
  const portion = (frozenDate: string, unfrozenDate = '') => ({
    frozenDate,
    unfrozenDate,
  });

  it('names the day frozen portions share', () => {
    expect(bagDay([portion('2026-11-24'), portion('2026-11-24')])).toEqual({
      thawed: false,
      day: '2026-11-24',
    });
    expect(
      bagDay([portion('2026-11-24'), portion('2026-11-25')]),
    ).toBeUndefined();
  });

  it('says thawed portions are thawed, with the day they share', () => {
    expect(
      bagDay([
        portion('2026-11-24', '2026-12-01'),
        portion('2026-11-24', '2026-12-01'),
      ]),
    ).toEqual({ thawed: true, day: '2026-12-01' });
    expect(
      bagDay([
        portion('2026-11-24', '2026-12-01'),
        portion('2026-11-24', '2026-12-02'),
      ]),
    ).toEqual({ thawed: true });
  });

  it('names nothing for archived portions partly thawed', () => {
    expect(
      bagDay([portion('2026-11-24'), portion('2026-11-24', '2026-12-01')]),
    ).toBeUndefined();
  });
});

describe('beanPickRow', () => {
  const bean = (fields: Partial<Bean>) =>
    Object.assign(new Bean(), {
      name: 'Kiambu',
      roaster: 'The Barn',
      roastingDate: '2026-11-20T10:00:00.000Z',
      weight: 250,
      bean_roasting_type: 'FILTER',
      ...fields,
    });

  it('gives roaster, roast date, what is consumed of the bag and the roast type', () => {
    expect(beanPickRow(bean({}), 72.04)).toEqual({
      roaster: { text: 'The Barn' },
      roasted: '2026-11-20T10:00:00.000Z',
      used: { grams: 72, weight: 250 },
      type: 'BEAN_ROASTING_TYPE_FILTER',
    });
  });

  it('leaves out what is not recorded, and says self-roasted', () => {
    expect(
      beanPickRow(
        bean({
          roaster: '',
          roastingDate: '',
          weight: 0,
          bean_roasting_type: 'UNKNOWN' as Bean['bean_roasting_type'],
        }),
        10,
      ),
    ).toEqual({});
    expect(
      beanPickRow(
        bean({
          roaster: '',
          bean_roast_information: {
            bean_uuid: 'green',
          } as Bean['bean_roast_information'],
        }),
        0,
      ).roaster,
    ).toEqual({ key: 'A11Y.SELF_ROASTED' });
  });

  it('names the freezing: frozen with its id and since when, thawed with its id', () => {
    expect(
      beanPickRow(
        bean({ frozenDate: '2026-12-01T10:00:00.000Z', frozenId: 'K01' }),
        0,
      ).frozen,
    ).toEqual({
      key: 'FROZEN_BEANS',
      id: 'K01',
      since: '2026-12-01T10:00:00.000Z',
    });
    expect(
      beanPickRow(
        bean({
          frozenDate: '2026-12-01T10:00:00.000Z',
          unfrozenDate: '2026-12-10T10:00:00.000Z',
          frozenId: 'K01',
        }),
        0,
      ).frozen,
    ).toEqual({ key: 'BEAN_CARD_THAWED', id: 'K01' });
    expect(beanPickRow(bean({}), 0).frozen).toBeUndefined();
  });

  describe('portionsUsage', () => {
    it('sums the brews and takes the latest brew time of the portions, as the store counts 0', () => {
      const usageMap = new Map([
        ['a', { brews: 2, grams: 36, lastBrewAt: 0 }],
        ['b', { brews: 3, grams: 54, lastBrewAt: 250 }],
        ['c', { brews: 0, grams: 0, lastBrewAt: undefined }],
      ]);
      const of = (uuid: string) =>
        usageMap.get(uuid) ?? { brews: 0, grams: 0, lastBrewAt: undefined };
      expect(
        portionsUsage(
          [
            { config: { uuid: 'a' } },
            { config: { uuid: 'b' } },
            { config: { uuid: 'c' } },
          ],
          of,
        ),
      ).toEqual({ brews: 5, lastBrewAt: 250 });
      // A brew with time 0 is a brew, as on the card of one bean.
      expect(
        portionsUsage(
          [{ config: { uuid: 'a' } }, { config: { uuid: 'c' } }],
          of,
        ),
      ).toEqual({ brews: 2, lastBrewAt: 0 });
      expect(portionsUsage([{ config: { uuid: 'c' } }], of)).toEqual({
        brews: 0,
        lastBrewAt: undefined,
      });
    });
  });

  describe('portionsCost', () => {
    it('sums the costs to the cent, also those older entries keep as text', () => {
      expect(portionsCost([{ cost: 2.33 }, { cost: 2.34 }, { cost: 0 }])).toBe(
        4.67,
      );
      expect(
        portionsCost([{ cost: '2.5' as never }, { cost: '3,5' as never }]),
      ).toBe(6);
      expect(portionsCost([{ cost: 0 }, { cost: Number.NaN }])).toBeUndefined();
    });
  });

  describe('bagCardValue and portionDifferingKeys', () => {
    function chosen(keys: readonly BeanCardKey[]) {
      const set = new BeanListViewParameter();
      for (const key of BEAN_CARD_KEYS) {
        set[key] = keys.includes(key);
      }
      return {
        bean_visible_list_view_parameters: set,
        bean_manage_parameters: new BeanManageParameter(),
      };
    }
    const portion = (fields: Partial<Bean>) =>
      Object.assign(new Bean(), {
        weight: 25,
        rating: 4,
        roast: 'CITY_ROAST',
        ...fields,
      });
    // Local times: the same day at 08:00 and 22:00, and the next at 00:30.
    const morning = new Date(2026, 1, 10, 8).toISOString();
    const evening = new Date(2026, 1, 10, 22).toISOString();
    const nextDay = new Date(2026, 1, 11, 0, 30).toISOString();

    it('sums cost and weight of a bag and passes one bean through', () => {
      const a = portion({ cost: 2.5, weight: 0 });
      const b = portion({ cost: '3.5' as never });
      expect(bagCardValue(a, [a, b], 'cost')).toEqual({ cost: 6 });
      expect(bagCardValue(a, [a, b], 'weight')).toEqual({ text: '25' });
      expect(bagCardValue(a, [a], 'cost')).toEqual({ cost: 2.5 });
      expect(bagCardValue(a, [a], 'weight')).toBeUndefined();
    });

    it('shows a value once only where all portions share it', () => {
      const a = portion({ openDate: morning });
      expect(
        bagCardValue(a, [a, portion({ openDate: evening })], 'openDate'),
      ).toEqual({ date: morning });
      expect(
        bagCardValue(a, [a, portion({ openDate: nextDay })], 'openDate'),
      ).toBeUndefined();
      expect(
        bagCardValue(a, [a, portion({ openDate: '' })], 'openDate'),
      ).toBeUndefined();
      expect(bagCardValue(a, [a, portion({ rating: 3 })], 'rating')).toBe(
        undefined,
      );
      expect(bagCardValue(a, [a, portion({})], 'roast')).toEqual({
        text: 'City roast',
      });
    });

    it('names the chosen values the portions hold differently, open dates by their day', () => {
      const settings = chosen(['openDate', 'cost', 'rating', 'roast']);
      const a = portion({ openDate: morning, cost: 2.5 });
      expect(
        portionDifferingKeys(settings, 'standard', [
          a,
          portion({ openDate: evening, cost: '2.50' as never }),
        ]),
      ).toEqual([]);
      expect(
        portionDifferingKeys(settings, 'standard', [
          a,
          portion({ openDate: nextDay, cost: 3.5, rating: 3 }),
        ]),
      ).toEqual(['rating', 'openDate', 'cost']);
      // Not chosen for the list: nothing to name.
      expect(
        portionDifferingKeys(chosen(['roaster']), 'standard', [
          a,
          portion({ openDate: nextDay, cost: 3.5 }),
        ]),
      ).toEqual([]);
      expect(portionDifferingKeys(settings, 'standard', [a])).toEqual([]);
    });

    it('keeps no place on the card of a bag for a value its portions hold differently', () => {
      const settings = chosen(['rating', 'cost']);
      const a = portion({ cost: 2.5 });
      const b = portion({ rating: 3, cost: 3.5 });
      expect(beanLevelKeys(settings, a, 'standard', [a, b]).short).toEqual([
        'cost',
      ]);
      expect(beanLevelKeys(settings, a, 'standard', [a, a]).short).toEqual([
        'rating',
        'cost',
      ]);
    });
  });

  describe('portionsNote', () => {
    it('is the note all portions share, and undefined where they differ', () => {
      expect(portionsNote([{ note: ' Saftig ' }, { note: 'Saftig' }])).toBe(
        'Saftig',
      );
      expect(portionsNote([{ note: 'Saftig' }, { note: '' }])).toBeUndefined();
    });
  });
});

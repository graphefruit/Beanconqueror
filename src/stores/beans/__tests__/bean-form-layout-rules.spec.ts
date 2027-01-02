import { BeanManageParameter } from '../../../classes/parameter/beanManageParameter';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../../enums/beans/mix';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  BeanFormKey,
  BeanFormLayout,
  beanFormLayout,
  cellNumberText,
  costCell,
  greenBeanFormLayout,
  hasFrozenData,
  moneyCellText,
  moreFilled,
  originLayout,
} from '../bean-form-layout-rules';

/**
 * The switches the new bean page brings for new installations: roast
 * degree, roast type and origin on, the website off.
 */
function factory(): IBeanParameter {
  return {
    ...new BeanManageParameter(),
    bean_information: true,
    roast: true,
    roast_range: true,
    url: false,
  };
}

/**
 * A new bean as `new Bean()` stores it: the choices hold the keys of their
 * enums ('UNKNOWN'), not their names ('Unknown').
 */
const NEW_BEAN = {
  name: '',
  buyDate: '',
  roastingDate: '',
  note: '',
  roaster: '',
  roast: 'UNKNOWN',
  roast_range: 0,
  roast_custom: '',
  beanMix: 'SINGLE_ORIGIN',
  aromatics: '',
  weight: 0,
  finished: false,
  cost: 0,
  attachments: [],
  decaffeinated: false,
  cupping_points: '',
  bean_roasting_type: 'UNKNOWN',
  bean_information: [],
  url: '',
  ean_article_number: '',
  rating: 0,
  bestDate: '',
  openDate: '',
  co2e_kg: 0,
} as unknown as Partial<IBean>;

/** Every switch of the bean fields off. */
function allOff(): IBeanParameter {
  return Object.fromEntries(
    Object.keys(factory()).map((key) => [key, false]),
  ) as unknown as IBeanParameter;
}

function moreKeys(layout: BeanFormLayout): Record<string, string[]> {
  return Object.fromEntries(
    layout.more.map((group) => [
      group.group,
      group.fields.map((field) => field.key),
    ]),
  );
}

describe('bean form layout rules', () => {
  describe('beanFormLayout', () => {
    it('lays out a new bean of a new installation as the concept draws it', () => {
      const layout = beanFormLayout(factory(), {});

      expect(layout.sections).toEqual({
        bean: ['name', 'roaster', 'roastingDate', 'weight', 'cost'],
        roast: ['bean_roasting_type', 'roast_range', 'roast', 'decaffeinated'],
        origin: ['beanMix', 'bean_information'],
        tasting: ['aromatics', 'rating', 'note'],
      });
      expect(moreKeys(layout)).toEqual({
        purchase: [
          'buyDate',
          'openDate',
          'bestDate',
          'url',
          'ean_article_number',
          'co2e_kg',
        ],
        origin: ['certification', 'purchasing_price', 'fob_price'],
        other: ['cupping_points'],
      });
      expect(layout.moreCount).toBe(10);
      expect(layout.more.map((group) => group.label)).toEqual([
        'BEAN_FORM_GROUP_PURCHASE',
        'BEAN_FORM_GROUP_ORIGIN',
        'BEAN_FORM_GROUP_MISC',
      ]);
    });

    it('leaves the photos to their place beside the name, whatever their switch says', () => {
      for (const attachments of [true, false]) {
        for (const photos of [[], ['a.jpg']]) {
          const bean = { attachments: photos };
          const layouts = [
            beanFormLayout({ ...factory(), attachments }, bean),
            greenBeanFormLayout(bean),
          ];
          for (const layout of layouts) {
            expect([
              ...layout.sections.bean,
              ...Object.values(moreKeys(layout)).flat(),
            ]).not.toContain('attachments' as BeanFormKey);
          }
        }
      }
    });

    it('offers no switch to archive a stored bean, which its menu does', () => {
      const keys = Object.values(moreKeys(beanFormLayout(factory(), {})));

      expect(keys.flat()).not.toContain('finished');
    });

    it('places a field by its switch alone, in a new bean as in a stored one', () => {
      const added = beanFormLayout(factory(), {});
      const stored = { co2e_kg: 4.2, url: 'https://roaster.example' };
      const edited = beanFormLayout(factory(), stored);

      expect(edited.sections).toEqual(added.sections);
      expect(edited.more).toEqual(added.more);
      expect(moreFilled(edited.more, stored)).toEqual([
        'BEAN_DATA_URL',
        'BEAN_DATA_CO2E_KG',
      ]);
      expect(moreFilled(added.more, {})).toEqual([]);
    });

    it('puts every field switched off into its group of more fields', () => {
      const off: IBeanParameter = {
        ...factory(),
        cost: false,
        roast: false,
        roast_range: false,
        bean_roasting_type: false,
        decaffeinated: false,
        rating: false,
        aromatics: false,
        note: false,
        beanMix: false,
        bean_information: false,
      };
      const layout = beanFormLayout(off, {});

      expect(layout.sections).toEqual({
        bean: ['name', 'roaster', 'roastingDate', 'weight'],
        roast: [],
        origin: [],
        tasting: [],
      });
      expect(moreKeys(layout)).toEqual({
        purchase: [
          'buyDate',
          'openDate',
          'bestDate',
          'cost',
          'url',
          'ean_article_number',
          'co2e_kg',
        ],
        roast: ['bean_roasting_type', 'roast_range', 'roast', 'decaffeinated'],
        // The origins hide as one: their own switches only count with them.
        origin: ['beanMix', 'bean_information'],
        other: ['aromatics', 'cupping_points', 'rating', 'note'],
      });
      expect(layout.more.map((group) => group.label)).toContain(
        'BEAN_PAGE_ROAST',
      );
    });

    it('keeps the fields a bean needs, also where they were stored off', () => {
      const stored = {
        ...factory(),
        name: false,
        roaster: false,
        roastingDate: false,
        weight: false,
      };

      expect(beanFormLayout(stored, {}).sections.bean).toEqual([
        'name',
        'roaster',
        'roastingDate',
        'weight',
        'cost',
      ]);
    });

    it('keeps a field switched off in "More fields" also with a value, and names it there', () => {
      const off: IBeanParameter = {
        ...factory(),
        url: false,
        buyDate: false,
        roast: false,
        roast_range: false,
        bean_roasting_type: false,
        decaffeinated: false,
        cupping_points: false,
        beanMix: false,
        bean_information: false,
      };
      const bean: Partial<IBean> = {
        url: 'https://roaster.example',
        buyDate: '2026-12-01',
        roast: ROASTS_ENUM.CUSTOM_ROAST,
        roast_range: 2.5,
        bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.OMNI,
        decaffeinated: true,
        cupping_points: '86',
        beanMix: BEAN_MIX_ENUM.BLEND,
        bean_information: [{ country: 'Kenia' } as IBeanInformation],
        attachments: ['a.jpg'],
      };
      const layout = beanFormLayout(off, bean);

      expect(layout.sections).toEqual({
        bean: ['name', 'roaster', 'roastingDate', 'weight', 'cost'],
        roast: [],
        origin: [],
        tasting: ['aromatics', 'rating', 'note'],
      });
      expect(moreFilled(layout.more, bean)).toEqual([
        'BEAN_DATA_BUY_DATE',
        'BEAN_DATA_URL',
        'BEAN_DATA_ROASTING_TYPE',
        'BEAN_DATA_ROAST_NAME',
        'BEAN_DATA_ROAST_NAME_TYPE',
        'BEAN_DATA_DECAFFEINATED',
        'BEAN_SORT_MIX',
        'BEAN_SORT_INFORMATION',
        'BEAN_DATA_CUPPING_POINTS',
      ]);
    });

    it('takes a new bean as it is stored for one without any value', () => {
      const layout = beanFormLayout(allOff(), NEW_BEAN);

      expect(layout.sections).toEqual({
        bean: ['name', 'roaster', 'roastingDate', 'weight'],
        roast: [],
        origin: [],
        tasting: [],
      });
      expect(moreFilled(layout.more, NEW_BEAN)).toEqual([]);
    });

    for (const unknown of ['UNKNOWN', 'Unknown', '', null, undefined]) {
      it(`takes the choice ${JSON.stringify(unknown)} for none`, () => {
        const bean = {
          roast: unknown,
          bean_roasting_type: unknown,
        } as unknown as Partial<IBean>;

        expect(moreFilled(beanFormLayout(allOff(), bean).more, bean)).toEqual(
          [],
        );
      });
    }

    it('shows the values of beans stored by older versions', () => {
      const legacy = {
        ...NEW_BEAN,
        weight: '250',
        cost: '12,5',
        co2e_kg: '0',
        rating: null,
        roast_range: 0.5,
        roast: 'CITY_ROAST',
        bean_roasting_type: 'ESPRESSO',
        cupping_points: '86,5',
        ean_article_number: 4006381333931,
        url: null,
        bean_information: [{ percentage: '0', fob_price: '4,2' }],
      } as unknown as Partial<IBean>;
      const layout = beanFormLayout(
        { ...allOff(), bean_information: true },
        legacy,
      );

      expect(moreFilled(layout.more, legacy)).toEqual([
        'BEAN_DATA_COST',
        'BEAN_DATA_EAN',
        'BEAN_DATA_ROASTING_TYPE',
        'BEAN_DATA_ROAST_NAME',
        'BEAN_DATA_ROAST_NAME_TYPE',
        'BEAN_DATA_CUPPING_POINTS',
      ]);
      expect(moreKeys(layout).origin).not.toContain('fob_price');
    });

    it('takes what a new bean holds for no value', () => {
      const off: IBeanParameter = {
        ...factory(),
        roast: false,
        bean_roasting_type: false,
        beanMix: false,
        cupping_points: false,
        rating: false,
      };
      const fresh: Partial<IBean> = {
        roast: ROASTS_ENUM.UNKNOWN,
        bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.UNKNOWN,
        beanMix: BEAN_MIX_ENUM.SINGLE_ORIGIN,
        bean_information: [{ percentage: 100 } as IBeanInformation],
        cupping_points: '0',
        rating: 0,
      };
      const layout = beanFormLayout(off, fresh);

      expect(moreFilled(layout.more, fresh)).toEqual([]);
    });

    it('shows the type of roast for an own roast name alone', () => {
      const off = { ...factory(), roast: false };

      const bean = { roast_custom: 'Nordic light' };

      expect(moreFilled(beanFormLayout(off, bean).more, bean)).toEqual([
        'BEAN_DATA_ROAST_NAME_TYPE',
      ]);
    });

    it('shows mix and origins for a stored bean with several origins', () => {
      const off = { ...factory(), beanMix: false, bean_information: false };
      const bean: Partial<IBean> = {
        beanMix: BEAN_MIX_ENUM.UNKNOWN,
        bean_information: [
          { country: 'Ethiopia' } as IBeanInformation,
          { country: 'Ethiopia', region: 'Sidama' } as IBeanInformation,
        ],
      };

      expect(moreFilled(beanFormLayout(off, bean).more, bean)).toEqual([
        'BEAN_SORT_MIX',
        'BEAN_SORT_INFORMATION',
      ]);
    });

    it('lists an origin value switched off only while no origin holds it', () => {
      const bean: Partial<IBean> = {
        bean_information: [
          { country: 'Kenia' } as IBeanInformation,
          { certification: 'Bio' } as IBeanInformation,
        ],
      };

      expect(moreKeys(beanFormLayout(factory(), bean)).origin).toEqual([
        'purchasing_price',
        'fob_price',
      ]);
    });

    it('lists the share switched off only for a blend', () => {
      const off = { ...factory(), percentage: false };

      expect(moreKeys(beanFormLayout(off, {})).origin).not.toContain(
        'percentage',
      );
      expect(
        moreKeys(beanFormLayout(off, { beanMix: BEAN_MIX_ENUM.BLEND })).origin,
      ).toContain('percentage');
    });

    it('reads legacy values: numbers in text fields, missing fields', () => {
      const off = { ...factory(), url: false, ean_article_number: false };
      const legacy = {
        url: null,
        ean_article_number: 4006381333931,
        bean_information: [null],
      } as unknown as Partial<IBean>;
      const layout = beanFormLayout(off, legacy);

      expect(moreFilled(layout.more, legacy)).toEqual(['BEAN_DATA_EAN']);
    });
  });

  describe('hasFrozenData', () => {
    it('opens freezing that holds a value and folds an empty one', () => {
      expect(hasFrozenData({})).toBeFalse();
      expect(
        hasFrozenData({
          frozenDate: '',
          frozenStorageType: 'UNKNOWN',
        } as never),
      ).toBeFalse();
      expect(hasFrozenData({ frozenNote: 'top shelf' })).toBeTrue();
      expect(
        hasFrozenData({ unfrozenDate: '2026-01-04T10:00:00.000Z' }),
      ).toBeTrue();
      expect(
        hasFrozenData({ frozenStorageType: 'ZIP_LOCK' } as never),
      ).toBeTrue();
    });
  });

  describe('originLayout', () => {
    it('shows four values and keeps four details behind "More details"', () => {
      expect(originLayout(factory(), {}, false)).toEqual({
        grid: ['country', 'region', 'variety', 'processing'],
        more: ['elevation', 'harvest_time', 'farm', 'farmer'],
        share: false,
      });
    });

    it('shows a detail with a value in the grid, and its count drops', () => {
      const layout = originLayout(
        factory(),
        { elevation: '1700', farm: 'Kiambu' },
        false,
      );

      expect(layout.grid).toEqual([
        'country',
        'region',
        'variety',
        'processing',
        'elevation',
        'farm',
      ]);
      expect(layout.more).toEqual(['harvest_time', 'farmer']);
    });

    it('shows a value switched off only with a value', () => {
      const set = { ...factory(), region: false, farmer: false };
      const layout = originLayout(
        set,
        { region: 'Guji', fob_price: 4.2 },
        false,
      );

      expect(layout.grid).toEqual([
        'country',
        'region',
        'variety',
        'processing',
        'fob_price',
      ]);
      expect(layout.more).toEqual(['elevation', 'harvest_time', 'farm']);
      expect(originLayout(set, {}, false).grid).not.toContain('region');
    });

    it('keeps a field typed into in its place without a value', () => {
      const typedInto = new Set<keyof IBeanInformation>([
        'farm',
        'fob_price',
        'percentage',
      ]);

      expect(
        originLayout(
          { ...factory(), percentage: false },
          {},
          true,
          false,
          typedInto,
        ),
      ).toEqual({
        grid: [
          'country',
          'region',
          'variety',
          'processing',
          'farm',
          'fob_price',
        ],
        more: ['elevation', 'harvest_time', 'farmer'],
        share: true,
      });
    });

    it('shows the share in a blend only', () => {
      expect(originLayout(factory(), {}, true).share).toBeTrue();
      expect(
        originLayout({ ...factory(), percentage: false }, {}, true).share,
      ).toBeFalse();
      expect(
        originLayout(
          { ...factory(), percentage: false },
          { percentage: 30 },
          true,
        ).share,
      ).toBeTrue();
    });
  });

  describe('cellNumberText', () => {
    const cases: [unknown, string, string][] = [
      [0, 'de', ''],
      [undefined, 'de', ''],
      [null, 'de', ''],
      [-1, 'de', ''],
      [250, 'de', '250'],
      [24.9, 'de', '24,9'],
      [24.9, 'en', '24.9'],
    ];
    for (const [value, language, expected] of cases) {
      it(`writes ${JSON.stringify(value)} in ${language} as "${expected}"`, () => {
        expect(cellNumberText(value, language)).toBe(expected);
      });
    }
  });

  describe('cellNumberText of numbers stored as text', () => {
    it('reads "12,5" and "250" as numbers, "0" and "x" as none', () => {
      expect(cellNumberText('12,5', 'de')).toBe('12,5');
      expect(cellNumberText('250', 'en')).toBe('250');
      expect(cellNumberText('0', 'de')).toBe('');
      expect(cellNumberText('x', 'de')).toBe('');
    });
  });

  describe('moneyCellText', () => {
    it('shows an amount with its two decimals, a finer one with all of them', () => {
      expect(moneyCellText(14.2, 'de')).toBe('14,20');
      expect(moneyCellText('5.5', 'en')).toBe('5.50');
      expect(moneyCellText(5.125, 'de')).toBe('5,125');
      expect(moneyCellText(0, 'de')).toBe('');
    });
  });

  describe('costCell', () => {
    it('shows every stored decimal beyond two, so none is lost', () => {
      expect(costCell(12.345, 'de', 'EUR').value).toBe('12,345');
      expect(costCell('7,5', 'de', 'EUR').value).toBe('7,50');
      // A sum of floats is no third decimal.
      expect(costCell(0.1 + 0.2, 'de', 'EUR').value).toBe('0,30');
    });

    it('shows two decimals and the symbol of the chosen currency', () => {
      expect(costCell(24.9, 'de', 'EUR')).toEqual({
        value: '24,90',
        unit: '€',
      });
      expect(costCell(1234.5, 'en', 'USD')).toEqual({
        value: '1234.50',
        unit: '$',
      });
      expect(costCell(12, 'de', 'CHF').unit).toBe('CHF');
    });

    it('shows no cost as empty, still with the unit for when one is typed', () => {
      expect(costCell(0, 'de', 'EUR')).toEqual({ value: '', unit: '€' });
      expect(costCell(null, 'de', 'EUR').value).toBe('');
    });

    it('keeps a code without a symbol as it is', () => {
      expect(costCell(3, 'en', 'XYZ').unit).toBe('XYZ');
    });
  });
});

describe('bean form layout of freezing and of green beans', () => {
  const frozenFields: BeanFormKey[] = [
    'frozenDate',
    'unfrozenDate',
    'frozenStorageType',
    'frozenNote',
  ];

  it('shows the fields of freezing only while freezing is on', () => {
    expect(beanFormLayout(factory(), {}).frozen).toEqual([]);
    expect(beanFormLayout(factory(), {}, true).frozen).toEqual(frozenFields);
  });

  for (const frozen of [
    { frozenDate: '2026-01-01T00:00:00.000Z' },
    { unfrozenDate: '2026-01-01T00:00:00.000Z' },
    { frozenNote: 'top shelf' },
    { frozenStorageType: 'COFFEE_BAG' },
  ] as Partial<IBean>[]) {
    it(`keeps showing freezing for a bean with ${Object.keys(frozen)[0]}, also with freezing off`, () => {
      expect(beanFormLayout(factory(), frozen).frozen).toEqual(frozenFields);
    });
  }

  it('takes no storage type of before for frozen data', () => {
    expect(
      beanFormLayout(factory(), {
        frozenStorageType: 'UNKNOWN',
      } as Partial<IBean>).frozen,
    ).toEqual([]);
  });

  it('lays out a new green bean with the rare fields in "More fields"', () => {
    const layout = greenBeanFormLayout({});

    expect(layout.sections).toEqual({
      bean: ['name', 'date', 'weight', 'cost'],
      roast: [],
      origin: ['bean_information'],
      tasting: ['aromatics', 'rating', 'note'],
    });
    expect(moreKeys(layout)).toEqual({
      other: ['url', 'ean_article_number', 'cupping_points', 'decaffeinated'],
    });
    expect(layout.moreCount).toBe(4);
  });

  it('shows the rare fields of a green bean that hold a value', () => {
    const layout = greenBeanFormLayout({
      url: 'https://importer.example',
      ean_article_number: '400',
      cupping_points: '86',
      decaffeinated: true,
      attachments: ['a.jpg'],
    });

    expect(layout.sections.bean).toEqual([
      'name',
      'date',
      'weight',
      'cost',
      'url',
      'ean_article_number',
    ]);
    expect(layout.sections.tasting).toEqual([
      'aromatics',
      'cupping_points',
      'decaffeinated',
      'rating',
      'note',
    ]);
    expect(layout.more).toEqual([]);
  });

  it('puts the harvest of a green bean into the grid of its origin', () => {
    expect(originLayout(factory(), {}, false, true)).toEqual({
      grid: ['country', 'region', 'variety', 'processing', 'harvest_time'],
      more: ['elevation', 'farm', 'farmer'],
      share: false,
    });
  });
});

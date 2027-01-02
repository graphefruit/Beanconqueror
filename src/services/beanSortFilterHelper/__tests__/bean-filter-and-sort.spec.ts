import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import { beanListRows } from '../../../stores/beans/bean-list-rules';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { freezeInDev } from '../../../stores/core/read-only';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { UIBeanHelper } from '../../uiBeanHelper';
import { UIHelper } from '../../uiHelper';
import { BeanSortFilterHelperService } from '../bean-sort-filter-helper.service';

function bean(name: string, fields: Partial<Bean> = {}): Bean {
  const entry = new Bean();
  entry.config.uuid = name;
  entry.name = name;
  return Object.assign(entry, fields);
}

function origin(fields: Partial<IBeanInformation>): IBeanInformation[] {
  return [fields as IBeanInformation];
}

/** The bean list in stock, as the bean page asks the service for it. */
describe('BeanSortFilterHelperService - the list of beans in stock', () => {
  let service: BeanSortFilterHelperService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        BeanSortFilterHelperService,
        {
          provide: UIHelper,
          useValue: { cloneData: (v: unknown) => StorageClass.cloneData(v) },
        },
        { provide: UIBeanHelper, useValue: {} },
        { provide: BeanUsageStore, useValue: { usage: () => new Map() } },
        { provide: ModalController, useValue: {} },
      ],
    });
    service = TestBed.inject(BeanSortFilterHelperService);
  });

  /** The filter of a new user: nothing is left out. */
  function noFilter(): IBeanPageFilter {
    return new Settings().GET_BEAN_FILTER();
  }

  function shown(
    beans: Bean[],
    filter: Partial<IBeanPageFilter> = {},
    sort: { after: BEAN_SORT_AFTER; order: BEAN_SORT_ORDER } = {
      after: BEAN_SORT_AFTER.UNKOWN,
      order: BEAN_SORT_ORDER.UNKOWN,
    },
  ): string[] {
    return service
      .initializeBeansView(
        'open',
        beans,
        '',
        { sort_after: sort.after, sort_order: sort.order },
        { ...noFilter(), ...filter },
        5,
      )
      .map((entry) => entry.name);
  }

  it('hands back the beans given in a new list, so a stored bean is neither copied nor changed', () => {
    // Frozen as the store freezes its entries in dev: a write would throw.
    const beans = freezeInDev([
      bean('Alpha', { roaster: 'Nord', rating: 3 }),
      bean('Beta', { roaster: 'Süd', rating: 1 }),
    ]) as Bean[];

    const sorted = service.initializeBeansView(
      'all',
      beans,
      '',
      {
        sort_after: BEAN_SORT_AFTER.ROASTER,
        sort_order: BEAN_SORT_ORDER.DESCENDING,
      },
      noFilter(),
    );

    expect(sorted).toEqual([beans[1], beans[0]]);
    expect(sorted[0]).toBe(beans[1]);
    expect(sorted[1]).toBe(beans[0]);
    expect(beans.map((entry) => entry.name)).toEqual(['Alpha', 'Beta']);
  });

  describe('filter', () => {
    it('leaves out no bean with the filter of a new user', () => {
      const beans = [
        bean('Rated', { rating: 5, roast_range: 5 }),
        bean('Unrated'),
        bean('Undated', { roastingDate: '' }),
      ];

      expect(shown(beans)).toEqual(['Rated', 'Unrated', 'Undated']);
    });

    it('always keeps only the beans inside the rating range, its ends included', () => {
      const beans = [0, 1, 2, 3, 4, 5].map((rating) =>
        bean(`Rated ${rating}`, { rating }),
      );

      expect(shown(beans, { rating: { lower: 2, upper: 4 } })).toEqual([
        'Rated 2',
        'Rated 3',
        'Rated 4',
      ]);
    });

    it('keeps beans rated above the scale maximum while the rating filter covers the full scale', () => {
      const beans = [
        bean('Unrated', { rating: 0 }),
        bean('In scale', { rating: 5 }),
        bean('Old ten scale', { rating: 8 }),
        bean('Imported high', { rating: 100 }),
      ];

      expect(shown(beans, { rating: { lower: 0, upper: 5 } })).toEqual([
        'Unrated',
        'In scale',
        'Old ten scale',
        'Imported high',
      ]);

      // Narrowing the rating filter still filters strictly to the chosen range.
      expect(shown(beans, { rating: { lower: 2, upper: 5 } })).toEqual([
        'In scale',
      ]);
      // Also where it is the top that is chosen below such a bean.
      for (const rating of [
        { lower: 0, upper: 7 },
        { lower: -1, upper: 5 },
      ]) {
        expect(shown(beans, { rating })).toEqual(['Unrated', 'In scale']);
      }
    });

    it('always keeps only the beans inside the roast degree range, its ends included', () => {
      const beans = [0, 1, 2, 3, 4, 5].map((roast_range) =>
        bean(`Degree ${roast_range}`, { roast_range }),
      );

      expect(shown(beans, { roast_range: { lower: 1, upper: 3 } })).toEqual([
        'Degree 1',
        'Degree 2',
        'Degree 3',
      ]);
    });

    it('reads a degree and a rating that were stored as text or as nothing', () => {
      const beans = [
        bean('Comma', { roast_range: '2,5', rating: '4,5' } as never),
        bean('Nothing', { roast_range: null, rating: null }),
      ];

      expect(shown(beans)).toEqual(['Comma', 'Nothing']);
      expect(shown(beans, { roast_range: { lower: 2, upper: 3 } })).toEqual([
        'Comma',
      ]);
      expect(shown(beans, { rating: { lower: 4, upper: 5 } })).toEqual([
        'Comma',
      ]);
    });

    it('counts a bean without a roasting type as one of an unknown type', () => {
      const beans = ['UNKNOWN', '', null, 'OMNI'].map((type) =>
        bean(`Type ${type}`, { bean_roasting_type: type as never }),
      );

      expect(
        shown(beans, { bean_roasting_type: ['UNKNOWN' as never] }),
      ).toEqual(['Type UNKNOWN', 'Type ', 'Type null']);
      expect(shown(beans, { bean_roasting_type: ['OMNI' as never] })).toEqual([
        'Type OMNI',
      ]);
    });

    it('keeps only the chosen roasters', () => {
      const beans = [
        bean('North', { roaster: 'Nord' }),
        bean('South', { roaster: 'Süd' }),
        bean('East', { roaster: 'Ost' }),
      ];

      expect(shown(beans, { bean_roaster: ['Nord', 'Ost'] })).toEqual([
        'North',
        'East',
      ]);
    });

    itKnownWrong(
      'leaves out no bean once all chosen roasters are deselected again',
      'an empty choice of roasters hides every bean',
      () => {
        const beans = [
          bean('North', { roaster: 'Nord' }),
          bean('South', { roaster: 'Süd' }),
        ];

        expect(shown(beans, { bean_roaster: [] })).toEqual(['North', 'South']);
      },
    );

    it('keeps only the chosen roasting types', () => {
      const beans = [
        bean('Filter', { bean_roasting_type: 'FILTER' as never }),
        bean('Espresso', { bean_roasting_type: 'ESPRESSO' as never }),
        bean('Omni', { bean_roasting_type: 'OMNI' as never }),
      ];

      expect(
        shown(beans, { bean_roasting_type: ['ESPRESSO', 'OMNI'] as never }),
      ).toEqual(['Espresso', 'Omni']);
    });

    it('keeps only the favourites when asked to', () => {
      const beans = [bean('Loved', { favourite: true }), bean('Plain')];

      expect(shown(beans, { favourite: true })).toEqual(['Loved']);
      expect(shown(beans, { favourite: false })).toEqual(['Loved', 'Plain']);
    });

    it('keeps only the self-roasted beans when asked to', () => {
      const roasted = bean('Roasted');
      roasted.bean_roast_information.bean_uuid = 'green';
      const beans = [roasted, bean('Bought')];

      expect(shown(beans, { self_roasted: true })).toEqual(['Roasted']);
      expect(shown(beans, { self_roasted: false })).toEqual([
        'Roasted',
        'Bought',
      ]);
      // A filter stored before the field existed lets every bean pass.
      const stored = { ...noFilter() };
      delete stored.self_roasted;
      expect(
        service
          .initializeBeansView(
            'open',
            beans,
            '',
            {
              sort_after: BEAN_SORT_AFTER.UNKOWN,
              sort_order: BEAN_SORT_ORDER.UNKOWN,
            },
            stored,
          )
          .map((entry) => entry.name),
      ).toEqual(['Roasted', 'Bought']);
    });

    it('keeps the beans roasted from the start day on, whatever the time of day', () => {
      const beans = [
        bean('Before', { roastingDate: '2026-03-09T12:00:00' }),
        bean('Early on the day', { roastingDate: '2026-03-10T00:30:00' }),
        bean('After', { roastingDate: '2026-03-12T12:00:00' }),
        bean('Undated', { roastingDate: '' }),
      ];

      expect(
        shown(beans, { roastingDateStart: '2026-03-10T18:00:00' }),
      ).toEqual(['Early on the day', 'After']);
    });

    it('keeps the beans roasted up to the end day, whatever the time of day', () => {
      const beans = [
        bean('Before', { roastingDate: '2026-03-09T12:00:00' }),
        bean('Late on the day', { roastingDate: '2026-03-10T23:30:00' }),
        bean('After', { roastingDate: '2026-03-11T00:30:00' }),
        bean('Undated', { roastingDate: '' }),
      ];

      expect(shown(beans, { roastingDateEnd: '2026-03-10T08:00:00' })).toEqual([
        'Before',
        'Late on the day',
      ]);
    });

    it('combines all filters', () => {
      const match = {
        roaster: 'Nord',
        rating: 4,
        roast_range: 2,
        favourite: true,
        bean_roasting_type: 'FILTER' as never,
        roastingDate: '2026-03-10T12:00:00',
      };
      const beans = [
        bean('Match', match),
        bean('Other roaster', { ...match, roaster: 'Süd' }),
        bean('Low rating', { ...match, rating: 1 }),
        bean('Dark', { ...match, roast_range: 5 }),
        bean('Not loved', { ...match, favourite: false }),
        bean('Espresso', { ...match, bean_roasting_type: 'ESPRESSO' as never }),
        bean('Old', { ...match, roastingDate: '2026-01-01T12:00:00' }),
      ];

      expect(
        shown(beans, {
          bean_roaster: ['Nord'],
          rating: { lower: 3, upper: 5 },
          roast_range: { lower: 1, upper: 3 },
          favourite: true,
          bean_roasting_type: ['FILTER'] as never,
          roastingDateStart: '2026-03-01T00:00:00',
          roastingDateEnd: '2026-03-31T00:00:00',
        }),
      ).toEqual(['Match']);
    });

    it('lists only beans that are neither archived nor frozen', () => {
      const beans = [
        bean('Open'),
        bean('Archived', { finished: true }),
        bean('Frozen', { frozenDate: '2026-03-01T12:00:00' }),
        bean('Thawed', {
          frozenDate: '2026-03-01T12:00:00',
          unfrozenDate: '2026-03-05T12:00:00',
        }),
      ];

      expect(shown(beans)).toEqual(['Open', 'Thawed']);
    });

    it('shows no frozen filter bean under roast type Filter with only the beans in stock, but a thawed one', () => {
      const filter = (name: string, fields: Partial<Bean> = {}) =>
        bean(name, { bean_roasting_type: 'FILTER' as never, ...fields });
      const beans = [
        filter('Open filter'),
        filter('Frozen filter', {
          frozenDate: '2026-03-01T12:00:00',
          frozenId: 'K1',
          frozenGroupId: 'bag',
        }),
        filter('Frozen portion', {
          frozenDate: '2026-03-01T12:00:00',
          frozenId: 'K2',
          frozenGroupId: 'bag',
        }),
        filter('Thawed filter', {
          frozenDate: '2026-03-01T12:00:00',
          unfrozenDate: '2026-03-05T12:00:00',
          frozenId: 'K3',
          frozenGroupId: 'bag',
        }),
        bean('Open espresso', { bean_roasting_type: 'ESPRESSO' as never }),
      ];
      // As the bean page asks: all states from the service, the states
      // ticked by the rows.
      const passed = service.initializeBeansView(
        'all',
        beans,
        '',
        {
          sort_after: BEAN_SORT_AFTER.UNKOWN,
          sort_order: BEAN_SORT_ORDER.UNKOWN,
        },
        { ...noFilter(), bean_roasting_type: ['FILTER'] as never },
      );
      const rows = beanListRows(passed, { query: '', states: ['open'] }).rows;

      expect(rows.map((row) => row.bean.name)).toEqual([
        'Open filter',
        'Thawed filter',
      ]);
      // A search finds over all states, the frozen bag among them.
      expect(
        beanListRows(passed, { query: 'filter', states: ['open'] }).rows.map(
          (row) => row.bean.name,
        ),
      ).toContain('Frozen filter');
    });
  });

  describe('sort', () => {
    for (const [field, after] of [
      ['roastingDate', BEAN_SORT_AFTER.ROASTING_DATE],
      ['buyDate', BEAN_SORT_AFTER.BUY_DATE],
      ['openDate', BEAN_SORT_AFTER.OPEN_DATE],
      ['bestDate', BEAN_SORT_AFTER.BEST_DATE],
    ] as const) {
      it(`sorts ${field} by time, however it was stored, and beans without a date first`, () => {
        const beans = [
          bean('Later', { [field]: '2026-12-25T00:00:00-05:00' }),
          bean('Unreadable', { [field]: 'Invalid date' }),
          bean('Earlier', { [field]: '2026-12-25T01:00:00.000Z' }),
          bean('Without', { [field]: '' }),
        ];

        expect(
          shown(beans, {}, { after, order: BEAN_SORT_ORDER.ASCENDING }),
        ).toEqual(['Unreadable', 'Without', 'Earlier', 'Later']);
      });
    }

    function sorted(
      beans: Bean[],
      after: BEAN_SORT_AFTER,
      order = BEAN_SORT_ORDER.ASCENDING,
    ): string[] {
      return shown(beans, {}, { after, order });
    }

    const cases: [string, BEAN_SORT_AFTER, Partial<Bean>[]][] = [
      [
        'roaster, ignoring the case',
        BEAN_SORT_AFTER.ROASTER,
        [{ roaster: 'nord' }, { roaster: 'Ost' }, { roaster: 'Süd' }],
      ],
      [
        'roasting date',
        BEAN_SORT_AFTER.ROASTING_DATE,
        [
          { roastingDate: '2026-01-05T08:00:00.000Z' },
          { roastingDate: '2026-02-01T08:00:00.000Z' },
          { roastingDate: '2026-02-01T09:00:00.000Z' },
        ],
      ],
      [
        'purchase date',
        BEAN_SORT_AFTER.BUY_DATE,
        [
          { buyDate: '2025-12-24T08:00:00.000Z' },
          { buyDate: '2026-01-05T08:00:00.000Z' },
          { buyDate: '2026-03-01T08:00:00.000Z' },
        ],
      ],
      [
        'opening date',
        BEAN_SORT_AFTER.OPEN_DATE,
        [
          { openDate: '2026-01-05T08:00:00.000Z' },
          { openDate: '2026-01-06T08:00:00.000Z' },
          { openDate: '2026-03-01T08:00:00.000Z' },
        ],
      ],
      [
        'best before date',
        BEAN_SORT_AFTER.BEST_DATE,
        [
          { bestDate: '2026-04-01T08:00:00.000Z' },
          { bestDate: '2026-05-01T08:00:00.000Z' },
          { bestDate: '2027-01-01T08:00:00.000Z' },
        ],
      ],
      [
        'rating',
        BEAN_SORT_AFTER.RATING,
        [{ rating: 1 }, { rating: 3.5 }, { rating: 5 }],
      ],
      [
        'roasting type',
        BEAN_SORT_AFTER.BEAN_ROASTING_TYPE,
        [
          { bean_roasting_type: 'ESPRESSO' as never },
          { bean_roasting_type: 'FILTER' as never },
          { bean_roasting_type: 'OMNI' as never },
        ],
      ],
      [
        'weight',
        BEAN_SORT_AFTER.WEIGHT,
        [{ weight: 9 }, { weight: 80 }, { weight: 1000 }],
      ],
      [
        'aromatics, ignoring the case',
        BEAN_SORT_AFTER.AROMATICS,
        [
          { aromatics: 'berry' },
          { aromatics: 'Chocolate' },
          { aromatics: 'Nut' },
        ],
      ],
      [
        'country of the first variety',
        BEAN_SORT_AFTER.INFORMATION_COUNTRY,
        [
          { bean_information: origin({ country: 'Brazil' }) },
          { bean_information: origin({ country: 'ethiopia' }) },
          { bean_information: origin({ country: 'Kenya' }) },
        ],
      ],
      [
        'region of the first variety',
        BEAN_SORT_AFTER.INFORMATION_REGION,
        [
          { bean_information: origin({ region: 'Cerrado' }) },
          { bean_information: origin({ region: 'Guji' }) },
          { bean_information: origin({ region: 'Nyeri' }) },
        ],
      ],
      [
        'variety of the first variety',
        BEAN_SORT_AFTER.INFORMATION_VARIETY,
        [
          { bean_information: origin({ variety: 'Bourbon' }) },
          { bean_information: origin({ variety: 'Gesha' }) },
          { bean_information: origin({ variety: 'SL28' }) },
        ],
      ],
      [
        'processing of the first variety',
        BEAN_SORT_AFTER.INFORMATION_PROCESSING,
        [
          { bean_information: origin({ processing: 'Honey' }) },
          { bean_information: origin({ processing: 'Natural' }) },
          { bean_information: origin({ processing: 'Washed' }) },
        ],
      ],
    ];

    for (const [name, after, fields] of cases) {
      it(`sorts by ${name}, descending in the reverse order`, () => {
        const ascending = ['First', 'Second', 'Third'];
        // Stored in neither order.
        const beans = [
          bean('Second', fields[1]),
          bean('Third', fields[2]),
          bean('First', fields[0]),
        ];

        expect(sorted(beans, after)).toEqual(ascending);
        expect(sorted(beans, after, BEAN_SORT_ORDER.DESCENDING)).toEqual(
          [...ascending].reverse(),
        );
      });
    }

    const missingTextFields: [string, BEAN_SORT_AFTER, keyof Bean][] = [
      ['name', BEAN_SORT_AFTER.NAME, 'name'],
      ['roaster', BEAN_SORT_AFTER.ROASTER, 'roaster'],
      ['aromatics', BEAN_SORT_AFTER.AROMATICS, 'aromatics'],
      [
        'roasting type',
        BEAN_SORT_AFTER.BEAN_ROASTING_TYPE,
        'bean_roasting_type',
      ],
    ];

    for (const [name, after, field] of missingTextFields) {
      it(`keeps a bean without ${name} from an old backup in the list sorted by ${name}`, () => {
        const withField = (label: string, value: string) => {
          const entry = bean(label);
          (entry as unknown as Record<string, unknown>)[field] = value;
          return entry;
        };
        const withoutField = bean('Old backup');
        (withoutField as unknown as Record<string, unknown>)[field] = null;

        let result: ReturnType<typeof sorted> = [];
        expect(() => {
          result = sorted(
            [withField('B', 'b'), withoutField, withField('A', 'a')],
            after,
          );
        }).not.toThrow();

        expect(result.length).toBe(3);
        // Without a name, the old bean shows as null in the sort by name.
        expect(
          result.filter((entry) => entry !== 'Old backup' && entry !== null),
        ).toEqual(name === 'name' ? ['a', 'b'] : ['A', 'B']);
      });
    }

    const originTexts: [string, BEAN_SORT_AFTER, keyof IBeanInformation][] = [
      ['country', BEAN_SORT_AFTER.INFORMATION_COUNTRY, 'country'],
      ['region', BEAN_SORT_AFTER.INFORMATION_REGION, 'region'],
      ['variety', BEAN_SORT_AFTER.INFORMATION_VARIETY, 'variety'],
      ['processing', BEAN_SORT_AFTER.INFORMATION_PROCESSING, 'processing'],
    ];

    for (const [name, after, field] of originTexts) {
      it(`sorts by ${name} a stored bean whose origin has it as null or a number`, () => {
        const stored = (label: string, value: unknown) => {
          const entry = new Bean();
          entry.initializeByObject({
            ...JSON.parse(JSON.stringify(new Bean())),
            name: label,
            config: { uuid: label },
            bean_information: [{ [field]: value }],
          });
          return entry;
        };

        expect(
          sorted(
            [
              stored('B', 'b'),
              stored('Null', null),
              stored('A', 'a'),
              stored('Number', 1904),
            ],
            after,
          ),
        ).toEqual(['Null', 'Number', 'A', 'B']);
      });
    }

    it('sorts by the country of the first variety although a bean has no origin', () => {
      const beans = [
        bean('Kenya', { bean_information: origin({ country: 'Kenya' }) }),
        bean('No origin', { bean_information: [] }),
        bean('Brazil', { bean_information: origin({ country: 'Brazil' }) }),
      ];

      expect(
        sorted(beans, BEAN_SORT_AFTER.INFORMATION_COUNTRY).filter(
          (entry) => entry !== 'No origin',
        ),
      ).toEqual(['Brazil', 'Kenya']);
    });

    itKnownWrong(
      'sorts names as the language does, an umlaut with its letter',
      '"Äthiopien" comes after "Zeta"',
      () => {
        const beans = ['Zeta', 'Äthiopien', 'Brasil'].map((name) => bean(name));

        expect(sorted(beans, BEAN_SORT_AFTER.NAME)).toEqual([
          'Äthiopien',
          'Brasil',
          'Zeta',
        ]);
      },
    );
  });
});

import { omit } from 'lodash';
import moment from 'moment';

import de from '../../../assets/i18n/de.json';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import type { IBeanPageFilter } from '../../../interfaces/bean/iBeanPageFilter';
import { fileTranslator } from '../../../test-utils/translator';
import {
  beanFilterChips,
  beanFilterCounts,
  beanFilterGroups,
  beanFilterOnly,
  beanFilterRanges,
  beanFilterSaid,
  beanFilterState,
  BeanListing,
  chosenBeanListing,
  chosenBeanRanges,
  roastOf,
  roastText,
  roastValues,
  storedBeanFilter,
} from '../bean-filter-sheet-rules';
import { beanFilterValues, START_STATES } from '../bean-list-rules';
import { MAIN_BEAN_SORTS, noBeanFilter } from '../bean-sheet-rules';

const WORDS = {
  t: fileTranslator(de),
  number: (value: number) => String(value).replace('.', ','),
  day: (stored: string) => moment(stored).format('DD.MM.YYYY'),
  maxRating: 5,
};
const NONE = noBeanFilter(5);
const OMNI = { bean_roasting_type: 'OMNI' as BEAN_ROASTING_TYPE_ENUM };
const UNSORTED: BeanListing = {
  filter: NONE,
  sort: {
    sort_after: BEAN_SORT_AFTER.UNKOWN,
    sort_order: BEAN_SORT_ORDER.UNKOWN,
  },
};
const FILTERED: BeanListing = {
  filter: {
    ...NONE,
    favourite: true,
    bean_roasting_type: ['ESPRESSO' as BEAN_ROASTING_TYPE_ENUM],
    bean_roaster: ['Rösterei Nord'],
    rating: { lower: 3, upper: 5 },
    roastingDateStart: '2026-11-01T00:00:00.000Z',
  },
  sort: {
    sort_after: BEAN_SORT_AFTER.ROASTING_DATE,
    sort_order: BEAN_SORT_ORDER.DESCENDING,
  },
};

describe('sort and filter of the beans in their sheet', () => {
  it('begin by name, as the beans stand while nobody has sorted them', () => {
    expect(beanFilterState(UNSORTED)).toEqual({
      sort: BEAN_SORT_AFTER.NAME,
      reversed: false,
      only: [],
      picked: [],
    });
  });

  it('are those that are stored', () => {
    expect(beanFilterState(FILTERED)).toEqual({
      sort: BEAN_SORT_AFTER.ROASTING_DATE,
      reversed: true,
      only: ['favourite'],
      picked: ['type:ESPRESSO', 'roaster:Rösterei Nord'],
    });
  });

  it('come back as they were where nobody has changed them', () => {
    expect(chosenBeanListing(beanFilterState(FILTERED), FILTERED)).toEqual({
      ...FILTERED,
      filter: { ...FILTERED.filter, self_roasted: false },
    });
    // Else the names would be sorted by their letters: "Ä" behind "Z".
    expect(chosenBeanListing(beanFilterState(UNSORTED), UNSORTED).sort).toEqual(
      UNSORTED.sort,
    );
  });

  it('take over what is chosen, and leave what the sheet does not ask for', () => {
    const chosen = chosenBeanListing(
      {
        sort: BEAN_SORT_AFTER.RATING,
        reversed: false,
        only: ['self_roasted'],
        picked: ['type:FILTER', 'type:OMNI', 'roaster:Süd'],
      },
      FILTERED,
    );

    expect(chosen.sort).toEqual({
      sort_after: BEAN_SORT_AFTER.RATING,
      sort_order: BEAN_SORT_ORDER.ASCENDING,
    });
    expect(chosen.filter).toEqual({
      ...FILTERED.filter,
      favourite: false,
      self_roasted: true,
      bean_roasting_type: ['FILTER', 'OMNI'] as never,
      bean_roaster: ['Süd'],
    });
  });

  it('name no roaster rather than none, which no bean would pass', () => {
    const { filter } = chosenBeanListing(
      { ...beanFilterState(FILTERED), picked: [] },
      FILTERED,
    );

    expect('bean_roaster' in filter).toBeFalse();
  });

  it('read a filter that an older app has stored with less in it', () => {
    const old = { favourite: true } as IBeanPageFilter;

    expect(beanFilterState({ ...UNSORTED, filter: old }).picked).toEqual([]);
  });

  describe('as they were stored', () => {
    it('are none where nothing is stored', () => {
      expect(storedBeanFilter(undefined, NONE)).toEqual(NONE);
      expect(storedBeanFilter(FILTERED.filter, NONE)).toEqual(FILTERED.filter);
    });

    it('name no roaster where the last one was unticked, which no bean would pass', () => {
      const read = storedBeanFilter(
        { ...FILTERED.filter, bean_roaster: [] },
        NONE,
      );

      expect('bean_roaster' in read).toBeFalse();
      expect(read).toEqual(omit(FILTERED.filter, 'bean_roaster') as never);
    });

    it('leave nothing out by what an older app did not store', () => {
      const old = { favourite: true } as IBeanPageFilter;

      expect(storedBeanFilter(old, NONE)).toEqual({ ...NONE, favourite: true });
      const nulls = { ...old, rating: null, bean_roasting_type: null } as never;
      expect(storedBeanFilter(nulls, NONE)).toEqual({
        ...NONE,
        favourite: true,
      });
    });

    it('keep to no rating where that leaves out no bean, up to the best one', () => {
      const rated = (upper: number) =>
        storedBeanFilter({ rating: { lower: 0, upper } }, NONE, 8).rating;

      expect(rated(8)).toEqual(NONE.rating);
      expect(rated(7)).toEqual({ lower: 0, upper: 7 });
    });
  });

  it('offer the roasting types, and the roasters of the beans once each', () => {
    const beans = [
      { name: 'A', roaster: 'Süd', ...OMNI },
      { name: 'B', roaster: 'Nord', ...OMNI },
      { name: 'C', roaster: 'Nord', ...OMNI },
      { name: 'D', roaster: '', ...OMNI },
    ];
    const titles = (from: typeof beans) =>
      beanFilterGroups(from, NONE, WORDS.t).map(({ title, options }) => [
        title,
        options.map(({ value, label }) => `${value} ${label}`),
      ]);

    expect(titles(beans)).toEqual([
      [
        'Röstkategorie',
        ['type:FILTER Filter', 'type:ESPRESSO Espresso', 'type:OMNI Omni'],
      ],
      ['Röster', ['roaster:Nord Nord', 'roaster:Süd Süd']],
    ]);
    expect(titles([]).length).withContext('without a roaster').toBe(1);
  });

  describe('by an unknown roasting type', () => {
    const offered = (type: unknown, chosen: string[] = []) =>
      beanFilterGroups(
        [{ name: 'A', roaster: '', bean_roasting_type: type as never }],
        { bean_roasting_type: chosen as never },
        WORDS.t,
      )[0].options.map(({ label }) => label);

    for (const empty of ['UNKNOWN', '', null, undefined]) {
      it(`offer it where a bean has ${JSON.stringify(empty)} as its type`, () => {
        expect(offered(empty)).toEqual([
          'Filter',
          'Espresso',
          'Omni',
          'Unbekannt',
        ]);
      });
    }

    it('offer it without such a bean only while it is chosen', () => {
      expect(offered('OMNI')).toEqual(['Filter', 'Espresso', 'Omni']);
      expect(offered('OMNI', ['FILTER'])).not.toContain('Unbekannt');
      expect(offered('OMNI', ['UNKNOWN'])).toContain('Unbekannt');
    });
  });

  it('keep to the favourites, and to the own roasts where the app has them', () => {
    const counts = { favourite: 2, selfRoasted: 1 };
    const only = (withRoasting: boolean) =>
      beanFilterOnly(counts, withRoasting, WORDS.t).map(
        ({ value, count }) => `${value} ${count}`,
      );

    expect(only(true)).toEqual(['favourite 2', 'self_roasted 1']);
    expect(only(false)).toEqual(['favourite 2']);
  });

  it('count what each switch and each roaster would leave', () => {
    const counts = beanFilterCounts({
      favourite: 2,
      selfRoasted: 1,
      roasters: new Map([['Nord', 3]]),
    });

    expect([...counts]).toEqual([
      ['roaster:Nord', 3],
      ['favourite', 2],
      ['self_roasted', 1],
    ]);
  });

  it('are named by the key that opens them', () => {
    const said = (listing: BeanListing, filters: number) =>
      beanFilterSaid(listing, filters, MAIN_BEAN_SORTS, {
        t: WORDS.t,
        language: 'de',
      });

    expect(said(UNSORTED, 0)).toBe(
      'Sortieren und filtern, sortiert nach Name der Bohne, aufsteigend',
    );
    expect(said(FILTERED, 2)).toBe(
      'Sortieren und filtern, sortiert nach Röstdatum, absteigend, 2 Filter aktiv',
    );
  });

  it('have a chip for each value that narrows the list', () => {
    const chips = (filter: IBeanPageFilter) =>
      beanFilterChips(
        beanFilterValues(filter, NONE, START_STATES),
        filter,
        WORDS,
      ).map(({ label }) => label);

    expect(chips(NONE)).toEqual([]);
    expect(chips(FILTERED.filter)).toEqual([
      'Favoriten',
      'Espresso',
      'Rösterei Nord',
      'Bewertung ab 3',
      'Geröstet ab 01.11.2026',
    ]);
    expect(
      chips({
        ...NONE,
        self_roasted: true,
        roast_range: { lower: 1.5, upper: 4 },
        roastingDateEnd: '2026-12-01T00:00:00.000Z',
      }),
    ).toEqual(['Selbst geröstet', 'Röstgrad 1,5–4', 'Geröstet bis 01.12.2026']);
  });

  describe('as ranges', () => {
    const roast = {
      lower: 1.5,
      upper: 4,
      from: '2026-11-01T00:00:00.000Z',
      to: '',
    };

    it('are the whole of each while nothing narrows them', () => {
      expect(beanFilterRanges(NONE, NONE)).toEqual({
        rating: { lower: 0, upper: 5 },
        roast: { lower: 0, upper: 5, from: '', to: '' },
      });
      expect(chosenBeanRanges(beanFilterRanges(NONE, NONE), NONE)).toEqual({
        rating: NONE.rating,
        roast_range: NONE.roast_range,
        roastingDateStart: '',
        roastingDateEnd: '',
      });
    });

    it('keep to the scale of the ratings, however wide they were stored', () => {
      const wide = { ...NONE, rating: { lower: -1, upper: 10 } };

      expect(beanFilterRanges(wide, NONE).rating).toEqual({
        lower: 0,
        upper: 5,
      });
    });

    it('reach up to the best rating where a bean was rated on a larger scale', () => {
      const from = (lower: number, upper: number) =>
        beanFilterRanges({ ...NONE, rating: { lower, upper } }, NONE, 8).rating;
      expect(from(0, 5)).toEqual({ lower: 0, upper: 8 });
      expect(from(3, 8)).toEqual({ lower: 3, upper: 8 });
      expect(from(3, 5)).toEqual({ lower: 3, upper: 5 });

      expect(from(0, 7)).toEqual({ lower: 0, upper: 7 });

      const { roast: whole } = beanFilterRanges(NONE, NONE);
      const chosen = (lower: number, upper = 8) =>
        chosenBeanRanges({ rating: { lower, upper }, roast: whole }, NONE, 8)
          .rating;
      expect(chosen(0)).toEqual(NONE.rating);
      expect(chosen(3)).toEqual({ lower: 3, upper: 8 });
      // As far as the scale, but not as far as that bean: not the same as nothing chosen.
      expect(chosen(0, 5)).not.toEqual(NONE.rating);
      expect(from(chosen(0, 5).lower, 5)).toEqual({ lower: 0, upper: 5 });
    });

    it('come back as they were chosen', () => {
      const chosen = chosenBeanRanges(
        { rating: { lower: 3, upper: 5 }, roast },
        NONE,
      );

      expect(chosen).toEqual({
        rating: { lower: 3, upper: 5 },
        roast_range: { lower: 1.5, upper: 4 },
        roastingDateStart: '2026-11-01T00:00:00.000Z',
        roastingDateEnd: '',
      });
      expect(beanFilterRanges({ ...NONE, ...chosen }, NONE).roast).toEqual(
        roast,
      );
    });

    it('are values of a property of the sheet for the roast, none for all of it', () => {
      const whole = beanFilterRanges(NONE, NONE).roast;

      expect(roastValues(whole, NONE)).toEqual([]);
      expect(roastOf([], NONE)).toEqual(whole);
      expect(roastOf(roastValues(roast, NONE), NONE)).toEqual(roast);
    });

    it('name what is chosen of the roast as its chips do', () => {
      const text = (chosen: typeof roast) =>
        roastText(roastValues(chosen, NONE), NONE, WORDS);

      expect(text(roast)).toBe('Röstgrad 1,5–4, Geröstet ab 01.11.2026');
      expect(text(beanFilterRanges(NONE, NONE).roast)).toBe('');
    });
  });
});

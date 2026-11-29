import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  beansExplored,
  beansExploredInPeriod,
  brewsInPeriod,
  brewTime,
  formatWeight,
  hasActive,
  leftOverWeight,
  recentBrews,
  StoredBrew,
  timeSinceLastBrew,
} from '../brew-overview-rules';

function bean(
  uuid: string,
  weight: number,
  fields: {
    finished?: boolean;
    frozenDate?: string;
    unfrozenDate?: string;
  } = {},
) {
  return {
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    ...fields,
    weight,
    config: { uuid },
  };
}

describe('leftOverWeight', () => {
  const beans = [
    bean('a', 250),
    bean('b', 1000, { frozenDate: '2026-01-01' }),
    bean('c', 500, { frozenDate: '2026-01-01', unfrozenDate: '2026-02-01' }),
    bean('d', 300, { finished: true }),
    bean('e', 0),
    bean('f', 100),
  ];
  const used = new Map([
    ['a', { grams: 36.5 }],
    ['b', { grams: 18 }],
    ['c', { grams: 600 }],
    ['d', { grams: 10 }],
    ['e', { grams: 50 }],
  ]);

  it('counts the current beans that are not frozen, the thawed ones among them', () => {
    // a: 213.5, c: -100 (used more than it weighs), f: 100; e has no weight.
    expect(leftOverWeight(beans, used, false)).toBe(213.5);
  });

  it('counts the frozen beans on their own', () => {
    expect(leftOverWeight(beans, used, true)).toBe(982);
  });

  it('is 0 without beans', () => {
    expect(leftOverWeight([], used, false)).toBe(0);
  });
});

describe('formatWeight', () => {
  for (const [grams, text] of [
    [423.5, '423.5 g'],
    [0, '0 g'],
    [12.3456, '12.35 g'],
    [999.999, '1000 g'],
    [1000, '1 kg'],
    [1234.5, '1.23 kg'],
    [-20, '-20 g'],
  ] as const) {
    it(`shows ${grams} as ${text}`, () => {
      expect(formatWeight(grams)).toBe(text);
    });
  }
});

describe('beansExplored', () => {
  it('counts the frozen parts of one bean once', () => {
    expect(
      beansExplored([
        { frozenGroupId: '' },
        { frozenGroupId: 'g1' },
        { frozenGroupId: 'g1' },
        { frozenGroupId: 'g2' },
        { frozenGroupId: undefined },
      ]),
    ).toBe(4);
  });

  it('is 0 without beans', () => {
    expect(beansExplored([])).toBe(0);
  });
});

describe('beansExploredInPeriod', () => {
  const at = (
    unix: number,
    fields: { frozenGroupId?: string; buyDate?: string } = {},
  ) => ({
    frozenGroupId: '',
    roastingDate: '',
    buyDate: '',
    openDate: '',
    ...fields,
    config: { unix_timestamp: unix },
  });
  const beans = [
    at(5),
    at(15, { frozenGroupId: 'g' }),
    at(16, { frozenGroupId: 'g' }),
    at(25, { buyDate: '1970-01-01T00:00:12.000Z' }),
  ];
  const { ADDED, BUY } = STATISTIC_BEAN_DATE_FIELD_ENUM;
  const range = { mode: 'CUSTOM' as const, start: 10, end: 20 };

  it('counts all beans for all time', () => {
    expect(
      beansExploredInPeriod(beans, { mode: 'ALL', start: 10, end: 20 }, BUY),
    ).toBe(3);
  });

  it('counts the beans whose date in the field lies in the period', () => {
    expect(beansExploredInPeriod(beans, range, ADDED)).toBe(1);
    // Without a buy date the added date counts.
    expect(beansExploredInPeriod(beans, range, BUY)).toBe(2);
  });
});

describe('brewsInPeriod', () => {
  const brews: unknown[] = [
    { config: { unix_timestamp: 5 } },
    { config: { unix_timestamp: 10 } },
    { config: { unix_timestamp: 20 } },
    { config: { unix_timestamp: 21 } },
    null,
  ];

  it('counts every stored entry for all time', () => {
    expect(brewsInPeriod(brews, { mode: 'ALL', start: 10, end: 20 })).toBe(5);
  });

  it('counts the brews in the period, its bounds included', () => {
    expect(brewsInPeriod(brews, { mode: 'CUSTOM', start: 10, end: 20 })).toBe(
      2,
    );
  });

  it('gives entries that are no objects time 0', () => {
    expect(brewsInPeriod(brews, { mode: 'CUSTOM', start: null, end: 5 })).toBe(
      2,
    );
  });
});

describe('timeSinceLastBrew', () => {
  const now = moment('2026-03-01T12:00:00').unix();
  const ago = (amount: number, unit: 'days' | 'hours' | 'minutes') =>
    moment.unix(now).subtract(amount, unit).unix();

  for (const [at, amount, unit] of [
    [undefined, 0, 'DAYS'],
    [ago(1, 'days'), 1, 'ONE_DAY'],
    [ago(1, 'days') - 3600, 1, 'ONE_DAY'],
    [ago(12, 'days'), 12, 'DAYS'],
    [ago(1, 'hours'), 1, 'ONE_HOUR'],
    [ago(23, 'hours'), 23, 'HOURS'],
    [ago(1, 'minutes'), 1, 'ONE_MINUTE'],
    [ago(59, 'minutes'), 59, 'MINUTES'],
    [now - 30, 0, 'MINUTES'],
    // A brew in the future, as after a clock change on the device.
    [now + 600, -10, 'MINUTES'],
  ] as const) {
    it(`is ${amount} ${unit} for ${at === undefined ? 'no brew' : now - at + ' s ago'}`, () => {
      expect(timeSinceLastBrew(at, now)).toEqual({ amount, unit });
    });
  }

  it('counts calendar days across a change to summer time', () => {
    const afterChange = moment('2026-03-30T12:00:00').unix();
    const beforeChange = moment('2026-03-28T12:00:00').unix();

    expect(timeSinceLastBrew(beforeChange, afterChange)).toEqual({
      amount: 2,
      unit: 'DAYS',
    });
  });
});

describe('brewTime', () => {
  it('is 0 for a brew without config or time', () => {
    expect(brewTime({})).toBe(0);
    expect(brewTime({ config: null })).toBe(0);
    expect(brewTime({ config: {} })).toBe(0);
    expect(brewTime({ config: { unix_timestamp: 42 } })).toBe(42);
  });
});

describe('recentBrews', () => {
  function stored(uuid: string, at: number, bean = 'a'): StoredBrew {
    const brew = new Brew();
    brew.bean = bean;
    brew.config.uuid = uuid;
    brew.config.unix_timestamp = at;
    return JSON.parse(JSON.stringify(brew)) as StoredBrew;
  }

  /** The dashboard of before: sort all brew instances, filter, take 10. */
  function legacyRecent(
    brews: readonly StoredBrew[],
    keep: (brew: StoredBrew) => boolean,
  ): string[] {
    const instances = brews.map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as unknown as IBrew);
      return brew;
    });
    return UIBrewHelper.sortBrews(instances)
      .filter((brew) => keep(brew as unknown as StoredBrew))
      .slice(0, 10)
      .map((brew) => brew.config.uuid);
  }

  const uuids = (brews: readonly StoredBrew[]) =>
    brews.map((brew) => (brew.config as { uuid: string }).uuid);

  it('matches the sorted list of before, ties in stored order', () => {
    // Times with many ties, in no order.
    const brews = Array.from({ length: 60 }, (_v, i) =>
      stored(`b${i}`, (i * 7919) % 13, i % 3 === 0 ? 'archived' : 'a'),
    );
    const keep = (brew: StoredBrew) => brew.bean !== 'archived';

    expect(uuids(recentBrews(brews, keep))).toEqual(legacyRecent(brews, keep));
    expect(uuids(recentBrews(brews, () => true))).toEqual(
      legacyRecent(brews, () => true),
    );
  });

  it('takes the brews in order when there are fewer than the limit', () => {
    const brews = [stored('old', 1), stored('new', 3), stored('mid', 2)];

    expect(uuids(recentBrews(brews, () => true))).toEqual([
      'new',
      'mid',
      'old',
    ]);
  });

  it('keeps only as many as asked for', () => {
    const brews = [stored('a', 1), stored('b', 2), stored('c', 3)];

    expect(uuids(recentBrews(brews, () => true, 2))).toEqual(['c', 'b']);
    expect(recentBrews(brews, () => true, 0)).toEqual([]);
  });

  it('asks only about the brews that are new enough', () => {
    const brews = Array.from({ length: 100 }, (_v, i) => stored(`b${i}`, -i));
    const keep = jasmine.createSpy('keep').and.returnValue(true);

    recentBrews(brews, keep);

    expect(keep).toHaveBeenCalledTimes(10);
  });
});

describe('hasActive', () => {
  it('is true with one current entry', () => {
    expect(hasActive([{ finished: true }, { finished: false }])).toBeTrue();
  });

  it('is false with archived entries only or none', () => {
    expect(hasActive([{ finished: true }])).toBeFalse();
    expect(hasActive([])).toBeFalse();
  });
});

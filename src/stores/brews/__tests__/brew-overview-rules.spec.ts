import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  beansExplored,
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
    [999.999, '1,000 g'],
    [1000, '1 kg'],
    [1234.5, '1.23 kg'],
    [-20, '-20 g'],
  ] as const) {
    it(`shows ${grams} as ${text}`, () => {
      expect(formatWeight(grams, 'en')).toBe(text);
    });
  }

  it('shows the decimal sign of the language of the app', () => {
    expect(formatWeight(2260, 'de')).toBe('2,26 kg');
    expect(formatWeight(196.5, 'de')).toBe('196,5 g');
    expect(formatWeight(1234567, 'de')).toBe('1.234,57 kg');
  });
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

describe('timeSinceLastBrew', () => {
  const now = moment('2026-03-01T12:00:00').unix();
  const ago = (amount: number, unit: 'days' | 'hours' | 'minutes') =>
    moment.unix(now).subtract(amount, unit).unix();

  for (const [at, amount, key] of [
    [undefined, 0, 'DASHBOARD.WITHOUT_COFFEE_DAYS_OTHER'],
    [ago(1, 'days'), 1, 'DASHBOARD.WITHOUT_COFFEE_DAYS_ONE'],
    [ago(1, 'days') - 3600, 1, 'DASHBOARD.WITHOUT_COFFEE_DAYS_ONE'],
    [ago(12, 'days'), 12, 'DASHBOARD.WITHOUT_COFFEE_DAYS_OTHER'],
    [ago(1, 'hours'), 1, 'DASHBOARD.WITHOUT_COFFEE_HOURS_ONE'],
    [ago(23, 'hours'), 23, 'DASHBOARD.WITHOUT_COFFEE_HOURS_OTHER'],
    [ago(1, 'minutes'), 1, 'DASHBOARD.WITHOUT_COFFEE_MINUTES_ONE'],
    [ago(59, 'minutes'), 59, 'DASHBOARD.WITHOUT_COFFEE_MINUTES_OTHER'],
    [now - 30, 0, 'DASHBOARD.WITHOUT_COFFEE_MINUTES_OTHER'],
    // A brew in the future, as after a clock change on the device.
    [now + 600, -10, 'DASHBOARD.WITHOUT_COFFEE_MINUTES_OTHER'],
  ] as const) {
    it(`is ${amount} with ${key} for ${at === undefined ? 'no brew' : now - at + ' s ago'}`, () => {
      expect(timeSinceLastBrew(at, now, 'en')).toEqual({ amount, key });
    });
  }

  it('chooses the whole line in the plural form of the language', () => {
    expect(timeSinceLastBrew(ago(2, 'days'), now, 'ru')).toEqual({
      amount: 2,
      key: 'DASHBOARD.WITHOUT_COFFEE_DAYS_FEW',
    });
  });

  it('counts calendar days across a change to summer time', () => {
    const afterChange = moment('2026-03-30T12:00:00').unix();
    const beforeChange = moment('2026-03-28T12:00:00').unix();

    expect(timeSinceLastBrew(beforeChange, afterChange, 'en')).toEqual({
      amount: 2,
      key: 'DASHBOARD.WITHOUT_COFFEE_DAYS_OTHER',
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

import moment from 'moment';

import 'moment/locale/de';

import { BeanUsage } from '../../beans/bean-usage.store';
import {
  almostEmptyBeans,
  homeStock,
  missingSetup,
  repeatRows,
  repeatWhen,
  sinceLast,
  sinceText,
} from '../home-rules';

function bean(
  uuid: string,
  weight: number,
  fields: {
    name?: string;
    finished?: boolean;
    frozenDate?: string;
    unfrozenDate?: string;
  } = {},
) {
  return {
    name: uuid,
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    ...fields,
    weight,
    config: { uuid },
  };
}

function brew(uuid: string, at: number, fields: Record<string, unknown> = {}) {
  return { config: { uuid, unix_timestamp: at }, ...fields };
}

/** Brews of these beans with the grams they used. */
function used(grams: Record<string, number>) {
  return (uuid: string): BeanUsage =>
    uuid in grams
      ? { brews: 1, grams: grams[uuid], lastBrewAt: 1 }
      : { brews: 0, grams: 0, lastBrewAt: undefined };
}

describe('repeatRows', () => {
  const beans = new Map([
    ['open', bean('open', 250, { name: 'Guji' })],
    ['gone', bean('gone', 250, { name: 'Kiambu', finished: true })],
    ['ice', bean('ice', 250, { name: 'Decaf', frozenDate: '2026-12-01' })],
  ]);

  it('lists the newest brew of each open method, brewed with last first', () => {
    const newest = new Map([
      ['v60', brew('a', 100, { bean: 'open' })],
      ['aero', brew('b', 300, { bean: 'open' })],
      ['old', brew('c', 500, { bean: 'open' })],
      ['esp', brew('d', 200, { bean: 'open' })],
    ]);

    const rows = repeatRows(
      newest,
      new Set(['v60', 'aero', 'esp']),
      beans,
      false,
    );

    expect(rows.map((row) => row.brew.config)).toEqual([
      { uuid: 'b', unix_timestamp: 300 },
      { uuid: 'd', unix_timestamp: 200 },
      { uuid: 'a', unix_timestamp: 100 },
    ]);
    expect(rows[0].archived).toEqual([]);
    expect(rows[0].frozen).toEqual([]);
  });

  it('names an archived bean, and a frozen one only where beans freeze', () => {
    const newest = new Map([
      ['v60', brew('a', 100, { bean: 'gone' })],
      ['esp', brew('b', 50, { bean: 'ice' })],
      [
        'aero',
        brew('c', 20, {
          bean: 'gone',
          grind_weight: 19,
          bean_parts: [
            { bean: 'gone', grind_weight: 9 },
            { bean: 'open', grind_weight: 9 },
            { bean: 'missing', grind_weight: 1 },
          ],
        }),
      ],
    ]);
    const methods = new Set(['v60', 'esp', 'aero']);

    const freezing = repeatRows(newest, methods, beans, true);
    const notFreezing = repeatRows(newest, methods, beans, false);

    expect(freezing.map((row) => row.archived)).toEqual([
      ['Kiambu'],
      [],
      ['Kiambu'],
    ]);
    expect(freezing.map((row) => row.frozen)).toEqual([[], ['Decaf'], []]);
    expect(notFreezing[1].frozen).toEqual([]);
  });
});

describe('almostEmptyBeans', () => {
  it('keeps the open beans with a quarter or less, the least grams first', () => {
    const beans = [
      bean('half', 250),
      bean('quarter', 200),
      bean('few', 250, { name: 'b' }),
      bean('few2', 1000, { name: 'a' }),
      bean('empty', 250),
      bean('archived', 250, { finished: true }),
      bean('frozen', 250, { frozenDate: '2026-12-01' }),
      bean('nothing', 0),
    ];
    expect(
      almostEmptyBeans(
        beans,
        used({
          half: 125,
          quarter: 150,
          few: 230,
          few2: 980,
          empty: 300,
          archived: 240,
          frozen: 240,
          nothing: 10,
        }),
        new Map(),
      ).map((entry) => entry.config.uuid),
    ).toEqual(['empty', 'few2', 'few', 'quarter']);
  });

  /** What is low of one almost empty bag and these others of the same coffee. */
  function lowWith(...others: readonly ReturnType<typeof bean>[]) {
    const beans = [bean('low', 250), ...others];
    return almostEmptyBeans(
      beans,
      used({ low: 230, empty: 250, rest: 240 }),
      new Map([['coffee', beans.map((one) => [one])]]),
    ).map((entry) => entry.config.uuid);
  }

  it('says nothing of a bag while another of its coffee in stock is not almost empty', () => {
    expect(lowWith(bean('full', 250))).toEqual([]);
    expect(lowWith(bean('rest', 250), bean('full', 250))).toEqual([]);
    // Nobody knows what is left of it.
    expect(lowWith(bean('unweighed', null))).toEqual([]);
  });

  it('names the bag to brew with alone once the others are almost empty, archived or frozen', () => {
    expect(lowWith(bean('empty', 250))).toEqual(['low']);
    expect(lowWith(bean('rest', 250))).toEqual(['low']);
    expect(lowWith(bean('full', 250, { finished: true }))).toEqual(['low']);
    expect(lowWith(bean('full', 250, { frozenDate: '2026-12-01' }))).toEqual([
      'low',
    ]);
  });
});

describe('homeStock', () => {
  it('counts the open beans and their rest, the frozen rest apart, never below 0', () => {
    const beans = [
      bean('a', 250),
      bean('b', 1000),
      bean('none', 0),
      bean('over', 100),
      bean('ice', 500, { frozenDate: '2026-01-01' }),
      bean('ice-over', 100, { frozenDate: '2026-01-01' }),
      bean('thawed', 200, {
        frozenDate: '2026-01-01',
        unfrozenDate: '2026-02-01',
      }),
      bean('old', 300, { finished: true }),
      bean('old-ice', 300, { finished: true, frozenDate: '2026-01-01' }),
    ];
    const usage = new Map([
      ['a', { grams: 50 }],
      ['over', { grams: 150 }],
      ['ice', { grams: 20 }],
      ['ice-over', { grams: 200 }],
      ['thawed', { grams: 100 }],
    ]);

    expect(homeStock(beans, usage)).toEqual({
      beans: 5,
      grams: 200 + 1000 + 100,
      frozenGrams: 480,
    });
  });
});

describe('sinceLast', () => {
  const now = 1_800_000_000;

  it('takes days, then hours, then minutes', () => {
    expect(sinceLast(now - 3 * 86_400 - 5, now)).toEqual({
      amount: 3,
      unit: 'day',
    });
    expect(sinceLast(now - 86_399, now)).toEqual({ amount: 23, unit: 'hour' });
    expect(sinceLast(now - 3_600, now)).toEqual({ amount: 1, unit: 'hour' });
    expect(sinceLast(now - 3_599, now)).toEqual({ amount: 59, unit: 'minute' });
  });

  it('counts calendar days across a change to summer time', () => {
    const after = new Date(2026, 2, 30, 12).getTime() / 1000;
    const before = new Date(2026, 2, 28, 12).getTime() / 1000;

    expect(sinceLast(before, after)).toEqual({ amount: 2, unit: 'day' });
  });

  it('counts a brew dated ahead as now, and nothing without a brew', () => {
    expect(sinceLast(now + 600, now)).toEqual({ amount: 0, unit: 'minute' });
    expect(sinceLast(undefined, now)).toBeUndefined();
  });
});

describe('sinceText', () => {
  it('is short to show and long to say, in the app language', () => {
    expect(sinceText({ amount: 1, unit: 'hour' }, 'de')).toEqual({
      shown: 'vor 1 Std.',
      said: 'vor 1 Stunde',
    });
    expect(sinceText({ amount: 3, unit: 'day' }, 'en').said).toBe('3 days ago');
    expect(sinceText({ amount: 2, unit: 'minute' }, 'zh_TW').shown).toContain(
      '2',
    );
  });
});

describe('missingSetup', () => {
  it('names the steps without an entry, in their order', () => {
    expect(
      missingSetup({ bean: false, preparation: false, mill: false }),
    ).toEqual(['bean', 'preparation', 'mill']);
    expect(
      missingSetup({ bean: true, preparation: true, mill: false }),
    ).toEqual(['mill']);
    expect(missingSetup({ bean: true, preparation: true, mill: true })).toEqual(
      [],
    );
  });
});

describe('repeatWhen', () => {
  let locale: string;
  const now = moment('2026-12-17T14:40:00');
  const unix = (day: string) => moment(day).unix();
  const formats = { date: 'D.\u00a0MMM', withYear: 'D.\u00a0MMM YYYY' };
  const t = (key: string) =>
    ({ TODAY: 'Heute', YESTERDAY: 'Gestern' })[key] ?? key;

  beforeAll(() => {
    locale = moment.locale();
    moment.locale('de');
  });
  afterAll(() => moment.locale(locale));

  it('names today and yesterday, else the short day, with the time', () => {
    expect(
      repeatWhen(unix('2026-12-17T13:40'), formats, t, 'de', now).shown,
    ).toBe('Heute 13:40');
    expect(
      repeatWhen(unix('2026-12-16T08:15'), formats, t, 'de', now).shown,
    ).toBe('Gestern 08:15');
    expect(repeatWhen(unix('2026-12-13T09:30'), formats, t, 'de', now)).toEqual(
      { shown: '13.\u00a0Dez. 09:30', said: '13.\u00a0Dezember 09:30' },
    );
  });

  it('adds the year only outside the year of now', () => {
    expect(
      repeatWhen(unix('2025-11-18T08:00'), formats, t, 'de', now).shown,
    ).toBe('18.\u00a0Nov. 2025 08:00');
  });
});
